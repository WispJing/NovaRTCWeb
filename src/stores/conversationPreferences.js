// 会话偏好：置顶按账号保存在当前客户端；免打扰由会话列表读取并写回服务端。
import { defineStore } from 'pinia';
import { Notification } from 'animal-island-vue';
import { useChatStore } from './chat.js';

const PINNED_KEY_PREFIX = 'ImPinnedChats:';

function pinnedKey(userId) {
    return `${PINNED_KEY_PREFIX}${userId}`;
}

function readPinned(userId) {
    const stored = JSON.parse(localStorage.getItem(pinnedKey(userId)) || '[]');
    return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string' && id) : [];
}

export const useConversationPreferencesStore = defineStore('conversationPreferences', {
    state: () => ({
        userId: '',
        pinnedChatIds: [],
    }),
    getters: {
        isPinned: (state) => (chatId) => state.pinnedChatIds.includes(chatId),
        isMuted: () => (chatId) => !!useChatStore().findChat(chatId)?.muted,
    },
    actions: {
        loadForAccount(userId) {
            this.userId = userId || '';
            try {
                this.pinnedChatIds = this.userId ? readPinned(this.userId) : [];
            } catch {
                this.pinnedChatIds = [];
            }
        },
        syncPinned(event) {
            if (this.userId && event.storageArea === localStorage
                && (event.key === null || event.key === pinnedKey(this.userId))) {
                this.loadForAccount(this.userId);
            }
        },
        togglePinned(chatId) {
            if (!this.userId || !chatId) return;
            const pinned = this.isPinned(chatId);
            try {
                // 以最新本地值为基准，避免覆盖同账号其他标签页对不同会话的调整。
                const next = new Set(readPinned(this.userId));
                if (pinned) next.delete(chatId);
                else next.add(chatId);
                this.pinnedChatIds = [...next];
                localStorage.setItem(pinnedKey(this.userId), JSON.stringify(this.pinnedChatIds));
            } catch {
                if (this.isPinned(chatId) !== !pinned) {
                    this.pinnedChatIds = pinned ? this.pinnedChatIds.filter((id) => id !== chatId) : [...this.pinnedChatIds, chatId];
                }
                Notification.warning({ message: '置顶设置未能保存', description: '本次打开期间有效。', position: 'topRight' });
            }
        },
        toggleMuted(chatId) {
            return useChatStore().toggleConversationMute(chatId);
        },
    },
});
