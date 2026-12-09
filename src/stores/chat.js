// 会话 / 消息 / WebSocket 连接（应用核心状态）
// - 会话列表：/api/chat/list
// - 历史消息：/api/chat/history（chatSeq 游标分页）
// - 实时收发：wsClient（Protobuf），发送组帧规则见 im/messageCodec.js
//
// 已读判定策略（对齐 QQ/微信，核心是「新消息真正被看到才算已读」）：
// 1. 打开/切换到某会话 = 已读该会话全部消息；
// 2. 其余场景标记已读需同时满足：窗口可见（未最小化、页面未隐藏，被其他窗口
//    遮挡但会话仍打开视为可见）且消息列表视图停留在底部；视图不在底部时
//    累计未读，直到用户滚动到底部才标记已读（由 MessageList 判定）；
// 3. 窗口最小化/页面隐藏期间收到的消息不算已读，未读数累计，回到前台后按第 2 条判定。
// 4. 群聊后端恒返回 read=false，无已读回执语义，不参与回执刷新。
//
// 已读回执为拉取式：后端标记已读时不推送，发送方通过 /api/chat/history 返回的
// read 字段（自己的单聊消息 = 对方是否已读）刷新，触发点：切回会话、
// 回到前台且无未读、5 秒轮询补偿（有未读时跳过，因后端 history 会顺带标已读，
// 未真正看到不能算已读）。

import { defineStore } from 'pinia';
import { Notification } from 'animal-island-vue';
import * as chatApi from '@/api/chat.js';
import * as contactApi from '@/api/contact.js';
import { ImWebSocket } from '@/im/wsClient.js';
import { buildChatFrame, normalizeHistory } from '@/im/messageCodec.js';
import { uuid } from '@/utils/id.js';
import { normalizeAssetUrl } from '@/utils/assetUrl.js';
import { playNotifySound, showBrowserNotification } from '@/utils/notify.js';
import { useUserStore } from './user.js';
import { useContactStore } from './contact.js';
import { useSettingStore } from './setting.js';

// ws 实例不进响应式 state，避免 Proxy 包装 WebSocket 对象
let wsClient = null;

// 已读回执轮询定时器（连接时启动，断开时清理）
let readPollTimer = null;
const readRequests = new Map();
const receiptRequests = new Set();
// 重连补偿跨多个请求；断开或重新连接后，旧补偿结果不再生效。
let syncGeneration = 0;
// 登录态重置后，已取得响应但尚未写入的旧请求也必须失效。
let chatSessionEpoch = 0;
// 确认超时仅表示结果未知，不能认定服务器没有保存。
const sendAckTimers = new Map();
const SEND_ACK_TIMEOUT = 15000;

const HISTORY_LIMIT = 20;

function clearSendAckTimer(localId) {
    const timer = sendAckTimers.get(localId);
    if (timer) clearTimeout(timer);
    sendAckTimers.delete(localId);
}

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
        online: !!vo.online,
        memberCount: vo.memberCount || 0,
        onlineCount: vo.onlineCount || 0,
        lastMessage: vo.lastMessage || '',
        lastMessageType: vo.lastMessageType || '',
        lastMessageTime: vo.lastMessageTime || '',
        unreadCount: vo.unreadCount || 0,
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

