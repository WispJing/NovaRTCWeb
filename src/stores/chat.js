// 会话 / 消息 / WebSocket 连接（应用核心状态）
// - 会话列表：/api/chat/list
// - 历史消息：/api/chat/history（chatSeq 游标分页）
// - 实时收发：wsClient（Protobuf），发送组帧规则见 im/messageCodec.js

import { defineStore } from 'pinia';
import { Notification } from 'animal-island-vue';
import * as chatApi from '@/api/chat.js';
import * as contactApi from '@/api/contact.js';
import { ImWebSocket } from '@/im/wsClient.js';
import { buildChatFrame, normalizeHistory } from '@/im/messageCodec.js';
import { uuid } from '@/utils/id.js';
import { playNotifySound, showBrowserNotification } from '@/utils/notify.js';
import { useUserStore } from './user.js';
import { useContactStore } from './contact.js';
import { useSettingStore } from './setting.js';

// ws 实例不进响应式 state，避免 Proxy 包装 WebSocket 对象
let wsClient = null;

const HISTORY_LIMIT = 20;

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
    if (message.type === 'system') return message.text || '[系统消息]';
    return message.text || '';
}

export const useChatStore = defineStore('chat', {
    state: () => ({
        conversations: [],
        currentChatId: null,
        messagesByChat: {},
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

        async fetchChats() {
            const list = await chatApi.listChats();
            this.conversations = (list || []).map(normalizeChat);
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
            this.currentChatId = chatId;
            if (!this.messagesByChat[chatId]) {
                await this.loadHistory(chatId);
            } else {
                // 已加载过的会话：拉取一次历史以刷新已读回执（后端为拉取式）
                this.refreshReadStatus(chatId);
            }
            this.markRead(chatId);
        },

        // 重新拉取最新一页历史，按 messageId 更新已读状态（不触发整列表重建）
        async refreshReadStatus(chatId) {
            try {
                const page = await chatApi.getHistory(chatId, null, HISTORY_LIMIT);
                const list = this.messagesByChat[chatId];
                if (!list) return;
                const readMap = new Map(
                    (page.records || []).map((record) => [record.messageId, record.read])
                );
                list.forEach((message) => {
                    if (readMap.has(message.messageId)) {
                        const value = readMap.get(message.messageId);
                        message.read = value === null || value === undefined ? null : !!value;
                    }
                });
            } catch {
                // 刷新失败不影响当前展示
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
            this.historyLoading = true;
            try {
                const page = await chatApi.getHistory(chatId, null, HISTORY_LIMIT);
                const records = (page.records || [])
                    .map((record) => this.normalizeRecord(record))
                    .reverse(); // 接口倒序返回，前端按时间升序保存
                this.messagesByChat[chatId] = records;
                this.cursors[chatId] = {
                    next: page.nextBeforeChatSeq,
                    hasMore: page.hasMore,
                };
            } finally {
                this.historyLoading = false;
            }
        },

        // 上拉加载更早消息
        async loadOlder(chatId) {
            const cursor = this.cursors[chatId];
            if (!cursor || !cursor.hasMore || this.historyLoading) {
                return;
            }
            this.historyLoading = true;
            try {
                const page = await chatApi.getHistory(chatId, cursor.next, HISTORY_LIMIT);
                const older = (page.records || [])
                    .map((record) => this.normalizeRecord(record))
                    .reverse();
                this.messagesByChat[chatId] = [...older, ...(this.messagesByChat[chatId] || [])];
                this.cursors[chatId] = {
                    next: page.nextBeforeChatSeq,
                    hasMore: page.hasMore,
                };
            } finally {
                this.historyLoading = false;
            }
        },

        normalizeRecord(record) {
            return normalizeHistory(record);
        },

        // ---- 已读 ----

        markRead(chatId) {
            const chat = this.findChat(chatId);
            if (chat) {
                chat.unreadCount = 0;
            }
            chatApi.markRead(chatId).catch(() => {});
        },

        // ---- 发送 ----

        async sendText(text) {
            const chat = this.currentChat;
            const userStore = useUserStore();
            if (!chat || !userStore.userInfo) {
                return;
            }
            const message = {
                messageId: uuid(),
                type: 'text',
                isGroup: chat.chatType === 'group',
                chatId: chat.chatId,
                text,
                sender: {
                    userId: userStore.userInfo.userId,
                    username: userStore.userInfo.username,
                    avatarUrl: userStore.userInfo.avatarUrl,
                },
                timestamp: Date.now(),
                status: 'sending',
                // 已读回执为拉取式：发出时对方必然未读，重新打开会话拉历史后更新
                read: chat.chatType === 'single' ? false : null,
            };
            this.pushMessage(chat.chatId, message);
            this.touchConversation(chat.chatId, summaryOf(message), message.timestamp);

            if (!wsClient || !wsClient.ready) {
                message.status = 'failed';
                Notification.warning({ message: '发送失败', description: 'IM 连接未就绪，请稍后重试', position: 'topRight' });
                return;
            }
            const frame = buildChatFrame({ chat, me: userStore.userInfo, type: 'text', text });
            const sent = wsClient.send(frame);
            message.status = sent ? 'sent' : 'failed';
            if (!sent) {
                Notification.warning({ message: '发送失败', description: 'IM 连接已断开', position: 'topRight' });
            }
        },

        pushMessage(chatId, message) {
            const list = this.messagesByChat[chatId] || [];
            if (message.messageId && list.some((item) => item.messageId === message.messageId)) {
                return;
            }
            list.push(message);
            this.messagesByChat[chatId] = list;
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
            const chatId = message.chatId;
            if (!chatId) {
                // 无会话归属的系统消息在 ws 层已单独提示
                return;
            }

            let chat = this.findChat(chatId);
            if (!chat) {
                chat = this.createConversationFromMessage(message);
                if (!chat) return;
            }

            // 单聊收到对方消息时同步头像/昵称（后端会话列表无消息时头像可能为空）
            if (chat.chatType === 'single' && message.sender) {
                chat.avatarUrl = chat.avatarUrl || message.sender.avatarUrl;
                chat.title = chat.title || message.sender.username;
            }

            this.pushMessage(chatId, { ...message, status: 'sent' });
            this.touchConversation(chatId, summaryOf(message), message.timestamp);

            if (chatId === this.currentChatId) {
                this.markRead(chatId);
            } else {
                chat.unreadCount = (chat.unreadCount || 0) + 1;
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

            wsClient
                .on('ready', () => {
                    this.wsStatus = true;
                })
                .on('disconnected', () => {
                    this.wsStatus = false;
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
                .on('friendRequest', () => {
                    contactStore.fetchFriendRequests().catch(() => {});
                    Notification.info({ message: '新的好友申请', description: '请到「联系人-新朋友」查看', position: 'topRight' });
                })
                .on('system', (text) => {
                    if (text) {
                        Notification.info({ message: '系统消息', description: text, position: 'topRight' });
                    }
                });

            wsClient.connect();
        },

        disconnectWs() {
            if (wsClient) {
                wsClient.close();
                wsClient = null;
            }
            this.wsStatus = false;
        },

        // 退出登录后重置全部聊天状态
        reset() {
            this.disconnectWs();
            this.conversations = [];
            this.currentChatId = null;
            this.messagesByChat = {};
            this.cursors = {};
            this.chatsLoaded = false;
        },
    },
});
