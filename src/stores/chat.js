// 会话 / 消息 / WebSocket 连接（应用核心状态）
// - 会话列表：/api/chat/list
// - 历史消息：无标读副作用的快照；有本地存储时按 chatSeq 增量同步
// - 实时收发：wsClient（Protobuf），发送组帧规则见 im/messageCodec.js
//
// 已读判定策略（对齐 QQ/微信，核心是「新消息真正被看到才算已读」）：
// 1. 打开/切换到某会话 = 标记当时已加载的对方消息；未加载的消息仍保持未读；
// 2. 其余场景标记已读需同时满足：窗口可见（未最小化、页面未隐藏，被其他窗口
//    遮挡但会话仍打开视为可见）且消息列表视图停留在底部；视图不在底部时
//    累计未读，直到用户滚动到底部才标记已读（由 MessageList 判定）；
// 3. 窗口最小化/页面隐藏期间收到的消息不算已读，未读数累计，回到前台后按第 2 条判定。
// 4. 群聊后端恒返回 read=false，无已读回执语义，不参与回执刷新。
//
// 单聊回执与本人各端的已读增量由服务端推送；断线后用无标读副作用的快照补偿。

import { defineStore } from 'pinia';
import { Notification } from 'animal-island-vue';
import * as chatApi from '@/api/chat.js';
import * as contactApi from '@/api/contact.js';
import { ImWebSocket } from '@/im/wsClient.js';
import { MessageOutbox } from '@/im/messageOutbox.js';
import { MessageReliability } from '@/im/messageReliability.js';
import { MessageInbox } from '@/im/messageInbox.js';
import { MediaCache } from '@/im/mediaCache.js';
import { downloadBlob } from '@/utils/download.js';
import { MessageCache, syncHistoryPage } from '@/im/messageCache.js';
import {
    evictedUnread, historySequence, mergeReceipts, messageWindowActions, pageCursor, rememberEvicted, removeEvictedUnread, validHistoryPage,
} from './messageWindow.js';
import { buildChatFrame, normalizeHistory } from '@/im/messageCodec.js';
import { uuid } from '@/utils/id.js';
import { getPlatform } from '@/platform/index.js';
import { normalizeAssetUrl } from '@/utils/assetUrl.js';
import { playNotifySound, showBrowserNotification } from '@/utils/notify.js';
import { useUserStore } from './user.js';
import { useSocialStore } from './social.js';
import { socialConfig } from '@/config/social.js';
import { useContactStore } from './contact.js';
import { useSettingStore } from './setting.js';

// ws 实例不进响应式 state，避免 Proxy 包装 WebSocket 对象
let wsClient = null;
let reliability = null;
let messageCache = null;
let mediaCache = null;
let inbox = null;

// 保留近期回执，覆盖回执先于发送确认、历史响应以及 MQ 重投的情况。
const recentReads = new Set();
const recentDeliveries = new Set();
// 历史页的状态不等同于实时增量；单独限量保留，避免大批补拉挤掉刚收到的回执。
const snapshotReceipts = new Map();
// 列表快照没有逐条未读 ID，只有此后本端亲自累计的增量能确定尚未被快照抵扣。
const countedSinceList = new Set();
let unreadRefreshTimer = null;
const removedGroups = new Set();
const readRequests = new Map();
const preferenceRequests = new Map();
// 同一会话的首屏、上拉和定位共享普通历史的分页游标，其他会话不互相阻塞。
const historyPageRequests = new Map();
// 重连补偿跨多个请求；断开或重新连接后，旧补偿结果不再生效。
let syncGeneration = 0;
// 登录态重置后，已取得响应但尚未写入的旧请求也必须失效。
let chatSessionEpoch = 0;
// 同一登录态中，较早发出的列表请求不能覆盖已应用的较新响应。
let chatListRequestSequence = 0;
let appliedChatListSequence = 0;
let outbox = null;
let recoveryPending = false;

function normalizeChat(vo) {
    return {
        chatType: vo.chatType,
        chatId: vo.chatId,
        title: vo.title || '',
        avatarUrl: vo.avatarUrl || '',
        targetUserId: vo.targetUserId || '',
        targetUserNum: vo.targetUserNum || '',
        groupId: vo.groupId || '',
        groupNum: vo.groupNum || '',
        role: vo.role || '',
        muteAll: vo.muteAll === true,
        muteUntil: vo.muteUntil || null,
        online: !!vo.online,
        memberCount: vo.memberCount || 0,
        onlineCount: vo.onlineCount || 0,
        lastMessage: vo.lastMessage || '',
        lastMessageType: vo.lastMessageType || '',
        lastMessageTime: vo.lastMessageTime || '',
        lastChatSeq: vo.lastChatSeq || '',
        unreadCount: vo.unreadCount || 0,
        muted: vo.muted === true,
        pinned: vo.pinned === true,
        unreadMentionMessageIds: Array.isArray(vo.unreadMentionMessageIds) ? vo.unreadMentionMessageIds : [],
    };
}

// 历史消息摘要文案（会话列表用）
function summaryOf(message) {
    if (message.type === 'image') return '[图片]';
    if (message.type === 'textAndImage') return message.text || '[图文]';
    if (message.type === 'video') return '[视频]';
    if (message.type === 'audio') return '[语音]';
    if (message.type === 'file') return '[文件]';
    if (message.type === 'recall') return '[消息已撤回]';
    if (message.type === 'system') return message.text || '[系统消息]';
    return message.text || '';
}

// 对照列表请求发起时的快照合并，保留请求期间收到、标读或撤回的提及。
function mergeUnreadMentions(remote, before, current) {
    const baseline = new Set(before);
    const latest = new Set(current);
    return [...new Set([
        ...remote.filter((id) => !baseline.has(id) || latest.has(id)),
        ...current.filter((id) => !baseline.has(id)),
    ])];
}