export const useChatStore = defineStore('chat', {
    state: () => ({
        conversations: [],
        currentChatId: null,
        messagesByChat: {},
        // 记录本次登录期间收到的撤回，防止并发历史请求或延迟 WS 消息恢复原内容。
        recalledMessageIdsByChat: {},
        cursors: {},
        historyLoading: false,
        wsStatus: false,
        chatsLoaded: false,
    }),

    getters: {
        currentChat: (state) =>
            state.conversations.find((item) => item.chatId === state.currentChatId) || null,
        currentMessages: (state) => state.messagesByChat[state.currentChatId] || [],
        unreadTotal: (state) =>
            state.conversations.reduce((sum, item) => sum + (item.unreadCount || 0), 0),
    },

    actions: {
        // ---- 会话列表 ----

        async fetchChats(generation = null) {
            // 请求期间收到的实时更新不能被较早的列表快照覆盖。
            const epoch = chatSessionEpoch;
            const before = new Map(this.conversations.map((chat) => [chat.chatId, { ...chat }]));
            const list = await chatApi.listChats();
            if (epoch !== chatSessionEpoch || (generation !== null && generation !== syncGeneration)) return;
            const current = new Map(this.conversations.map((chat) => [chat.chatId, chat]));
            const merged = (list || []).map((vo) => {
                const chat = normalizeChat(vo);
                const existing = current.get(chat.chatId);
                const snapshot = before.get(chat.chatId);
                current.delete(chat.chatId);
                if (!existing) return chat;
                if (!snapshot) return existing;
                Object.keys(chat).forEach((key) => {
                    if (existing[key] === snapshot[key]) return;
                    // 服务器快照和实时事件可能重叠，避免用较小本地值覆盖断线期间的未读。
                    // 显式标记已读则保留本地的零；缺少服务端水位时不能精确合并增量。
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
            });
            this.conversations = merged;
            this.sortConversations();
            this.chatsLoaded = true;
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

        // ---- 打开会话 ----

        async openChat(chatId) {
            const epoch = chatSessionEpoch;
            this.currentChatId = chatId;
            // 实时消息可能已创建数组，但并不代表历史已经加载。
            if (!this.cursors[chatId]) {
                await this.loadHistory(chatId);
            } else {
                // 已加载过的会话：拉取一次历史以刷新已读回执（后端为拉取式）
                this.refreshReadStatus(chatId);
            }
            if (epoch === chatSessionEpoch && this.currentChatId === chatId) this.markRead(chatId);
        },

        // 从无副作用快照逐页刷新所有已加载的待回执消息，包括旧页。
        async refreshReadStatus(chatId) {
            if (receiptRequests.has(chatId)) return;
            const pending = new Set((this.messagesByChat[chatId] || [])
                .filter((message) => message.status === 'sent' && message.read === false && message.messageId)
                .map((message) => message.messageId));
            if (!pending.size) return;
            receiptRequests.add(chatId);
            const epoch = chatSessionEpoch;
            try {
                let before = null;
                while (pending.size) {
                    const page = await chatApi.getHistorySnapshot(chatId, before, 100);
                    if (epoch !== chatSessionEpoch) return;
                    const list = this.messagesByChat[chatId] || [];
                    const byId = new Map(list.map((message) => [message.messageId, message]));
                    for (const record of page.records || []) {
                        if (!pending.delete(record.messageId)) continue;
                        const message = byId.get(record.messageId);
                        // 已读不可因并发旧响应回退。
                        if (message && record.read === true) message.read = true;
                    }
                    if (!page.hasMore || page.nextBeforeChatSeq == null || page.nextBeforeChatSeq === before) break;
                    before = page.nextBeforeChatSeq;
                }
            } catch {
                // 旧服务端没有快照接口时不回退到有副作用的历史接口。
            } finally {
                if (epoch === chatSessionEpoch) receiptRequests.delete(chatId);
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
                });
            } else {
                this.conversations.unshift(chat);
            }
            await this.openChat(chat.chatId);
        },

        // ---- 历史消息 ----

        async loadHistory(chatId) {
            const epoch = chatSessionEpoch;
            this.historyLoading = true;
            try {
                const page = await chatApi.getHistorySnapshot(chatId, null, HISTORY_LIMIT);
                if (epoch !== chatSessionEpoch) return;
                const records = (page.records || [])
                    .map((record) => this.normalizeRecord(record))
                    .map((message) => this.applyKnownRecall(message))
                    .reverse(); // 接口倒序返回，前端按时间升序保存
                // 先放历史，再合并请求期间收到的消息；相同服务端 ID 仅保留一条。
                const live = this.messagesByChat[chatId] || [];
                const liveById = new Map(live.filter((item) => item.messageId).map((item) => [item.messageId, item]));
                const historyIds = new Set(records.map((item) => item.messageId).filter(Boolean));
                this.messagesByChat[chatId] = [
                    ...records.map((item) => {
                        const liveMessage = liveById.get(item.messageId);
                        if (!liveMessage) return item;
                        // 已撤回的历史记录优先于先前收到的原文，不能被合并覆盖。
                        return this.applyKnownRecall({ ...item, ...liveMessage });
                    }),
                    ...live.filter((item) => !item.messageId || !historyIds.has(item.messageId)),
                ];
                this.cursors[chatId] = {
                    next: page.nextBeforeChatSeq,
                    hasMore: page.hasMore,
                };
            } finally {
                if (epoch === chatSessionEpoch) this.historyLoading = false;
            }
        },

        // 上拉加载更早消息
        async loadOlder(chatId) {
            const cursor = this.cursors[chatId];
            if (!cursor || !cursor.hasMore || this.historyLoading) {
                return;
            }
            const epoch = chatSessionEpoch;
            this.historyLoading = true;
            try {
                const page = await chatApi.getHistorySnapshot(chatId, cursor.next, HISTORY_LIMIT);
                if (epoch !== chatSessionEpoch) return;
                const older = (page.records || [])
                    .map((record) => this.normalizeRecord(record))
                    .map((message) => this.applyKnownRecall(message))
                    .reverse();
                const current = this.messagesByChat[chatId] || [];
                const currentIds = new Set(current.map((item) => item.messageId).filter(Boolean));
                this.messagesByChat[chatId] = [
                    ...older.filter((item) => !item.messageId || !currentIds.has(item.messageId)),
                    ...current.map((item) => this.applyKnownRecall(item)),
                ];
                this.cursors[chatId] = {
                    next: page.nextBeforeChatSeq,
                    hasMore: page.hasMore,
                };
            } finally {
                if (epoch === chatSessionEpoch) this.historyLoading = false;
            }
        },

        normalizeRecord(record) {
            return normalizeHistory(record);
        },

        // 历史接口可能与撤回请求并发返回旧快照，本地已确认撤回时必须继续显示占位。
        applyKnownRecall(message) {
            const recalledIds = this.recalledMessageIdsByChat[message.chatId] || [];
            if (!message.messageId) return message;
            if (message.type === 'recall' && !recalledIds.includes(message.messageId)) {
                this.recalledMessageIdsByChat[message.chatId] = [...recalledIds, message.messageId];
            } else if (message.type !== 'recall' && !recalledIds.includes(message.messageId)) {
                return message;
            }
            return {
                ...message,
                type: 'recall',
                text: '',
                imageUrl: '',
                imageDescription: '',
                fileUrl: '',
                fileName: '',
                fileSize: 0,
                contentType: '',
                duration: 0,
                recallMessageId: message.messageId,
                status: 'sent',
            };
        },

        // ---- 已读 ----

        async markRead(chatId, targetMessageId = null) {
            const list = this.messagesByChat[chatId] || [];
            const boundary = targetMessageId
                ? list.find((message) => message.messageId === targetMessageId)
                : [...list].reverse().find((message) => message.messageId);
            const chat = this.findChat(chatId);
            if (!boundary || !chat) return;
            const active = readRequests.get(chatId);
            if (active) {
                active.queued = boundary.messageId;
                return;
            }
            const known = new Set(list.map((message) => message.messageId).filter(Boolean));
            const epoch = chatSessionEpoch;
            const state = { queued: false };
            readRequests.set(chatId, state);
            try {
                const unreadIds = await chatApi.markRead(chatId, boundary.messageId);
                if (epoch === chatSessionEpoch && this.findChat(chatId) === chat && Array.isArray(unreadIds)) {
                    const unread = new Set(unreadIds);
                    const userId = useUserStore().userInfo?.userId;
                    // 合并请求期间到达的消息，避免覆盖快照生成后的实时增量。
                    for (const message of this.messagesByChat[chatId] || []) {
                        if (message.messageId && !known.has(message.messageId) && message.read !== true
                            && message.sender?.userId !== userId) {
                            unread.add(message.messageId);
                        }
                    }
                    chat.unreadCount = unread.size;
                }
            } catch {
                // 未确认成功时保留未读数；旧服务端不支持精确标记时也不能回退。
            } finally {
                if (readRequests.get(chatId) === state) readRequests.delete(chatId);
                if (state.queued && epoch === chatSessionEpoch && this.currentChatId === chatId
                    && document.visibilityState === 'visible') {
                    this.markRead(chatId, state.queued);
                }
            }
        },

        // 当前会话是否存在我发出且未确认已读的单聊消息（回执轮询条件）
        hasPendingReadReceipts(chatId) {
            const list = this.messagesByChat[chatId] || [];
            return list.some((message) => message.status === 'sent' && message.read === false);
        },

        // 页面回到前台：仅刷新未确认的已读回执（标记已读由 MessageList 按可见+到底判定）
        onVisibilityChange() {
            if (document.visibilityState !== 'visible') return;
            const chat = this.currentChat;
            if (!chat || chat.chatType !== 'single') return;
            if (this.hasPendingReadReceipts(chat.chatId)) {
                this.refreshReadStatus(chat.chatId);
            }
        },

        // 已读回执轮询补偿：发送方停留页面时定期拉取对方已读状态（拉取式回执）
        pollReadReceipts() {
            if (document.visibilityState !== 'visible') return;
            const chat = this.currentChat;
            if (!chat || chat.chatType !== 'single') return;
            if (this.hasPendingReadReceipts(chat.chatId)) {
                this.refreshReadStatus(chat.chatId);
            }
        },

        // ---- 发送 ----

        async sendText(text) {
            await this.sendMessage({ type: 'text', text });
        },

        // 发送图片消息（imageUrl 为文件上传接口返回的地址）
        async sendImage(imageUrl, chatId = this.currentChatId) {
            await this.sendMessage({ type: 'image', imageUrl }, chatId);
        },

        // 文字和图片共用一条图文消息，沿用普通消息的确认与重试机制。
        async sendTextImage(text, imageUrl, chatId = this.currentChatId) {
            await this.sendMessage({ type: 'textAndImage', text, imageUrl }, chatId);
        },

        // 发送附件消息：type ∈ file/video/audio，url/name/size 来自上传结果
        async sendAttachment({ type, url, name, size, contentType, duration }, chatId = this.currentChatId) {
            await this.sendMessage({
                type,
                fileUrl: url,
                fileName: name,
                fileSize: size,
                contentType,
                duration,
            }, chatId);
        },

        // 通用发送：本地先推消息占位，再组帧经 WS 发送（文本/图片/附件共用）
        async sendMessage(payload, chatId = this.currentChatId) {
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

        // 组帧并经 WS 发送，回写发送状态（发送与重试共用）
        async transmitMessage(message, payload) {
            const chat = this.findChat(message.chatId);
            const userStore = useUserStore();
            if (!chat || !userStore.userInfo || message.sender.userId !== userStore.userInfo.userId) {
                message.status = 'failed';
                return;
            }
            if (!wsClient || !wsClient.ready) {
                message.status = 'failed';
                Notification.warning({ message: '发送失败', description: 'IM 连接未就绪，请稍后重试', position: 'topRight' });
                return;
            }
            const frame = buildChatFrame({
                chat,
                me: userStore.userInfo,
                type: payload.type,
                clientMessageId: message.localId,
                timestamp: message.timestamp,
                text: payload.text || '',
                imageUrl: normalizeAssetUrl(payload.imageUrl || ''),
                fileUrl: normalizeAssetUrl(payload.fileUrl || ''),
                fileName: payload.fileName || '',
                fileSize: payload.fileSize || 0,
                contentType: payload.contentType || '',
                duration: payload.duration || 0,
            });
            let sent;
            try {
                sent = wsClient.send(frame);
            } catch {
                // 无法证明异常时数据没有发出，不提供可能重复投递的重试。
                message.status = 'unknown';
                return;
            }
            // 写入 Socket 不代表服务端已持久化；超时也不能证明服务器没有保存。
            message.status = sent ? 'sending' : 'failed';
            if (!sent) {
                Notification.warning({ message: '发送失败', description: 'IM 连接已断开', position: 'topRight' });
                return;
            }
            clearSendAckTimer(message.localId);
            const { chatId, localId } = message;
            sendAckTimers.set(localId, setTimeout(() => {
                sendAckTimers.delete(localId);
                const pending = (this.messagesByChat[chatId] || []).find((item) => item.localId === localId);
                if (pending && pending.status === 'sending') pending.status = 'unknown';
            }, SEND_ACK_TIMEOUT));
        },

        // 连接中断时，已写入 Socket 但未确认的消息不能安全判定为失败。
        markPendingUnknown() {
            Object.values(this.messagesByChat).forEach((list) => {
                list.forEach((message) => {
                    if (message.status !== 'sending') return;
                    clearSendAckTimer(message.localId);
                    message.status = 'unknown';
                });
            });
        },

        // 撤回自己 2 分钟内的消息：后端校验时限与身份、删除关联文件，成功后本地替换为撤回占位
        async recallMessage(messageId) {
            const chat = this.currentChat;
            if (!chat) {
                return;
            }
            await chatApi.recallMessage(chat.chatId, messageId);
            const userStore = useUserStore();
            this.applyRecallToList(chat.chatId, messageId, userStore.userInfo ? userStore.userInfo.userId : '');
        },

        // 将指定消息替换为撤回占位，并在其为最后一条时更新会话摘要
        applyRecallToList(chatId, recallMessageId, operatorId) {
            const recalledIds = this.recalledMessageIdsByChat[chatId] || [];
            if (!recalledIds.includes(recallMessageId)) {
                this.recalledMessageIdsByChat[chatId] = [...recalledIds, recallMessageId];
            }
            const list = this.messagesByChat[chatId];
            if (list) {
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
            const chat = this.findChat(chatId);
            const last = list && list.length ? list[list.length - 1] : null;
            if (chat && last && last.messageId === recallMessageId) {
                chat.lastMessage = '[消息已撤回]';
            }
        },

        pushMessage(chatId, message) {
            const list = this.messagesByChat[chatId] || [];
            const recalledIds = this.recalledMessageIdsByChat[chatId] || [];
            if (message.messageId && recalledIds.includes(message.messageId)) {
                return false;
            }
            if (message.messageId && list.some((item) => item.messageId === message.messageId)) {
                return false;
            }
            list.push(message);
            this.messagesByChat[chatId] = list;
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
                        clearSendAckTimer(pending.localId);
                        pending.messageId = message.recallMessageId;
                    }
                    this.applyRecallToList(message.chatId, message.recallMessageId, message.operatorId);
                }
                return;
            }

            const chatId = message.chatId;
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

            const userStore = useUserStore();
            const isOwnMessage =
                message.sender &&
                userStore.userInfo &&
                message.sender.userId === userStore.userInfo.userId;
            if (isOwnMessage) {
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
                if (confirmedIndex >= 0) {
                    if (pendingIndex >= 0) {
                        clearSendAckTimer(list[pendingIndex].localId);
                        list.splice(pendingIndex, 1);
                    }
                    return;
                }
                if (pendingIndex >= 0) {
                    clearSendAckTimer(list[pendingIndex].localId);
                    list.splice(pendingIndex, 1, {
                        ...list[pendingIndex],
                        ...message,
                        localId: list[pendingIndex].localId,
                        status: 'sent',
                    });
                } else {
                    this.pushMessage(chatId, { ...message, status: 'sent' });
                }
                this.touchConversation(chatId, summaryOf(message), message.timestamp);
                return;
            }

            // 单聊收到对方消息时同步头像/昵称（后端会话列表无消息时头像可能为空）
            if (chat.chatType === 'single' && message.sender) {
                chat.avatarUrl = chat.avatarUrl || message.sender.avatarUrl;
                chat.title = chat.title || message.sender.username;
            }

            // 历史或实时消息已包含同一 ID（包括已撤回消息）时，不重复更新摘要、未读和通知。
            if (!this.pushMessage(chatId, { ...message, status: 'sent' })) return;
            this.touchConversation(chatId, summaryOf(message), message.timestamp);

            // 新消息先累计未读；当前会话由 MessageList 在「可见且滚动到底」时
            // 标记已读，视图不在底部或窗口隐藏时保持未读（对齐 QQ/微信）
            chat.unreadCount = (chat.unreadCount || 0) + 1;
            if (chatId !== this.currentChatId) {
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
            const chat = {
                chatType: 'single',
                chatId: message.chatId,
                title: message.sender.username || '好友',
                avatarUrl: message.sender.avatarUrl,
                targetUserId: message.sender.userId,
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

        // 断线期间的消息与撤回通过无标读副作用的快照补齐。
        async syncAfterReconnect(generation) {
            try {
                await this.fetchChats(generation);
                if (generation !== syncGeneration) return;
                const chatIds = Object.keys(this.cursors);
                for (const chatId of chatIds) {
                    await this.syncChatSnapshot(chatId, generation);
                    if (generation !== syncGeneration) return;
                }
            } catch {
                if (generation !== syncGeneration) return;
                // 旧服务端可能没有快照接口，不能回退到会标记已读的普通历史。
                Notification.warning({
                    message: '消息补偿未完成',
                    description: '请确认服务端已更新并检查网络后重新连接',
                    position: 'topRight',
                });
            }
        },

        async syncChatSnapshot(chatId, generation) {
            const existing = this.messagesByChat[chatId] || [];
            // 往回覆盖已加载范围，既补新消息也能发现断线期间发生的撤回。
            const anchor = existing.find((item) => item.messageId && item.chatSeq != null)?.messageId;
            const pages = [];
            let before = null;
            for (;;) {
                const page = await chatApi.getHistorySnapshot(chatId, before, 100);
                if (generation !== syncGeneration) return;
                const records = page.records || [];
                pages.push(...records);
                if ((anchor && records.some((item) => item.messageId === anchor)) || !page.hasMore) break;
                if (page.nextBeforeChatSeq == null || page.nextBeforeChatSeq === before) {
                    throw new Error('历史快照游标无效');
                }
                before = page.nextBeforeChatSeq;
            }
            const snapshot = pages.map((record) => this.applyKnownRecall(this.normalizeRecord(record))).reverse();
            const current = this.messagesByChat[chatId] || [];
            const currentById = new Map(current.filter((item) => item.messageId).map((item) => [item.messageId, item]));
            const snapshotIds = new Set(snapshot.map((item) => item.messageId).filter(Boolean));
            const firstTime = snapshot.length ? snapshot[0].timestamp : 0;
            const unmatched = current.filter((item) => !item.messageId || !snapshotIds.has(item.messageId));
            const merged = snapshot.map((item) => {
                const live = currentById.get(item.messageId);
                if (!live) return item;
                // 快照中的撤回状态优先，避免恢复断线期间被撤回的原内容。
                return this.applyKnownRecall(item.type === 'recall' ? { ...live, ...item } : { ...item, ...live });
            });
            this.messagesByChat[chatId] = [
                ...unmatched.filter((item) => item.timestamp < firstTime),
                ...merged,
                ...unmatched.filter((item) => item.timestamp >= firstTime),
            ];
        },

        connectWs() {
            const userStore = useUserStore();
            if (!userStore.token || !userStore.userInfo) {
                return;
            }
            this.disconnectWs();

            const contactStore = useContactStore();
            contactStore.setMyUserId(userStore.userInfo.userId);

            wsClient = new ImWebSocket({
                url: import.meta.env.VITE_WS_URL || 'ws://localhost:9688/ws',
                userId: userStore.userInfo.userId,
                token: userStore.token,
            });

            let hasConnected = false;
            wsClient
                .on('ready', () => {
                    this.wsStatus = true;
                    if (hasConnected) {
                        const generation = ++syncGeneration;
                        this.syncAfterReconnect(generation);
                    }
                    hasConnected = true;
                })
                .on('disconnected', () => {
                    syncGeneration += 1;
                    this.wsStatus = false;
                    this.markPendingUnknown();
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

            // 前台可见性监听：回到前台补已读（先移除再绑定，避免重连重复绑定）
            document.removeEventListener('visibilitychange', this.onVisibilityChange);
            document.addEventListener('visibilitychange', this.onVisibilityChange);

            // 已读回执轮询补偿：5 秒一次，仅在可见 + 单聊 + 存在未回执消息时真正请求
            readPollTimer = setInterval(this.pollReadReceipts, 5000);
        },

        disconnectWs() {
            syncGeneration += 1;
            if (readPollTimer) {
                clearInterval(readPollTimer);
                readPollTimer = null;
            }
            document.removeEventListener('visibilitychange', this.onVisibilityChange);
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
            sendAckTimers.forEach((timer) => clearTimeout(timer));
            sendAckTimers.clear();
            readRequests.clear();
            receiptRequests.clear();
            this.conversations = [];
            this.currentChatId = null;
            this.messagesByChat = {};
            this.recalledMessageIdsByChat = {};
            this.cursors = {};
            this.historyLoading = false;
            this.chatsLoaded = false;
        },
    },
});
