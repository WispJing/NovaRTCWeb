// 聊天内存分页：实时尾页与正在阅读的历史窗口分开。回收只解除 JS 引用，不删 SQLite 或服务端历史。
// WS 没有 chatSeq；一旦淘汰到纯 WS 页，下一次翻页要先用快照找回边界，不能猜序号。
import { useUserStore } from './user.js';

export function historySequence(value) {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return BigInt(value);
    if (typeof value === 'string' && /^\d+$/.test(value)) {
        const sequence = BigInt(value);
        if (sequence > 0n) return sequence;
    }
    return null;
}

export function validHistoryPage(page, chatId, before, limit) {
    if (!page || (page.chatId && page.chatId !== chatId) || !Array.isArray(page.records)
        || page.records.length > limit || (page.hasMore && !page.records.length)) return false;
    let previous = historySequence(before);
    for (const record of page.records) {
        const seq = historySequence(record?.chatSeq);
        if (!record?.messageId || record.chatId !== chatId || !seq || (previous && seq >= previous)) return false;
        previous = seq;
    }
    return !page.hasMore || historySequence(page.nextBeforeChatSeq) === previous;
}

export function pageCursor(page) {
    return { next: page.nextBeforeChatSeq, hasMore: !!page.hasMore, offline: !!page.offline };
}

// 同一消息的实时回执与历史快照可能乱序。只向前合并，不用已读推断设备已落盘。
export function mergeReceipts(target, ...sources) {
    for (const source of sources) {
        if (source?.read === true) target.read = true;
        if (source?.delivered === true) target.delivered = true;
    }
    return target;
}

// 发送中、失败、确认未知的本地气泡没有可恢复的服务器副本，独立于历史页预算。
function isPending(item) {
    return item.localId && !item.messageId;
}

// 只留有界的 ID，不留消息对象。已接收但未读的 WS 帧被回收后，仍按原规则在打开会话或到底时标读。
const evictedIds = new Map();
const unreadIds = new Map();

export function rememberEvicted(chatId, items, limit) {
    const myId = useUserStore().userId;
    for (const item of items) {
        const id = item.messageId;
        if (!id) continue;
        evictedIds.set(`${chatId}:${id}`, { chatId, id });
        if (!item.chatSeq && !item.read && item.sender?.userId && item.sender.userId !== myId) {
            if (!unreadIds.has(chatId)) unreadIds.set(chatId, new Set());
            unreadIds.get(chatId).add(id);
        }
    }
    while (evictedIds.size > limit) {
        const [key, entry] = evictedIds.entries().next().value;
        evictedIds.delete(key);
        removeEvictedUnread(entry.chatId, [entry.id]);
    }
}

export function removeEvictedUnread(chatId, ids) {
    if (!ids) {
        unreadIds.delete(chatId);
        return;
    }
    const pending = unreadIds.get(chatId);
    if (!pending) return;
    for (const id of ids) pending.delete(id);
    if (!pending.size) unreadIds.delete(chatId);
}

export function evictedUnread(chatId) {
    return unreadIds.get(chatId) || [];
}

