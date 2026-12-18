// 单聊收件：只有本地事务已经提交的消息才能进入 HTTP 确认批次。与已读、会话水位无关。
import { confirmDelivery } from '@/api/chat.js';
import { normalizeHistory } from './messageCodec.js';

export class MessageInbox {
    constructor(storage, socket, current, warn) {
        this.storage = storage;
        this.socket = socket;
        this.current = current;
        this.warn = warn;
        this.retryMs = 1000;
    }

    available() {
        return !this.closed && this.current() && this.socket.ready && this.socket.deliveryAckSupported;
    }

    storageError() {
        if (!this.warned && !this.closed && this.current()) {
            this.warned = true;
            this.warn();
        }
    }

    recall(chatId, messageId) {
        if (!this.closed && this.current() && chatId && messageId) {
            this.storage.recall(chatId, messageId).catch(() => this.storageError());
        }
    }

    // 补偿执行器须等收件和撤回事务完成再提交历史进度；普通浏览允许异步处理。
    async history(chatId, records) {
        if (this.closed || !this.current()) return false;
        const incoming = [];
        const recalled = new Set();
        for (const record of records) {
            if (record.isGroup || record.chatId !== chatId) continue;
            if (record.replySummary?.recalled && record.replyMessageId) recalled.add(record.replyMessageId);
            if (record.recalled) recalled.add(record.messageId);
            else if (record.senderId && record.senderId !== this.socket.userId) incoming.push(normalizeHistory(record));
        }
        try {
            for (const id of recalled) await this.storage.recall(chatId, id);
            return await this.receive(chatId, incoming);
        } catch {
            this.storageError();
            return false;
        }
    }

    async receive(chatId, messages) {
        if (this.closed || !this.current()) return false;
        if (this.socket.ready && !this.socket.deliveryAckSupported) return true;
        const records = messages.filter((item) => !item.isGroup && item.messageId && item.sender?.userId
            && item.sender.userId !== this.socket.userId
            && ['text', 'image', 'textAndImage', 'file', 'audio', 'video'].includes(item.type));
        if (!records.length) return true;
        try {
            await this.storage.save(chatId, records);
            this.schedule();
            return true;
        } catch {
            this.storageError();
            return false;
        }
    }

    schedule(delay = 150) {
        if (!this.available() || this.timer) return;
        if (this.running) {
            this.reschedule = true;
            return;
        }
        this.timer = setTimeout(() => this.drain(), delay);
    }

    async drain() {
        this.timer = null;
        this.running = true;
        let retryDelay;
        let network = false;
        try {
            while (this.available()) {
                const { deviceId, pending } = await this.storage.pending(100);
                if (!pending.length) return;
                const batches = new Map();
                for (const { chatId, messageId } of pending) {
                    if (!batches.has(chatId)) batches.set(chatId, []);
                    batches.get(chatId).push(messageId);
                }
                for (const [chatId, ids] of batches) {
                    if (!this.available()) return;
                    network = true;
                    if (await confirmDelivery(chatId, ids, deviceId) !== true) throw new Error('送达确认响应无效');
                    network = false;
                    if (this.closed || !this.current()) return;
                    await this.storage.confirm(chatId, ids, deviceId);
                    this.retryMs = 1000;
                }
            }
        } catch {
            if (!network) this.storageError();
            retryDelay = this.retryMs;
            this.retryMs = Math.min(60000, retryDelay * 2);
        } finally {
            this.running = false;
            if (retryDelay || this.reschedule) this.schedule(retryDelay);
            this.reschedule = false;
        }
    }

    close() {
        this.closed = true;
        clearTimeout(this.timer);
        this.storage.close();
    }
}