export const useChatStore = defineStore('chat', {
    state: () => ({
        sendPolicy: { ackTimeoutMs: 15000, maxAttempts: 3, retryWindowMs: 60000 }, // 含首次发送
        historyPageSize: 20,
        locatePageSize: 100,
        memoryPolicy: { activePages: 10, idlePages: 1, idleChats: 8, recentIds: 10000 },
        historyWindow: null,
        idleChatIds: [],
        readBoundaries: {},
        readingHistory: false,
        // 仅记录当前视图下方的新消息；跳过未展示的消息不会清除会话本身的未读。
        unreadBelow: new Set(),
        latestRevision: 0,
        conversations: [],
        groupRevisions: {},
        mentionRevisions: {},
        reconnectRevision: 0,
        currentChatId: null,
        messagesByChat: {},
        // 首屏缓存只作预览，不提前推进历史游标或加入标读请求。
        historyPreviews: {},
        // 媒体授权跟随连接更新，不把二进制或本地地址带入 Pinia。
        mediaEpoch: 0,
        mediaReady: false,
        // 记录本次登录期间收到的撤回，防止并发历史请求或延迟 WS 消息恢复原内容。
        recalledMessageIdsByChat: {},
        cursors: {},
        historyLoadingByChat: {},
        wsStatus: false,
        chatsLoaded: false,
        // 仅对去重后的实时消息递增；历史同步和已读状态不触发托盘闪烁。
        realtimeUnreadRevision: 0,
        mainHiddenToTray: false,
    }),

    getters: {
        currentChat: (state) =>
            state.conversations.find((item) => item.chatId === state.currentChatId) || null,
        historyLimit: (state) => state.memoryPolicy.activePages * state.historyPageSize,
        browsingHistory: (state) => !!state.historyWindow && state.historyWindow.chatId === state.currentChatId,
        currentMessages: (state) => {
            if (state.historyWindow && state.historyWindow.chatId === state.currentChatId) return state.historyWindow.messages;
            const live = state.messagesByChat[state.currentChatId] || [];
            const preview = state.historyPreviews[state.currentChatId];
            if (!preview) return live;
            const ids = new Set(live.map((item) => item.messageId));
            return [...preview.filter((item) => !ids.has(item.messageId)), ...live];
        },
        historyLoading: (state) => !!state.historyLoadingByChat[state.currentChatId],
        unreadTotal: (state) =>
            state.conversations.reduce((sum, item) => sum + (item.unreadCount || 0), 0),
        unreadBadgeTotal: (state) => state.conversations.reduce((sum, item) => sum + (
            item.muted && item.chatType === 'group' ? (item.unreadMentionMessageIds?.length || 0) : (item.unreadCount || 0)
        ), 0),
    },

    actions: {
        ...messageWindowActions,

        canUseMedia(message) {
            return !!this.mediaNetworkUrl(message);
        },

        mediaNetworkUrl(message) {
            return this.mediaReady ? mediaCache?.networkUrl(message) || '' : '';
        },

        async getManagerCachedBlob(message, { signal } = {}) {
            const cache = mediaCache;
            const epoch = this.mediaEpoch;
            const blob = await cache?.getReferencedBlob(message, signal);
            if (signal?.aborted || !cache || cache !== mediaCache || epoch !== this.mediaEpoch
                || !this.findChat(message.chatId) || this.recalledMessageIdsByChat[message.chatId]?.includes(message.messageId)) {
                throw new DOMException('媒体请求已失效', 'AbortError');
            }
            return blob;
        },

        async getMediaBlob(message, options) {
            const cache = mediaCache;
            const epoch = this.mediaEpoch;
            if (!cache) throw new DOMException('登录已失效', 'AbortError');
            const blob = await cache.getBlob(message, options);
            if (options?.signal?.aborted || epoch !== this.mediaEpoch || cache !== mediaCache || !cache.networkUrl(message)) {
                throw new DOMException('媒体请求已失效', 'AbortError');
            }
            return blob;
        },

        async downloadMedia(message) {
            const epoch = this.mediaEpoch;
            const blob = await this.getMediaBlob(message);
            const url = this.mediaNetworkUrl(message);
            if (!url || epoch !== this.mediaEpoch) throw new DOMException('下载已取消', 'AbortError');
            downloadBlob(blob, message.fileName || new URL(url).pathname.split('/').pop() || '聊天附件');
        },

        async mediaStats() {
            return mediaCache?.storage?.getStats() ?? null;
        },

        async clearMedia(type = '') {
            if (!mediaCache?.storage) throw new Error('本地媒体缓存不可用');
            await mediaCache.invalidate({ kind: 'clear', type });
        },

        // ---- 会话列表 ----

        async fetchChats(generation = null, refreshAfterConcurrentUnread = true, silent = false) {
            // 请求期间收到的实时更新不能被较早的列表快照覆盖。
            const epoch = chatSessionEpoch;
            const connection = syncGeneration;
            const requestSequence = ++chatListRequestSequence;
            const before = new Map(this.conversations.map((chat) => [chat.chatId, { ...chat }]));
            const removedBefore = new Set(removedGroups);
            const list = await chatApi.listChats(silent);
            if (epoch !== chatSessionEpoch || (generation !== null && generation !== syncGeneration)
                || requestSequence < appliedChatListSequence) return false;
            appliedChatListSequence = requestSequence;
            const current = new Map(this.conversations.map((chat) => [chat.chatId, chat]));
            let concurrentUnread = false;
            const merged = (list || []).filter((vo) => {
                if (!removedGroups.has(vo.chatId)) return true;
                if (!removedBefore.has(vo.chatId)) return false;
                // 请求开始前已离群，最新快照中再次出现说明已重新加入。
                removedGroups.delete(vo.chatId);
                return true;
            }).map((vo) => {
                const chat = normalizeChat(vo);
                const existing = current.get(chat.chatId);
                const snapshot = before.get(chat.chatId);
                current.delete(chat.chatId);
                if (!existing) return chat;
                if (!snapshot) return { ...chat, ...existing, muted: chat.muted, pinned: chat.pinned, unreadMentionMessageIds: [
                    ...new Set([...chat.unreadMentionMessageIds, ...(existing.unreadMentionMessageIds || [])]),
                ] };
                Object.keys(chat).forEach((key) => {
                    if (key === 'unreadMentionMessageIds') {
                        chat[key] = mergeUnreadMentions(chat[key], snapshot[key] || [], existing[key] || []);
                        return;
                    }
                    if (existing[key] === snapshot[key]) return;
                    // 服务器快照和实时事件可能重叠，避免用较小本地值覆盖断线期间的未读。
                    // 显式标记已读则保留本地的零；缺少服务端水位时不能精确合并增量。
                    if (key === 'unreadCount') concurrentUnread = true;
                    if (key === 'unreadCount' && existing[key] > 0) {
                        chat[key] = Math.max(chat[key], existing[key]);
                    } else {
                        chat[key] = existing[key];
                    }
                });
                return chat;
            });
            // 请求期间新建的会话要保留，已有会话则以服务端列表为准。
            current.forEach((chat, chatId) => {
                if (!before.has(chatId)) merged.push(chat);
                else if (Array.isArray(list)) this.clearChatHistory(chatId);
            });
            this.conversations = merged.map((chat) => {
                const recalled = this.recalledMessageIdsByChat[chat.chatId] || [];
                if (recalled.length && chat.unreadMentionMessageIds?.length) {
                    const recalledSet = new Set(recalled);
                    chat.unreadMentionMessageIds = chat.unreadMentionMessageIds.filter((id) => !recalledSet.has(id));
                }
                return chat;
            });
            this.sortConversations();
            this.chatsLoaded = true;
            countedSinceList.clear();
            if (!this.currentChat?.unreadCount) this.unreadBelow.clear();
            const recovering = recoveryPending && wsClient?.ready && Array.isArray(list);
            if (Array.isArray(list) && wsClient?.ready && connection === syncGeneration) {
                // 冷启动时旧会话不一定存在于内存，必须用完整会话集清理磁盘引用。
                mediaCache?.storage?.reconcile(this.conversations.map((chat) => chat.chatId)).catch(() => {});
                this.mediaReady = true;
            }
            if (recovering) {
                recoveryPending = false;
                outbox?.recover();
            }
            if (concurrentUnread && refreshAfterConcurrentUnread) {
                // 并发增量和服务端快照可能重叠；最多补拉一次，不形成持续轮询。
                setTimeout(() => {
                    if (epoch === chatSessionEpoch && (generation === null || generation === syncGeneration)) {
                        this.fetchChats(generation, false, silent).catch(() => {});
                    }
                }, 0);
            }
            if (messageCache && Array.isArray(list)) await messageCache.reconcile(this.conversations, recovering);
            if (recovering && epoch === chatSessionEpoch && !messageCache?.storage && inbox?.available()) {
                this.receiveUnreadSnapshots(syncGeneration);
            }
            return true;
        },

        sortConversations() {
            this.conversations.sort((a, b) => {
                const ta = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
                const tb = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
                return tb - ta;
            });
        },

        findChat(chatId) {
            return this.conversations.find((item) => item.chatId === chatId) || null;
        },

        async toggleConversationPreference(chatId, field) {
            if (field !== 'muted' && field !== 'pinned') return;
            const chat = this.findChat(chatId);
            const key = `${field}:${chatId}`;
            if (!chat || !useUserStore().token || preferenceRequests.get(key) === chatSessionEpoch) return;
            const epoch = chatSessionEpoch;
            preferenceRequests.set(key, epoch);
            try {
                const save = field === 'pinned' ? chatApi.setChatPinned : chatApi.setChatMuted;
                const saved = await save(chatId, !chat[field]);
                const current = this.findChat(chatId);
                if (epoch !== chatSessionEpoch || !current) return;
                if (typeof saved !== 'boolean') {
                    const label = field === 'pinned' ? '置顶' : '免打扰';
                    Notification.error({ message: `${label}设置未保存`, position: 'topRight' });
                    return;
                }
                // 旧列表响应不能在保存成功后把刚修改的偏好回滚。
                appliedChatListSequence = ++chatListRequestSequence;
                current[field] = saved;
            } catch {
                // 接口错误由 request.js 提示，不提前改变当前状态。
            } finally {
                if (preferenceRequests.get(key) === epoch) preferenceRequests.delete(key);
            }
        },

        clearUnreadMentions(chatId, ids) {
            const chat = this.findChat(chatId);
            if (chat?.unreadMentionMessageIds?.some((id) => ids.has(id))) {
                chat.unreadMentionMessageIds = chat.unreadMentionMessageIds.filter((id) => !ids.has(id));
            }
        },

        // ---- 打开会话 ----

        async openChat(chatId) {
            this.selectChat(chatId);
            // 实时消息可能已创建数组，但并不代表历史已经加载。
            if (!this.cursors[chatId] || this.cursors[chatId].offline) {
                await this.loadHistory(chatId);
            }
        },

        // 从联系人发起单聊
        async openChatWithContact(targetUserId) {
            const vo = await contactApi.startChat(targetUserId);
            const chat = normalizeChat(vo);
            const existing = this.findChat(chat.chatId);
            if (existing) {
                Object.assign(existing, chat, {
                    unreadCount: existing.unreadCount,
                    muted: existing.muted,
                    pinned: existing.pinned,
                    unreadMentionMessageIds: existing.unreadMentionMessageIds,
                });
            } else {
                this.conversations.unshift(chat);
                // 联系人入口不返回账号级会话偏好，重新从会话列表获取。
                this.fetchChats(null, true, true).catch(() => {});
            }
            await this.openChat(chat.chatId);
        },

        // ---- 历史消息 ----

        cancelHistoryRequest(chatId) {
            historyPageRequests.delete(chatId);
            delete this.historyLoadingByChat[chatId];
            delete this.historyPreviews[chatId];
        },

        clearChatHistory(chatId) {
            mediaCache?.invalidate({ kind: 'chat', chatId });
            if (chatId === this.currentChatId) this.unreadBelow.clear();
            messageCache?.remove(chatId);
            this.cancelHistoryRequest(chatId);
            removeEvictedUnread(chatId);
            if (this.windowFor(chatId)) this.historyWindow = null;
            this.idleChatIds = this.idleChatIds.filter((id) => id !== chatId);
            delete this.readBoundaries[chatId];
            delete this.messagesByChat[chatId];
            delete this.cursors[chatId];
        },

        historySnapshot(chatId, before, limit, preview, silent = false) {
            return messageCache
                ? messageCache.page(chatId, { before, limit, preview, silent, connection: syncGeneration })
                : chatApi.getHistorySnapshot(chatId, before, limit, silent);
        },

        managerSnapshot(chatId, before) {
            return messageCache?.page(chatId, { before, limit: 50, silent: true, manager: true, connection: syncGeneration });
        },

        async loadHistory(chatId) {
            const epoch = chatSessionEpoch;
            while (epoch === chatSessionEpoch && this.currentChatId === chatId
                && (!this.cursors[chatId] || this.cursors[chatId].offline)) {
                const pending = historyPageRequests.get(chatId);
                if (!pending) return this.requestHistoryPage(chatId, null);
                // 定位请求可能因为用户切换而丢弃响应；普通首屏此时仍需加载。
                await pending;
            }
        },

        // 同一会话的双向翻页和定位互斥；切会话、回到最新、退出登录都会让旧响应失效。
        runHistoryRequest(chatId, operation, isCurrent = () => true) {
            if (historyPageRequests.has(chatId)) return Promise.resolve(false);
            const epoch = chatSessionEpoch;
            const canApply = () => epoch === chatSessionEpoch && isCurrent() && historyPageRequests.get(chatId) === request;
            const request = Promise.resolve().then(() => canApply() && operation(canApply)).finally(() => {
                if (historyPageRequests.get(chatId) === request) this.cancelHistoryRequest(chatId);
            });
            historyPageRequests.set(chatId, request);
            this.historyLoadingByChat[chatId] = true;
            return request;
        },

        // 跨页定位只保留当前查找页。即使目标已被淘汰，也不必把途经的所有消息重新放进 Pinia。
        async findHistoryPage(chatId, messageId, canApply, pageBefore = null) {
            let before = pageBefore;
            while (canApply()) {
                const page = await this.historySnapshot(chatId, before, this.locatePageSize);
                if (!canApply() || !validHistoryPage(page, chatId, before, this.locatePageSize)) return null;
                const record = page.records.find((item) => item.messageId === messageId);
                if (record) return { page, record, before };
                if (!page.hasMore || pageBefore) break;
                before = page.nextBeforeChatSeq;
            }
            return null;
        },

        async ensureHistoryMessage(chatId, messageId, isCurrent, pageBefore) {
            if (!chatId || !messageId || typeof isCurrent !== 'function') return false;
            const epoch = chatSessionEpoch;
            const valid = () => epoch === chatSessionEpoch && isCurrent() && !!this.findChat(chatId);
            try {
                while (valid() && historyPageRequests.has(chatId)) await historyPageRequests.get(chatId);
                if (!valid()) return false;
                if (this.windowFor(chatId)?.messages.some((item) => item.messageId === messageId)) return true;
                if (this.messagesByChat[chatId]?.some((item) => item.messageId === messageId)) {
                    if (this.windowFor(chatId)) this.historyWindow = null;
                    return true;
                }
                return await this.runHistoryRequest(chatId, async (canApply) => {
                    const found = await this.findHistoryPage(chatId, messageId, canApply, pageBefore);
                    if (!found || !canApply()) return false;
                    const { page, before } = found;
                    const live = this.messagesByChat[chatId] || [];
                    if (before || live.length + page.records.length > this.historyLimit) {
                        const messages = page.records.map((item) => this.applyKnownRecall(this.normalizeRecord(item))).reverse();
                        this.reconcileHistoryPending(chatId, messages);
                        this.historyWindow = { chatId, messages, ...pageCursor(page) };
                        this.retainTail(chatId, this.memoryPolicy.idlePages * this.historyPageSize);
                    } else {
                        if (this.windowFor(chatId)) this.historyWindow = null;
                        this.mergeHistoryPage(chatId, page.records, true);
                        this.cursors[chatId] = pageCursor(page);
                    }
                    return true;
                }, valid);
            } catch {
                return false;
            }
        },

        async pageBoundary(chatId, item, canApply) {
            if (!item?.messageId) return null;
            if (historySequence(item.chatSeq)) return item.chatSeq;
            const found = await this.findHistoryPage(chatId, item.messageId, canApply);
            if (!found || !canApply()) return null;
            item.chatSeq = found.record.chatSeq;
            return item.chatSeq;
        },

        loadOlder(chatId) {
            const cursor = this.windowFor(chatId) || this.cursors[chatId];
            if (!cursor?.hasMore || chatId !== this.currentChatId) return;
            this.readingHistory = true;
            // 滚轮触发的请求失败时保留原页和游标，网络错误由请求层提示，下次滚动可重试。
            return this.requestHistoryPage(chatId, cursor).catch(() => false);
        },

        requestHistoryPage(chatId, cursor) {
            return this.runHistoryRequest(chatId, async (canApply) => {
                const limit = this.historyPageSize;
                let before = cursor?.next || null;
                if (cursor && !before) {
                    const first = this.currentMessages.find((item) => item.messageId);
                    before = await this.pageBoundary(chatId, first, canApply);
                    if (!canApply() || !before) return false;
                }
                const page = await this.historySnapshot(chatId, before, limit, (cached) => {
                    if (!canApply() || cursor || !this.chatsLoaded || this.currentChatId !== chatId || this.windowFor(chatId)) return;
                    const chat = this.findChat(chatId);
                    if (chat?.lastMessageType === 'RECALL' && chat.lastChatSeq === cached[0].chatSeq) {
                        // 离线期间末条已撤回，不能在首屏校对之前短暂露出原文。
                        this.applyRecallToList(chatId, cached[0].messageId);
                    }
                    this.historyPreviews[chatId] = [...cached].reverse().map((record) =>
                        this.applyKnownRecall(this.normalizeRecord(record)));
                });
                if (!canApply() || !validHistoryPage(page, chatId, before, limit)) return false;
                const view = this.windowFor(chatId);
                if (cursor && view) {
                    this.extendHistoryWindow(view, page, false);
                } else {
                    if (cursor && cursor !== this.cursors[chatId]) return false;
                    this.mergeHistoryPage(chatId, page.records, !cursor);
                    this.cursors[chatId] = pageCursor(page);
                    this.limitMessages(chatId, !!cursor && this.readingHistory);
                }
                return true;
            });
        },

        loadNewer(chatId) {
            const view = this.windowFor(chatId);
            if (!view || this.currentChatId !== chatId) return;
            return this.runHistoryRequest(chatId, async (canApply) => {
                const after = await this.pageBoundary(chatId, view.messages.at(-1), canApply);
                if (!after || !canApply()) return false;
                const options = { after, limit: this.historyPageSize, connection: syncGeneration };
                const page = messageCache ? await messageCache.page(chatId, options) : await syncHistoryPage(chatId, options);
                if (!canApply() || !page || this.historyWindow !== view) return false;
                this.extendHistoryWindow(view, page, true);
                return true;
            }).catch(() => false);
        },

        extendHistoryWindow(view, page, newer) {
            const { chatId } = view;
            const ids = new Set(view.messages.map((item) => item.messageId));
            const added = page.records.filter((item) => !ids.has(item.messageId))
                .map((item) => this.applyKnownRecall(this.normalizeRecord(item)));
            this.reconcileHistoryPending(chatId, added);
            if (!newer) {
                const messages = [...added.reverse(), ...view.messages].slice(0, this.historyLimit);
                this.historyWindow = { chatId, messages, ...pageCursor(page) };
                return;
            }
            const combined = [...view.messages, ...added];
            const messages = combined.slice(-this.historyLimit);
            const cursor = {
                next: messages[0]?.chatSeq,
                hasMore: view.hasMore || combined.length > messages.length,
                offline: !!page.offline,
            };
            if (page.hasMore || page.offline) {
                this.historyWindow = { chatId, messages, ...cursor };
                return;
            }
            // 补到真实末尾后合并请求期间新到的 WS 帧和本地待发项，不能重复展示已入快照的消息。
            const live = this.messagesByChat[chatId] || [];
            const loaded = new Map(messages.map((item) => [item.messageId, item]));
            for (const item of live) {
                const match = loaded.get(item.messageId);
                if (match) mergeReceipts(match, item);
                if (match && item.localId) match.localId = item.localId;
            }
            // 替换尾页也会淘汰消息，保留其 ID，避免迟到的重投再次累计未读和通知。
            rememberEvicted(chatId, live.filter((item) => item.chatSeq && !loaded.has(item.messageId)), this.memoryPolicy.recentIds);
            this.messagesByChat[chatId] = [...messages, ...live.filter((item) => !item.chatSeq && !loaded.has(item.messageId))];
            this.cursors[chatId] = cursor;
            this.historyWindow = null;
            this.limitMessages(chatId);
        },

        mergeHistoryPage(chatId, records, firstPage, reconnecting = false) {
            const history = new Map();
            // 接口倒序返回；保留同 ID 的撤回和已读状态，再按升序拼入列表。
            for (const record of [...records].reverse()) {
                const message = this.applyKnownRecall(this.normalizeRecord(record));
                const key = message.messageId || message;
                const previous = history.get(key);
                history.set(key, mergeReceipts(message, previous));
            }
            const pageMessages = Array.from(history.values());
            // 用服务端幂等标识替换丢失发送确认的本地待发项。
            this.reconcileHistoryPending(chatId, pageMessages);
            const live = this.messagesByChat[chatId] || [];
            const liveById = new Map(live.filter((item) => item.messageId).map((item) => [item.messageId, item]));
            const merge = (item, existing) => {
                if (!item || !existing) return item || existing;
                const combined = item.type === 'recall' ? { ...existing, ...item } : { ...item, ...existing };
                combined.chatSeq = item.chatSeq ?? existing.chatSeq;
                mergeReceipts(combined, item, existing);
                if (item.replySummary?.recalled || (reconnecting && !existing.replySummary?.recalled)) {
                    combined.replySummary = item.replySummary;
                }
                return combined;
            };
            let messages;
            if (firstPage) {
                // 重连前未确认的气泡仍按时间放在快照两侧，不用客户端时间推进游标。
                const unmatched = live.filter((item) => !history.has(item.messageId));
                const firstTime = reconnecting ? (pageMessages[0]?.timestamp || 0) : 0;
                messages = [
                    ...unmatched.filter((item) => item.timestamp < firstTime),
                    ...pageMessages.map((item) => merge(item, liveById.get(item.messageId))),
                    ...unmatched.filter((item) => !(item.timestamp < firstTime)),
                ];
            } else {
                messages = [
                    ...pageMessages.filter((item) => !liveById.has(item.messageId)),
                    ...live.map((item) => merge(history.get(item.messageId), item)),
                ];
            }
            const merged = messages.map((message) => this.applyKnownRecall(message));

            // 重连补偿可能已载入部分旧页；有序号的消息按服务端顺序交错合并，
            // 无序号的实时消息和本地待发项仍保留原来的相对位置。
            const positions = [];
            const ordered = [];
            merged.forEach((message, index) => {
                const sequence = historySequence(message.chatSeq);
                if (sequence === null) return;
                positions.push(index);
                ordered.push({ message, sequence });
            });
            ordered.sort((a, b) => (a.sequence < b.sequence ? -1 : a.sequence > b.sequence ? 1 : 0));
            ordered.forEach(({ message }, index) => { merged[positions[index]] = message; });
            this.messagesByChat[chatId] = merged;
        },

        normalizeRecord(record) {
            const message = normalizeHistory(record);
            if (recentDeliveries.has(`${message.chatId}:${message.messageId}`)) message.delivered = true;
            if (recentReads.has(`${message.chatId}:${message.messageId}`)) message.read = true;
            // 定位、预览和重连可能直接替换整个窗口，旧响应也不能让已确认的状态回退。
            return mergeReceipts(message, snapshotReceipts.get(`${message.chatId}:${message.messageId}`),
                this.findMessage(message.chatId, message.messageId));
        },

        // 仅以服务端确认属于当前发送者和会话的幂等标识关联；旧记录无标识时不猜测。
        reconcileHistoryPending(chatId, records) {
            const userId = useUserStore().userInfo?.userId;
            if (!userId) return;
            const confirmed = new Map(records
                .filter((record) => record.chatId === chatId && record.messageId
                    && record.clientMessageId && record.sender?.userId === userId)
                .map((record) => [record.clientMessageId, record]));
            if (!confirmed.size) return;
            const list = this.messagesByChat[chatId] || [];
            this.messagesByChat[chatId] = list.filter((message) => {
                if (message.messageId || !message.localId || message.sender?.userId !== userId
                    || !confirmed.has(message.localId)) return true;
                const record = confirmed.get(message.localId);
                outbox?.confirm(message.localId, record.messageId, record.type === 'recall');
                return false;
            });
        },

        // 历史接口可能与撤回请求并发返回旧快照，本地已确认撤回时必须继续显示占位。
        applyKnownRecall(message) {
            const recalledIds = this.recalledMessageIdsByChat[message.chatId] || [];
            // 撤回通知可能先于旧历史响应；不可保留引用快照中的原文。
            if (message.replyMessageId && (recalledIds.includes(message.replyMessageId) || message.replySummary?.recalled)) {
                message = { ...message, replySummary: { messageId: message.replyMessageId, recalled: true } };
            }
            if (!message.messageId) return message;
            if (message.type === 'recall' && !recalledIds.includes(message.messageId)) {
                // 也覆盖上次进程已提交消息墓碑、但尚未来得及清理媒体的情况。
                mediaCache?.invalidate({ kind: 'message', chatId: message.chatId, messageId: message.messageId });
                this.recalledMessageIdsByChat[message.chatId] = [...recalledIds, message.messageId];
            } else if (message.type !== 'recall' && !recalledIds.includes(message.messageId)) {
                return message;
            }
            return {
                ...message,
                type: 'recall',
                text: '',
                mentionSpans: [],
                mentionUserIds: [],
                mentionAll: false,
                imageUrl: '',
                imageDescription: '',
                fileUrl: '',
                fileName: '',
                fileSize: 0,
                contentType: '',
                duration: 0,
                replySummary: null,
                recallMessageId: message.messageId,
                status: 'sent',
            };
        },

        // ---- 已读 ----

        // 同一消息可能同时位于阅读窗口和实时尾页，回执和撤回都要更新两处。
        storedMessages(chatId) {
            const live = this.messagesByChat[chatId] || [];
            const view = this.windowFor(chatId);
            return view ? [...live, ...view.messages] : live;
        },

        // 未加载的消息可能已包含在列表快照中，也可能晚于回执到达，不能直接扣除其他消息的未读。
        scheduleUnreadRefresh() {
            if (unreadRefreshTimer !== null) return;
            const generation = syncGeneration;
            unreadRefreshTimer = setTimeout(() => {
                unreadRefreshTimer = null;
                if (generation === syncGeneration) this.fetchChats(generation, true, true).catch(() => {});
            }, 300);
        },

        // HTTP 确认和本人各端的 selfRead 共用去重集合；已读不等于本设备完成了接收。
        applyReadReceipt(chatId, messageIds, self) {
            const ids = new Set();
            for (const id of messageIds) {
                const key = `${chatId}:${id}`;
                if (!id || recentReads.has(key)) continue;
                recentReads.add(key);
                if (recentReads.size > this.memoryPolicy.recentIds) recentReads.delete(recentReads.values().next().value);
                ids.add(id);
            }
            if (!ids.size) return;
            messageCache?.markRead(chatId, ids);
            for (const item of [...this.storedMessages(chatId), ...(this.historyPreviews[chatId] || [])]) {
                if (ids.has(item.messageId)) item.read = true;
            }
            if (!self) return;
            if (chatId === this.currentChatId) ids.forEach((id) => this.unreadBelow.delete(id));
            removeEvictedUnread(chatId, ids);
            this.clearUnreadMentions(chatId, ids);
            const chat = this.findChat(chatId);
            let counted = 0;
            for (const id of ids) {
                if (countedSinceList.delete(`${chatId}:${id}`)) counted++;
            }
            if (chat) chat.unreadCount = Math.max(0, chat.unreadCount - counted);
            if (!chat || counted !== ids.size) this.scheduleUnreadRefresh();
        },

        // 断线时另一端可能已经标读，随后到达的旧 WS 帧不能重新触发未读、响铃或覆盖送达。
        mergeSnapshotReceipts(chatId, records) {
            const updates = new Map();
            for (const item of records) {
                if (item.read !== true && item.delivered !== true) continue;
                const key = `${chatId}:${item.messageId}`;
                const receipt = mergeReceipts({}, snapshotReceipts.get(key), item);
                snapshotReceipts.set(key, receipt);
                if (snapshotReceipts.size > this.memoryPolicy.recentIds) snapshotReceipts.delete(snapshotReceipts.keys().next().value);
                updates.set(item.messageId, receipt);
                if (receipt.read && chatId === this.currentChatId) this.unreadBelow.delete(item.messageId);
            }
            if (!updates.size) return;
            const userId = useUserStore().userId;
            for (const item of [...this.storedMessages(chatId), ...(this.historyPreviews[chatId] || [])]) {
                const receipt = updates.get(item.messageId);
                if (!receipt) continue;
                if (receipt.read && !item.read && item.sender?.userId !== userId && this.findChat(chatId)?.unreadCount) {
                    this.scheduleUnreadRefresh();
                }
                mergeReceipts(item, receipt);
            }
        },

        async markReadThroughLastReceived(chatId) {
            const userId = useUserStore().userInfo?.userId;
            if (!userId || !this.findChat(chatId)) return;
            const messages = this.messagesByChat[chatId] || [];
            // 立即捕获边界与本地消息；请求期间的新消息不参与本地状态更新。
            const boundary = [...messages].reverse().find((message) => message.messageId)?.messageId || this.readBoundaries[chatId];
            if (!boundary) {
                Notification.warning({
                    message: '无法标记已读',
                    description: '当前客户端尚无可用的消息边界，请先打开会话加载消息',
                    position: 'topRight',
                });
                return;
            }
            const captured = new Set(this.storedMessages(chatId)
                .filter((message) => message.messageId && message.sender?.userId
                    && message.sender.userId !== userId)
                .map((message) => message.messageId));
            for (const id of evictedUnread(chatId)) captured.add(id);
            const epoch = chatSessionEpoch;
            try {
                const unreadIds = await chatApi.markReadThrough(chatId, boundary);
                if (epoch !== chatSessionEpoch || !this.findChat(chatId) || !Array.isArray(unreadIds)) return;
                const unread = new Set(unreadIds);
                const confirmed = new Set([...captured].filter((id) => !unread.has(id)));
                this.applyReadReceipt(chatId, confirmed, true);
                // 按边界标读可能覆盖未加载的旧页；即使推送丢失也要核对角标。
                this.scheduleUnreadRefresh();
            } catch {
                // 失败或结果未知时不回退到无边界的全会话标读。
            }
        },

        async markRead(chatId, ids, retryOnFailure = true) {
            const chat = this.findChat(chatId);
            const userId = useUserStore().userInfo?.userId;
            if (!chat || !userId || this.cursors[chatId]?.offline) return;
            // 自动标读只能使用视口实际展示过的 ID，不能补入预渲染或已回收的消息。
            if (!ids?.length) return;
            const active = readRequests.get(chatId);
            if (active) {
                ids.forEach((id) => active.queued.add(id));
                return;
            }
            const epoch = chatSessionEpoch;
            const state = { queued: new Set(ids) };
            let inFlight = [];
            let retryIds = [];
            readRequests.set(chatId, state);
            try {
                while (state.queued.size && epoch === chatSessionEpoch) {
                    const batch = Array.from(state.queued).slice(0, 100);
                    inFlight = batch;
                    batch.forEach((id) => state.queued.delete(id));
                    const acknowledged = await chatApi.markRead(chatId, batch);
                    // 会话列表刷新会替换对象，但不会改变同账号下的会话身份。
                    if (epoch !== chatSessionEpoch || !this.findChat(chatId)) return;
                    if (!Array.isArray(acknowledged)) throw new Error('已读确认格式无效');
                    const batchIds = new Set(batch);
                    const confirmed = new Set(acknowledged.filter((id) => batchIds.has(id)));
                    this.applyReadReceipt(chatId, confirmed, true);
                    // 仅清除已确认的重复排队项；部分确认时其余 ID 走有界补偿。
                    confirmed.forEach((id) => state.queued.delete(id));
                    inFlight = batch.filter((id) => !confirmed.has(id));
                    if (inFlight.length) throw new Error('已读确认不完整');
                }
            } catch {
                // 请求结果未知时只保留原先已捕获的 ID；不回退到旧的全会话标读。
                retryIds = [...new Set([...inFlight, ...state.queued])];
            } finally {
                if (readRequests.get(chatId) === state) readRequests.delete(chatId);
                if (retryOnFailure && retryIds.length && epoch === chatSessionEpoch) {
                    // 只补偿一次，避免网络故障时形成无限重试。
                    setTimeout(() => {
                        if (epoch === chatSessionEpoch && this.findChat(chatId)) {
                            this.markRead(chatId, retryIds, false);
                        }
                    }, 1000);
                }
            }
        },

        // ---- 发送 ----

        async sendText(text, replyMessageId = '', mentions = {}) {
            await this.sendMessage({ type: 'text', text, replyMessageId, ...mentions });
        },

        async forwardMessage(message, chatId) {
            if (!message.messageId || message.status !== 'sent') return;
            await this.sendMessage({
                type: message.type, text: message.text, imageUrl: message.imageUrl,
                imageDescription: message.imageDescription, fileUrl: message.fileUrl,
                fileName: message.fileName, fileSize: message.fileSize,
                contentType: message.contentType, duration: message.duration,
                forwardMessageId: message.messageId,
            }, chatId);
        },

        // 发送图片消息（imageUrl 为文件上传接口返回的地址）
        async sendImage(imageUrl, chatId = this.currentChatId, replyMessageId = '', file) {
            await this.sendMessage({ type: 'image', imageUrl, replyMessageId }, chatId, file);
        },

        // 文字和图片共用一条图文消息，沿用普通消息的确认与重试机制。
        async sendTextImage(text, imageUrl, chatId = this.currentChatId, replyMessageId = '', mentions = {}, file) {
            await this.sendMessage({ type: 'textAndImage', text, imageUrl, replyMessageId, ...mentions }, chatId, file);
        },

        // 发送附件消息：type ∈ file/video/audio，url/name/size 来自上传结果
        async sendAttachment({ type, url, name, size, contentType, duration, replyMessageId = '' }, chatId = this.currentChatId, file) {
            await this.sendMessage({
                type,
                fileUrl: url,
                fileName: name,
                fileSize: size,
                contentType,
                duration,
                replyMessageId,
            }, chatId, file);
        },

        // 通用发送：先展示本地占位，原始消息帧提交到待发队列后才允许写 Socket。
        async sendMessage(payload, chatId = this.currentChatId, file) {
            const chat = this.findChat(chatId);
            const userStore = useUserStore();
            if (!chat || !userStore.userInfo) {
                return;
            }
            const message = {
                // messageId 仅接收服务端雪花 ID；localId 只用于发送确认前的本地渲染和重试。
                messageId: '',
                localId: uuid(),
                type: payload.type,
                mentionUserIds: payload.mentionUserIds || [],
                mentionAll: !!payload.mentionAll,
                mentionSpans: payload.mentionSpans || [],
                replyMessageId: payload.replyMessageId || '',
                forwardMessageId: payload.forwardMessageId || '',
                imageDescription: payload.imageDescription || '',
                isGroup: chat.chatType === 'group',
                chatId: chat.chatId,
                text: payload.text || '',
                imageUrl: normalizeAssetUrl(payload.imageUrl || ''),
                fileUrl: normalizeAssetUrl(payload.fileUrl || ''),
                fileName: payload.fileName || '',
                fileSize: payload.fileSize || 0,
                contentType: payload.contentType || '',
                duration: payload.duration || 0,
                sender: {
                    userId: userStore.userInfo.userId,
                    username: userStore.userInfo.username,
                    avatarUrl: normalizeAssetUrl(userStore.userInfo.avatarUrl || ''),
                },
                timestamp: Date.now(),
                status: 'sending',
                // 已读回执为拉取式：发出时对方必然未读，重新打开会话拉历史后更新
                read: chat.chatType === 'single' ? false : null,
            };
            if (file) mediaCache?.stage(message, file);
            this.pushMessage(chat.chatId, message);
            this.touchConversation(chat.chatId, summaryOf(message), message.timestamp);
            // 从响应式数组取回对象，确保后续状态更新能被界面观察到。
            const stored = this.messagesByChat[chat.chatId].find((item) => item.localId === message.localId);
            await this.transmitMessage(stored, payload);
        },

        // 失败重试：按消息上保留的原内容重新组帧发送
        async retryMessage(messageId) {
            const list = this.messagesByChat[this.currentChatId] || [];
            const message = list.find(
                (item) => item.messageId === messageId || item.localId === messageId
            );
            if (!message || message.status !== 'failed') {
                return;
            }
            message.status = 'sending';
            await this.transmitMessage(message, message);
        },

        // 首次组帧后保留原始字节；会话、资料或附件内容变化均不能改变同一请求。
        async transmitMessage(message, payload) {
            const chat = this.findChat(message.chatId);
            const userStore = useUserStore();
            if (!chat || !userStore.userInfo || message.sender.userId !== userStore.userInfo.userId) {
                mediaCache?.discard(message.localId);
                message.status = 'failed';
                return;
            }
            const queue = outbox;
            if (!queue) {
                mediaCache?.discard(message.localId);
                message.status = 'failed';
                Notification.warning({ message: '发送失败', description: 'IM 连接未就绪，请稍后重试', position: 'topRight' });
                return;
            }
            try {
                const frame = buildChatFrame({
                    chat,
                    me: userStore.userInfo,
                    type: payload.type,
                    clientMessageId: message.localId,
                    mentionUserIds: message.mentionUserIds,
                    mentionAll: message.mentionAll,
                    mentionSpans: message.mentionSpans,
                    replyMessageId: payload.replyMessageId || '',
                    forwardMessageId: payload.forwardMessageId || '',
                    imageDescription: payload.imageDescription || '',
                    timestamp: message.timestamp,
                    text: payload.text || '',
                    imageUrl: payload.imageUrl,
                    fileUrl: payload.fileUrl,
                    fileName: payload.fileName || '',
                    fileSize: payload.fileSize || 0,
                    contentType: payload.contentType || '',
                    duration: payload.duration || 0,
                });
                await queue.enqueue(message, frame);
            } catch {
                if (queue !== outbox) return;
                mediaCache?.discard(message.localId);
                message.status = 'failed';
                Notification.error({ message: '消息未发送', description: '无法保存待发消息，请检查本地存储后重试', position: 'topRight' });
            }
        },

        // 用本次登录的可信历史覆盖待发原帧，不让恢复操作切走用户正在浏览的历史页。
        restorePending(message, entry, recalled = false) {
            const { localId, chatId } = entry;
            const list = this.messagesByChat[chatId] || [];
            const confirmed = this.storedMessages(chatId).find((item) => item.messageId
                && item.clientMessageId === localId && item.sender?.userId === entry.userId);
            if (confirmed && !recalled) {
                this.messagesByChat[chatId] = list.filter((item) => item.messageId || item.localId !== localId);
                outbox?.confirm(localId, confirmed.messageId, confirmed.type === 'recall');
                return;
            }
            if (list.some((item) => item.localId === localId)) return;
            const preview = recalled ? { chatId, sender: message.sender, timestamp: message.timestamp,
                type: 'recall', isGroup: message.isGroup } : message;
            list.push({ ...preview, localId, retrySafe: entry.safe, status: entry.attempts ? 'unknown' : 'sending',
                read: message.isGroup ? null : false });
            this.messagesByChat[chatId] = list;
        },

        // 查询结果不含正文，不能用旧原帧覆盖已同步的历史或把老消息置顶。
        resolvePending(chatId, row) {
            const list = this.messagesByChat[chatId] || [];
            const index = list.findIndex((item) => !item.messageId && item.localId === row.clientMessageId);
            if (index >= 0) {
                const [pending] = list.splice(index, 1);
                if (!list.some((item) => item.messageId === row.messageId)) {
                    const confirmed = this.applyKnownRecall({ ...pending, messageId: row.messageId, chatSeq: row.chatSeq,
                        clientMessageId: row.clientMessageId, status: 'sent',
                        delivered: recentDeliveries.has(`${chatId}:${row.messageId}`) || pending.delivered,
                        read: recentReads.has(`${chatId}:${row.messageId}`) || pending.read });
                    if (row.status === 'SENT') mediaCache?.verify(confirmed, row.clientMessageId);
                    else mediaCache?.discard(row.clientMessageId);
                    const seq = historySequence(row.chatSeq);
                    const before = seq === null ? -1 : list.findIndex((item) => historySequence(item.chatSeq) > seq);
                    list.splice(before < 0 ? index : before, 0, confirmed);
                }
            }
            if (row.status === 'RECALLED') this.applyRecallToList(chatId, row.messageId, useUserStore().userId);
            this.limitMessages(chatId, this.readingHistory);
            messageCache?.schedule(chatId);
        },

        // 撤回自己 2 分钟内的消息：后端校验时限与身份、删除关联文件，成功后本地替换为撤回占位
        async recallMessage(messageId) {
            const chat = this.currentChat;
            if (!chat) {
                return;
            }
            const epoch = chatSessionEpoch;
            await chatApi.recallMessage(chat.chatId, messageId);
            if (epoch !== chatSessionEpoch || !this.findChat(chat.chatId)) return;
            const userStore = useUserStore();
            this.applyRecallToList(chat.chatId, messageId, userStore.userInfo ? userStore.userInfo.userId : '');
        },

        // 将指定消息替换为撤回占位，并在其为最后一条时更新会话摘要
        applyRecallToList(chatId, recallMessageId, operatorId, remote = false) {
            if (this.findChat(chatId)?.chatType !== 'group') inbox?.recall(chatId, recallMessageId);
            messageCache?.recall(chatId, recallMessageId);
            const recalledIds = this.recalledMessageIdsByChat[chatId] || [];
            if (!recalledIds.includes(recallMessageId)) {
                mediaCache?.invalidate({ kind: 'message', chatId, messageId: recallMessageId }, remote);
                this.recalledMessageIdsByChat[chatId] = [...recalledIds, recallMessageId];
            }
            if (this.historyPreviews[chatId]) {
                this.historyPreviews[chatId] = this.historyPreviews[chatId].map((item) => this.applyKnownRecall(item));
            }
            const live = this.messagesByChat[chatId];
            for (const list of [live, this.windowFor(chatId)?.messages]) {
                if (!list) continue;
                list.forEach((item) => {
                    if (item.replyMessageId === recallMessageId) {
                        item.replySummary = { messageId: recallMessageId, recalled: true };
                    }
                });
                const index = list.findIndex((item) => item.messageId === recallMessageId);
                if (index >= 0) {
                    list.splice(index, 1, this.applyKnownRecall({
                        ...list[index],
                        type: 'recall',
                        recallMessageId,
                        operatorId,
                    }));
                }
            }
            this.clearUnreadMentions(chatId, new Set([recallMessageId]));
            const chat = this.findChat(chatId);
            const lastId = live?.at(-1)?.messageId ?? this.readBoundaries[chatId];
            if (chat && lastId === recallMessageId) {
                chat.lastMessage = '[消息已撤回]';
            }
        },

        pushMessage(chatId, message) {
            const list = this.messagesByChat[chatId] || [];
            const recalledIds = this.recalledMessageIdsByChat[chatId] || [];
            if (message.messageId && recalledIds.includes(message.messageId)) {
                return false;
            }
            if (message.messageId && (this.wasEvicted(chatId, message.messageId) || this.findMessage(chatId, message.messageId))) {
                return false;
            }
            list.push(message);
            this.messagesByChat[chatId] = list;
            this.limitMessages(chatId, this.readingHistory);
            return true;
        },

        touchConversation(chatId, summary, time) {
            const chat = this.findChat(chatId);
            if (!chat) return;
            chat.lastMessage = summary;
            chat.lastMessageTime = new Date(time).toISOString();
            this.sortConversations();
        },

        // ---- 接收 ----

        handleIncoming(message) {
            // 撤回通知：替换本地对应消息为撤回占位（历史未加载时忽略，重载历史自然可见）
            if (message.type === 'recall') {
                if (message.chatId && message.recallMessageId) {
                    const me = useUserStore().userInfo;
                    const list = this.messagesByChat[message.chatId] || [];
                    const pending = message.clientMessageId && me && message.sender && message.sender.userId === me.userId
                        ? list.find((item) => item.localId === message.clientMessageId && !item.messageId)
                        : null;
                    if (pending) {
                        mediaCache?.discard(pending.localId);
                        pending.messageId = message.recallMessageId;
                        outbox?.confirm(pending.localId, message.recallMessageId, true);
                    }
                    this.applyRecallToList(message.chatId, message.recallMessageId, message.operatorId);
                    if (pending) this.limitMessages(message.chatId, this.readingHistory);
                }
                return;
            }

            const chatId = message.chatId;
            if (removedGroups.has(chatId)) return;
            mergeReceipts(message, snapshotReceipts.get(`${chatId}:${message.messageId}`));
            if (recentReads.has(`${chatId}:${message.messageId}`)) message.read = true;
            if (!chatId) {
                // 无会话归属的系统消息在 ws 层已单独提示
                return;
            }

            // 撤回通知可能先于旧消息或发送回执到达；不能让迟到帧恢复正文或创建会话。
            if (message.messageId && (this.recalledMessageIdsByChat[chatId] || []).includes(message.messageId)) return;

            let chat = this.findChat(chatId);
            if (!chat) {
                chat = this.createConversationFromMessage(message);
                if (!chat) return;
            }
            if (message.messageId) messageCache?.schedule(chatId);

            const userStore = useUserStore();
            const isOwnMessage =
                message.sender &&
                userStore.userInfo &&
                message.sender.userId === userStore.userInfo.userId;
            mediaCache?.verify(message, isOwnMessage ? message.clientMessageId : null);
            if (isOwnMessage) {
                // 没有正式 ID 的帧不是持久化确认。
                if (!message.messageId) return;
                if (recentDeliveries.has(`${chatId}:${message.messageId}`)) message.delivered = true;
                const list = this.messagesByChat[chatId] || [];
                // 服务端原样回传客户端时间戳；相同正式 ID 的重复回执仍可能用于
                // 清理已由快照写入的消息对应的本地待确认气泡。
                const confirmedIndex = message.messageId
                    ? list.findIndex((item) => item.messageId === message.messageId)
                    : -1;
                const candidates = list.filter(
                    (item) =>
                        !item.messageId &&
                        item.localId &&
                        !item.retrySafe &&
                        item.timestamp === message.timestamp &&
                        item.type === message.type &&
                        (item.text || '') === (message.text || '') &&
                        (item.imageUrl || '') === (message.imageUrl || '') &&
                        (item.fileUrl || '') === (message.fileUrl || '')
                );
                // 旧协议没有客户端幂等键；匹配不唯一时不能猜测是哪条。
                const pendingIndex = message.clientMessageId
                    ? list.findIndex((item) => !item.messageId && item.localId === message.clientMessageId)
                    : candidates.length === 1 ? list.indexOf(candidates[0]) : -1;
                if (pendingIndex >= 0 && !message.clientMessageId) mediaCache?.verify(message, list[pendingIndex].localId);
                if (confirmedIndex >= 0) {
                    if (pendingIndex >= 0) {
                        outbox?.confirm(list[pendingIndex].localId, message.messageId);
                        list.splice(pendingIndex, 1);
                    }
                    return;
                }
                if (pendingIndex >= 0) {
                    outbox?.confirm(list[pendingIndex].localId, message.messageId);
                    list.splice(pendingIndex, 1, {
                        ...list[pendingIndex],
                        ...message,
                        localId: list[pendingIndex].localId,
                        status: 'sent',
                    });
                    this.limitMessages(chatId, this.readingHistory);
                } else {
                    if (!this.pushMessage(chatId, { ...message, status: 'sent' })) return;
                }
                this.touchConversation(chatId, summaryOf(message), message.timestamp);
                return;
            }

            // 单聊收到对方消息时同步头像/昵称（后端会话列表无消息时头像可能为空）
            if (chat.chatType === 'single' && message.sender) {
                inbox?.receive(chatId, [message]);
                chat.avatarUrl = chat.avatarUrl || message.sender.avatarUrl;
                chat.title = chat.title || message.sender.username;
            }

            // 历史或实时消息已包含同一 ID（包括已撤回消息）时，不重复更新摘要、未读和通知。
            if (!this.pushMessage(chatId, { ...message, status: 'sent' })) return;
            this.touchConversation(chatId, summaryOf(message), message.timestamp);
            if (message.read === true) return;

            // 先累计未读，只有 MessageList 确认气泡进入可见区域后才发送回执。
            chat.unreadCount = (chat.unreadCount || 0) + 1;
            if (message.messageId) {
                countedSinceList.add(`${chatId}:${message.messageId}`);
                if (countedSinceList.size > this.memoryPolicy.recentIds) countedSinceList.delete(countedSinceList.values().next().value);
            }
            if (chatId === this.currentChatId && this.readingHistory && message.messageId) {
                this.unreadBelow.add(message.messageId);
            }
            const mentioned = chat.chatType === 'group' && !!message.messageId
                && message.mentionUserIds?.includes(useUserStore().userId);
            if (mentioned) {
                chat.unreadMentionMessageIds = [...new Set([...(chat.unreadMentionMessageIds || []), message.messageId])];
            }
            // 首次列表尚未返回时，免打扰状态未知；不为普通消息提前提醒。
            const shouldAlert = mentioned || (this.chatsLoaded && !chat.muted);
            if (shouldAlert) this.realtimeUnreadRevision += 1;
            if (chatId !== this.currentChatId && shouldAlert) {
                const setting = useSettingStore();
                if (setting.sound) {
                    playNotifySound();
                }
                if (setting.browserNotify) {
                    showBrowserNotification({
                        title: chat.title,
                        body: summaryOf(message),
                    });
                }
            }
        },

        createConversationFromMessage(message) {
            if (message.isGroup) {
                const chat = {
                    chatType: 'group',
                    chatId: message.chatId,
                    groupId: message.groupId,
                    title: '群聊',
                    avatarUrl: '',
                    targetUserId: '',
                    groupNum: '',
                    online: false,
                    memberCount: 0,
                    onlineCount: 0,
                    lastMessage: '',
                    lastMessageType: '',
                    lastMessageTime: '',
                    unreadCount: 0,
                };
                this.conversations.unshift(chat);
                return chat;
            }
            if (!message.sender) {
                return null;
            }
            // 本人其他设备刚创建的会话尚未出现在列表里，不能把自己当作聊天对象。
            const own = message.sender.userId === useUserStore().userId;
            if (own) {
                this.scheduleUnreadRefresh();
                if (!message.targetUserId) return null;
            }
            const chat = {
                chatType: 'single',
                chatId: message.chatId,
                title: own ? '好友' : message.sender.username || '好友',
                avatarUrl: own ? '' : message.sender.avatarUrl,
                targetUserId: own ? message.targetUserId : message.sender.userId,
                targetUserNum: '',
                groupId: '',
                groupNum: '',
                online: false,
                memberCount: 0,
                onlineCount: 0,
                lastMessage: '',
                lastMessageType: '',
                lastMessageTime: '',
                unreadCount: 0,
            };
            this.conversations.unshift(chat);
            return chat;
        },

        applyDelivery({ chatId, messageIds }) {
            if (this.findChat(chatId)?.chatType === 'group') return;
            const ids = new Set(messageIds);
            for (const id of ids) {
                recentDeliveries.add(`${chatId}:${id}`);
                if (recentDeliveries.size > this.memoryPolicy.recentIds) recentDeliveries.delete(recentDeliveries.values().next().value);
            }
            messageCache?.markDelivered(chatId, ids);
            for (const item of [...this.storedMessages(chatId), ...(this.historyPreviews[chatId] || [])]) {
                if (item.type !== 'recall' && ids.has(item.messageId)) item.delivered = true;
            }
        },

        applyRealtime({ type, payload }) {
            const { chatId, groupId } = payload;
            if (type === 'groupPresence') {
                const group = this.conversations.find((item) => item.chatType === 'group' && item.groupId === groupId);
                if (group && Number.isInteger(payload.onlineCount)) group.onlineCount = payload.onlineCount;
                return;
            }
            if (!chatId) return;
            const chat = this.findChat(chatId);
            if (type === 'group' && groupId) {
                if (payload.removed) {
                    removedGroups.add(chatId);
                    this.conversations = this.conversations.filter((item) => item.chatId !== chatId);
                    this.clearChatHistory(chatId);
                    delete this.groupRevisions[groupId];
                    delete this.mentionRevisions[groupId];
                    return;
                }
                removedGroups.delete(chatId);
                const state = {
                    chatType: 'group', chatId, groupId, groupNum: payload.groupNum, title: payload.title,
                    memberCount: payload.memberCount, onlineCount: payload.onlineCount ?? chat?.onlineCount ?? 0,
                    role: payload.role, muteAll: payload.muteAll === true, muteUntil: payload.muteUntil || null,
                };
                if (chat) Object.assign(chat, state);
                else this.conversations.unshift(normalizeChat(state));
                this.groupRevisions[groupId] = (this.groupRevisions[groupId] || 0) + 1;
                if (!['announcement', 'mute', 'mute-all'].includes(payload.operation)) {
                    this.mentionRevisions[groupId] = (this.mentionRevisions[groupId] || 0) + 1;
                }
                return;
            }
            if (type === 'preference' && chat) chat.muted = payload.muted === true;
            if (type === 'pin' && chat && typeof payload.pinned === 'boolean') chat.pinned = payload.pinned;
            if (!['read', 'selfRead'].includes(type) || !Array.isArray(payload.messageIds)) return;
            this.applyReadReceipt(chatId, payload.messageIds, type === 'selfRead');
        },

        // ---- 在线状态（WS PRESENCE）----

        applyPresence(userId, online) {
            this.conversations.forEach((item) => {
                if (item.chatType === 'single' && item.targetUserId === userId) {
                    item.online = online;
                }
            });
            useContactStore().applyPresence(userId, online);
        },

        // ---- WebSocket ----

        // 历史存储不可用时仅降级接收最近一页，不伪造持久化进度。
        async receiveUnreadSnapshots(generation) {
            for (const chat of this.conversations) {
                if (generation !== syncGeneration || !inbox?.available()) return;
                if (chat.chatType !== 'single' || !chat.unreadCount || this.cursors[chat.chatId]) continue;
                try {
                    await this.historySnapshot(chat.chatId, null, Math.min(100, Math.max(this.historyPageSize, chat.unreadCount)), null, true);
                } catch {
                    // 单个会话失败不阻塞其余会话，下次打开历史或重连再核对。
                }
            }
        },

        // 断线期间的消息与撤回通过无标读副作用的快照补齐。
        async syncAfterReconnect(generation) {
            let incomplete = false;
            try {
                await this.fetchChats(generation);
                if (generation !== syncGeneration) return;
                this.reconnectRevision++;
                const chatIds = new Set([...Object.keys(this.cursors), ...historyPageRequests.keys()]);
                // 纯实时窗口还没有分页游标，也可能错过其他设备的回执。
                for (const [chatId, messages] of Object.entries(this.messagesByChat)) {
                    if (messages.some((item) => item.messageId)) chatIds.add(chatId);
                }
                if (this.historyWindow) chatIds.add(this.historyWindow.chatId);
                for (const chatId of chatIds) {
                    try {
                        await this.syncChatSnapshot(chatId, generation);
                    } catch {
                        // 单个会话同步失败，不影响其余已经打开的会话。
                        incomplete = true;
                    }
                    if (generation !== syncGeneration) return;
                }
            } catch {
                incomplete = true;
            }
            if (incomplete && generation === syncGeneration) {
                // 旧服务端可能没有快照接口，不能回退到会标记已读的普通历史。
                Notification.warning({
                    message: '消息补偿未完成',
                    description: '请确认服务端已更新并检查网络后重新连接',
                    position: 'topRight',
                });
            }
        },

        async syncChatSnapshot(chatId, generation) {
            const pending = historyPageRequests.get(chatId);
            if (pending) await pending.catch(() => {});
            if (generation !== syncGeneration || !this.findChat(chatId)) return;
            if (messageCache) await messageCache.flush(chatId);
            const cursor = this.cursors[chatId];
            const view = this.windowFor(chatId);
            const current = () => generation === syncGeneration && this.findChat(chatId)
                && this.cursors[chatId] === cursor && this.windowFor(chatId) === view && !historyPageRequests.has(chatId);
            const existing = this.messagesByChat[chatId] || [];
            if ((!cursor && !view && !existing.some((item) => item.messageId)) || !current()) return;
            const initialIds = new Set(existing.map((item) => item.messageId).filter(Boolean));
            const anchor = existing.find((item) => item.messageId)?.messageId;
            // 长时间断线后不能把缺口全部拼在内存里。最多核对一个窗口，之后沿快照游标按需补页。
            const budget = this.currentChatId === chatId && !view ? this.historyLimit
                : this.memoryPolicy.idlePages * this.historyPageSize;
            const pages = [];
            let before = null;
            let page;
            while (pages.length < budget) {
                const limit = Math.min(100, budget - pages.length, Math.max(this.historyPageSize, existing.length));
                page = await this.historySnapshot(chatId, before, limit, null, true);
                if (!current()) return;
                if (!validHistoryPage(page, chatId, before, limit)) throw new Error('历史快照游标无效');
                pages.push(...page.records);
                if (!anchor || page.records.some((item) => item.messageId === anchor) || !page.hasMore) break;
                before = page.nextBeforeChatSeq;
            }
            const latestIds = new Set(pages.map((item) => item.messageId));
            if (!view && this.readingHistory && this.currentChatId === chatId && anchor && !latestIds.has(anchor)) {
                this.historyWindow = { chatId, ...cursor, messages: existing.filter((item) => item.messageId).slice(0, this.historyLimit) };
            }
            // 旧窗口与最新快照可能完全不相交。仅保留匹配项、待发项及请求期间收到的消息。
            const live = this.messagesByChat[chatId] || [];
            const evicted = (item) => initialIds.has(item.messageId) && !latestIds.has(item.messageId)
                && (item.chatSeq || page.hasMore);
            rememberEvicted(chatId, live.filter(evicted), this.memoryPolicy.recentIds);
            this.messagesByChat[chatId] = live.filter((item) => !evicted(item));
            this.mergeHistoryPage(chatId, pages, true, true);
            this.cursors[chatId] = pageCursor(page);
            this.limitMessages(chatId);
            const reading = this.windowFor(chatId);
            if (reading) await this.refreshHistoryWindow(reading, generation);
        },

        // 跳过阅读窗口与最新页之间的缺口，直接复核旧窗口内的撤回与已读状态。
        async refreshHistoryWindow(view, generation) {
            const { chatId, messages } = view;
            const last = historySequence(messages.at(-1)?.chatSeq);
            if (!last) return;
            let before = String(last + 1n);
            const refreshed = [];
            while (refreshed.length < messages.length) {
                const limit = Math.min(100, messages.length - refreshed.length);
                const page = await this.historySnapshot(chatId, before, limit, null, true);
                if (generation !== syncGeneration || this.historyWindow !== view || historyPageRequests.has(chatId)) return;
                if (!validHistoryPage(page, chatId, before, limit)) throw new Error('历史窗口校对失败');
                refreshed.push(...page.records);
                if (!page.hasMore || refreshed.length >= messages.length) {
                    if (refreshed.length) {
                        const rows = refreshed.map((item) => this.applyKnownRecall(this.normalizeRecord(item))).reverse();
                        this.historyWindow = { chatId, messages: rows, ...pageCursor(page) };
                    }
                    break;
                }
                before = page.nextBeforeChatSeq;
            }
        },

        subscribeMoments(postIds) {
            useSocialStore().subscriptions = [...postIds];
            wsClient?.subscribeMoments(postIds);
        },

        connectWs() {
            const userStore = useUserStore();
            if (!userStore.token || !userStore.userInfo) {
                return;
            }
            this.disconnectWs();
            const platform = getPlatform();

            const contactStore = useContactStore();
            contactStore.setMyUserId(userStore.userInfo.userId);

            wsClient = new ImWebSocket({
                url: platform.wsUrl,
                userId: userStore.userInfo.userId,
                token: userStore.token,
            });

            const socket = wsClient;
            const current = () => wsClient === socket && socket.userId === userStore.userId && socket.token === userStore.token;
            const mediaStorage = platform.mediaCache?.open(socket.userId, (event) => {
                if (!current()) return;
                if (event.kind === 'message') this.applyRecallToList(event.chatId, event.messageId, '', true);
                else if (event.kind === 'chat') {
                    // 媒体广播可以立即停用展示，但聊天记录的清理由完整会话快照决定。
                    mediaCache?.invalidate(event, true);
                    this.fetchChats(syncGeneration, true, true).catch(() => {});
                } else if (event.kind === 'clear') mediaCache?.invalidate(event, true);
            });
            mediaCache = new MediaCache(
                mediaStorage,
                (id, messageId) => current() && !!this.findChat(id) && !this.recalledMessageIdsByChat[id]?.includes(messageId),
                () => this.mediaReady && this.wsStatus,
            );
            reliability = new MessageReliability(socket.token, current);
            inbox = new MessageInbox(platform.inbox.open(socket.userId), socket, current,
                () => Notification.warning({ message: '收件存储异常', description: '暂无法确认送达，请检查本地存储并重新连接', position: 'topRight' }));
            const storage = platform.capabilities.localMessageCache ? platform.messageCache.open(socket.userId) : null;
            messageCache = new MessageCache(storage, {
                reliability,
                hasChat: (id) => !!this.findChat(id),
                online: () => current() && socket.ready,
                onPage: async (id, records, connection) => {
                    const chat = this.findChat(id);
                    if (!current() || !chat) return false;
                    // 后台增量也可能带回撤回墓碑，但不能给整段未查看的历史发放访问许可。
                    for (const record of records) {
                        const recalled = record.recalled ? record.messageId : record.replySummary?.recalled && record.replyMessageId;
                        if (recalled && !this.recalledMessageIdsByChat[id]?.includes(recalled)) {
                            this.applyRecallToList(id, recalled, record.recalled ? record.senderId : '');
                        }
                        if (record.recalled && record.senderId === socket.userId) mediaCache?.discard(record.clientMessageId);
                        if (connection === syncGeneration && socket.ready && record.content && !record.recalled
                            && !this.recalledMessageIdsByChat[id]?.includes(record.messageId)) {
                            mediaCache?.verify(normalizeHistory(record), record.senderId === socket.userId ? record.clientMessageId : null);
                        }
                    }
                    this.mergeSnapshotReceipts(id, records);
                    return chat.chatType !== 'single' || inbox.history(id, records);
                },
                onCommitted: (id, records) => {
                    // 仅为已显示的实时帧补序号并重排，不把全部离线页塞入内存，也不触发通知。
                    const live = this.messagesByChat[id];
                    if (!live?.length) return;
                    const ids = new Set(live.filter((item) => item.messageId && !item.chatSeq).map((item) => item.messageId));
                    const matched = records.filter((record) => ids.has(record.messageId));
                    if (matched.length) this.mergeHistoryPage(id, matched.reverse(), false);
                },
                onRepair: (id) => {
                    // 迟到消息可能落在已打开的窗口内部，复用无标读快照，不走实时通知路径。
                    if (current() && this.cursors[id]) this.syncChatSnapshot(id, syncGeneration).catch(() => {});
                },
                warn: (description) => {
                    if (current()) Notification.warning({ message: '消息补偿未完成', description, position: 'topRight' });
                },
            });
            outbox = new MessageOutbox(platform.outbox, socket, this, current, reliability,
                () => Notification.warning({ message: '待发消息存储异常', description: '请检查本地存储后重新连接', position: 'topRight' }));
            let hasConnected = false;
            wsClient
                .on('ready', () => {
                    this.wsStatus = true;
                    if (current()) {
                        // 版本未变时子窗不重绘，重连也必须主动恢复当前可见卡片订阅。
                        const social = useSocialStore();
                        socket.subscribeMoments([...social.subscriptions]);
                        social.reconnect();
                    }
                    inbox?.schedule(0);
                    recoveryPending = true;
                    contactStore.fetchContacts().catch(() => {});
                    contactStore.fetchFriendRequests().catch(() => {});
                    if (hasConnected || this.chatsLoaded) {
                        const generation = ++syncGeneration;
                        this.syncAfterReconnect(generation);
                    } else {
                        this.fetchChats(syncGeneration).catch(() => {});
                    }
                    hasConnected = true;
                })
                .on('disconnected', () => {
                    syncGeneration += 1;
                    this.mediaReady = false;
                    this.mediaEpoch++;
                    mediaCache?.pause();
                    clearTimeout(unreadRefreshTimer);
                    unreadRefreshTimer = null;
                    this.wsStatus = false;
                    outbox?.pause();
                    messageCache?.pause();
                })
                .on('reconnectFailed', () => {
                    this.wsStatus = false;
                    Notification.error({
                        message: 'IM 连接失败',
                        description: '实时消息已断开，请刷新页面重试',
                        position: 'topRight',
                    });
                })
                .on('authFailed', () => {
                    this.wsStatus = false;
                    Notification.error({
                        message: '登录已失效',
                        description: '账号可能已在其他设备登录，请重新登录',
                        position: 'topRight',
                    });
                    userStore.forceLogout();
                    window.location.hash = '#/login';
                })
                .on('realtime', (event) => this.applyRealtime(event))
                .on(socialConfig().protocol.socketEvent, (event) => {
                    if (current()) useSocialStore().receive(event);
                })
                .on('delivery', (event) => this.applyDelivery(event))
                .on('chat', (message) => {
                    this.handleIncoming(message);
                })
                .on('presence', (presence) => {
                    this.applyPresence(presence.userId, presence.status === 0);
                })
                .on('friendRequest', (event) => {
                    contactStore.fetchFriendRequests().catch(() => {});
                    // ACCEPTED=1；双方实时刷新好友及会话，避免必须刷新页面。
                    if (event.status === 1) {
                        if (current()) useSocialStore().reconnect();
                        contactStore.fetchContacts().catch(() => {});
                        this.fetchChats().catch(() => {});
                    }
                    const myId = userStore.userId;
                    if (event.eventType === 0 && event.receiverId === myId) {
                        Notification.info({ message: '新的好友申请', description: '请到「联系人-新朋友」查看', position: 'topRight' });
                    } else if (event.eventType === 1 && event.requesterId === myId && event.status === 1) {
                        Notification.info({ message: '好友申请已同意', position: 'topRight' });
                    }
                })
                .on('system', (text) => {
                    if (text) {
                        Notification.info({ message: '系统消息', description: text, position: 'topRight' });
                    }
                });

            wsClient.connect();
        },

        disconnectWs() {
            syncGeneration += 1;
            clearTimeout(unreadRefreshTimer);
            unreadRefreshTimer = null;
            recoveryPending = false;
            reliability?.close();
            reliability = null;
            outbox?.close();
            outbox = null;
            inbox?.close();
            inbox = null;
            this.mediaReady = false;
            this.mediaEpoch++;
            mediaCache?.close();
            mediaCache = null;
            messageCache?.close();
            messageCache = null;
            if (wsClient) {
                wsClient.close();
                wsClient = null;
            }
            this.wsStatus = false;
        },

        // 退出登录后重置全部聊天状态
        reset() {
            chatSessionEpoch += 1;
            this.disconnectWs();
            readRequests.clear();
            recentReads.clear();
            recentDeliveries.clear();
            snapshotReceipts.clear();
            countedSinceList.clear();
            removedGroups.clear();
            this.groupRevisions = {};
            this.mentionRevisions = {};
            this.reconnectRevision = 0;
            historyPageRequests.clear();
            this.conversations = [];
            this.currentChatId = null;
            this.messagesByChat = {};
            this.resetMessageWindows();
            this.historyPreviews = {};
            this.recalledMessageIdsByChat = {};
            this.cursors = {};
            this.historyLoadingByChat = {};
            this.chatsLoaded = false;
        },
    },
});