export const messageWindowActions = {
    windowFor(chatId) {
        return this.historyWindow?.chatId === chatId ? this.historyWindow : null;
    },

    findMessage(chatId, id) {
        return this.windowFor(chatId)?.messages.find((item) => item.messageId === id)
            || this.messagesByChat[chatId]?.find((item) => item.messageId === id);
    },

    wasEvicted(chatId, id) {
        return evictedIds.has(`${chatId}:${id}`);
    },

    resetMessageWindows() {
        evictedIds.clear();
        unreadIds.clear();
        this.historyWindow = null;
        this.idleChatIds = [];
        this.readBoundaries = {};
        this.readingHistory = false;
        this.latestRevision = 0;
    },

    // 只有一个前台阅读窗口。切换会话时，旧会话只留最近页，再按最近使用顺序回收冷会话。
    selectChat(chatId, locating = false) {
        const previous = this.currentChatId;
        if (previous && (previous !== chatId || (!locating && this.browsingHistory))) {
            this.cancelHistoryRequest(previous);
        }
        if (!locating || !this.windowFor(chatId)) this.historyWindow = null;
        this.readingHistory = locating;
        this.currentChatId = chatId;
        this.idleChatIds = this.idleChatIds.filter((id) => id !== chatId);
        if (previous && previous !== chatId) this.limitMessages(previous);
        if (!locating) this.latestRevision++;
    },

    async returnToLatest(chatId, sending = false) {
        const view = this.windowFor(chatId);
        if (!view || chatId !== this.currentChatId) return;
        this.cancelHistoryRequest(chatId);
        const reload = !this.cursors[chatId] || this.cursors[chatId].offline;
        // 跨会话定位可能只有历史窗口。取不到最新页时保留原文和重试入口，不切换成空列表。
        if (reload && !sending) {
            const loaded = await this.loadHistory(chatId).catch(() => false);
            if (!loaded || this.historyWindow !== view) return;
        }
        this.historyWindow = null;
        this.readingHistory = false;
        this.latestRevision++;
        if (reload && sending) this.loadHistory(chatId).catch(() => {});
    },

    // 淘汰前记住右键标读所需的最新消息 ID；不为此常驻整条消息和附件信息。
    retainTail(chatId, count) {
        const list = this.messagesByChat[chatId] || [];
        const confirmed = list.filter((item) => !isPending(item));
        const remove = confirmed.length - count;
        if (remove > 0) {
            const last = confirmed.at(-1);
            if (last.messageId) this.readBoundaries[chatId] = last.messageId;
            rememberEvicted(chatId, confirmed.slice(0, remove), this.memoryPolicy.recentIds);
            let skipped = 0;
            const kept = list.filter((item) => {
                if (isPending(item)) return true;
                return ++skipped > remove;
            });
            if (kept.length) this.messagesByChat[chatId] = kept;
            else delete this.messagesByChat[chatId];
            const cursor = this.cursors[chatId];
            if (cursor && count) {
                this.cursors[chatId] = { ...cursor, next: confirmed[remove].chatSeq || null, hasMore: true };
            }
        }
        if (!count) {
            this.cancelHistoryRequest(chatId);
            delete this.cursors[chatId];
        }
    },

    limitMessages(chatId, protectView = false) {
        const active = this.currentChatId === chatId;
        const list = this.messagesByChat[chatId] || [];
        const { idlePages, idleChats } = this.memoryPolicy;
        if (!active && (list.length || this.cursors[chatId])) {
            this.idleChatIds = [...this.idleChatIds.filter((id) => id !== chatId), chatId];
            while (this.idleChatIds.length > idleChats) this.retainTail(this.idleChatIds.shift(), 0);
        }
        if (!active || this.windowFor(chatId)) {
            const limit = idlePages * this.historyPageSize;
            if (list.length > limit) this.retainTail(chatId, limit);
            return;
        }
        if (list.length <= this.historyLimit) return;
        const confirmed = list.filter((item) => !isPending(item));
        if (confirmed.length <= this.historyLimit) return;
        if (protectView) {
            // 正在向上读时回收较新页；尾部仍单独收发实时消息，不把不连续的两段拼进视图。
            const cursor = this.cursors[chatId] || { hasMore: true };
            this.historyWindow = { ...cursor, chatId, messages: confirmed.slice(0, this.historyLimit) };
            this.retainTail(chatId, idlePages * this.historyPageSize);
        } else {
            // 连续收发每次回收整页，避免每新增一条就重排数组和虚拟列表索引。
            const pages = Math.ceil((confirmed.length - this.historyLimit) / this.historyPageSize);
            this.retainTail(chatId, confirmed.length - pages * this.historyPageSize);
        }
    },
};
