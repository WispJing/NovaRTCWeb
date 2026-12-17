// 双向历史分页与增量同步。只持久化服务端确认的记录，不缓存凭据、待发帧或附件字节。
import { getHistorySnapshot, syncHistory } from '@/api/chat.js';

// 服务端决定完整页的成员及顺序；不能把本地最大序号当成已经连续同步的水位。
function unpack(page, chatId, cached, before, after, limit) {
    if (page?.chatId !== chatId || !Array.isArray(page.entries) || page.entries.length > limit
        || typeof page.hasMore !== 'boolean' || (page.hasMore && page.entries.length !== limit)) {
        throw new Error('消息同步页无效');
    }
    const byId = new Map(cached.map((item) => [item.messageId, item]));
    const seen = new Set();
    let previous = before || after;
    const records = page.entries.map((entry) => {
        const { messageId, chatSeq, read, delivered, recalled, replyRecalled } = entry;
        const local = byId.get(messageId);
        const source = entry.record || local;
        if (!messageId || seen.has(messageId) || source?.chatId !== chatId || source.messageId !== messageId
            || typeof chatSeq !== 'string' || !/^[1-9]\d*$/.test(chatSeq)
            || (previous && (after ? BigInt(chatSeq) <= BigInt(previous) : BigInt(chatSeq) >= BigInt(previous)))) {
            throw new Error('消息同步顺序或内容无效');
        }
        previous = chatSeq;
        seen.add(messageId);
        if (!entry.record && source.chatSeq === chatSeq && (!read || source.read) && (!delivered || source.delivered)
            && (!recalled || source.recalled)
            && (!replyRecalled || source.replySummary?.recalled || source.recalled)) return source;
        // 既处理仅返回状态的缓存命中，也避免迟到的完整快照覆盖本地已确认状态。
        const record = {
            ...source, chatSeq,
            read: local?.read || source.read || read,
            delivered: local?.delivered === true || source.delivered === true || delivered === true,
            recalled: local?.recalled || source.recalled || recalled,
        };
        if (record.recalled) {
            delete record.messageText;
            delete record.content;
            delete record.replySummary;
        } else if (replyRecalled || local?.replySummary?.recalled) {
            record.replySummary = { messageId: record.replyMessageId, recalled: true };
        }
        return record;
    });
    return { chatId, records, hasMore: page.hasMore, nextBeforeChatSeq: records.at(-1)?.chatSeq };
}

// 双向翻页与后台同步共用同一套顺序校验。浏览较新页不等于已连续同步，不能据此推进水位。
export async function syncHistoryPage(chatId, { before, after, limit, silent }, cached = []) {
    const page = await syncHistory({
        chatId, beforeChatSeq: before, afterChatSeq: after, limit,
        knownMessageIds: cached.map((item) => item.messageId),
    }, silent);
    return unpack(page, chatId, cached, before, after, limit);
}

export class MessageCache {
    constructor(storage, hasChat, onPage) {
        this.storage = storage;
        this.hasChat = hasChat;
        this.onPage = onPage;
        this.pending = new Set();
        this.inFlight = new Map();
        this.revisions = new Map();
        this.closed = false;
    }

    // 仅存储故障降级；服务端拒绝、同步校验失败仍由上层处理。
    async access(operation) {
        if (!this.storage) return null;
        try {
            return await operation(this.storage);
        } catch {
            if (this.storage) {
                this.disableStorage();
                console.warn('[IM] 本地消息缓存不可用，改用在线历史快照');
            }
            return null;
        }
    }

    disableStorage() {
        this.storage?.close();
        this.storage = null;
        clearTimeout(this.timer);
        this.pending.clear();
    }

    close() {
        this.closed = true;
        this.disableStorage();
    }

    remove(chatId) {
        this.revisions.set(chatId, (this.revisions.get(chatId) || 0) + 1);
        this.pending.delete(chatId);
        this.inFlight.delete(chatId);
        this.access((storage) => storage.remove(chatId));
    }

    markRead(chatId, ids) {
        if (ids.size && this.hasChat(chatId)) this.access((storage) => storage.markRead(chatId, ids));
    }

    markDelivered(chatId, ids) {
        if (ids.size && this.hasChat(chatId)) this.access((storage) => storage.markDelivered(chatId, ids));
    }

    recall(chatId, id) {
        if (this.hasChat(chatId)) this.access((storage) => storage.recall(chatId, id));
    }

    async page(chatId, options) {
        const { before, after, limit, preview, silent } = options;
        const revision = this.revisions.get(chatId);
        const current = () => !this.closed && revision === this.revisions.get(chatId) && this.hasChat(chatId);
        // 仅在线核对成功的页交给收件持久化，预览和离线回退不代表本次接收。
        const online = (page) => {
            if (!current()) return null;
            if (Array.isArray(page?.records) && (!page.chatId || page.chatId === chatId)
                && page.records.every((record) => record?.chatId === chatId && record.messageId)) {
                this.onPage?.(chatId, page.records);
            }
            return page;
        };
        const local = await this.access((storage) => storage.page(chatId, { before, after, limit }));
        if (!current()) return null;
        if (!local) {
            const page = after ? await syncHistoryPage(chatId, options) : await getHistorySnapshot(chatId, before, limit, silent);
            return online(page);
        }
        const cached = local.records;
        if (cached.length) preview?.(cached);
        try {
            const page = await syncHistoryPage(chatId, options, cached);
            if (!current()) return null;
            // 命中的不可变正文不重复写盘；初始化仍须将首屏和起始水位放在同一事务。
            const records = local.head === '0' ? page.records : page.records.filter((item) => !cached.includes(item));
            if (records.length) await this.access((storage) => storage.save(chatId, records, { latest: !before && !after }));
            return online(page);
        } catch (error) {
            if (!current()) return null;
            if (!after && (error.response?.status === 404 || error.response?.status === 405)) {
                this.disableStorage();
                const page = await getHistorySnapshot(chatId, before, limit, silent);
                return online(page);
            }
            // 只在传输失败时保留本地历史。业务拒绝、权限变化和无效响应不能伪装为同步成功。
            if (!silent && error.isAxiosError && !error.response && cached.length) {
                return { chatId, records: cached, nextBeforeChatSeq: cached.at(-1).chatSeq,
                    hasMore: cached.length === limit, offline: true };
            }
            throw error;
        }
    }

    async reconcile(chats) {
        const heads = await this.access((storage) => storage.heads(chats.map((chat) => chat.chatId)));
        if (!heads || this.closed) return;
        for (const { chatId, lastChatSeq } of chats) {
            if (lastChatSeq && lastChatSeq !== heads[chatId]) this.schedule(chatId);
        }
    }

    // WS 帧没有 chatSeq。合并一小段时间内的收发确认，以服务端序号落库，绝不以客户端时间推进。
    schedule(chatId) {
        if (!this.storage || !this.hasChat(chatId)) return;
        this.pending.add(chatId);
        if (!this.timer && !this.running) this.timer = setTimeout(() => this.drain(), 200);
    }

    async drain() {
        this.timer = null;
        this.running = true;
        while (this.pending.size && this.storage) {
            await this.flush(this.pending.values().next().value);
        }
        this.running = false;
    }

    // 重连时先复用正向补齐结果，再核对已展示页的撤回与已读，避免同时下载两份正文。
    flush(chatId) {
        if (this.inFlight.has(chatId)) return this.inFlight.get(chatId);
        if (!this.pending.delete(chatId)) return;
        const task = this.advance(chatId).catch(() => {
            // 保留最后成功提交的水位，下次 WS 消息或重连继续；不阻塞其他会话。
        }).finally(() => {
            if (this.inFlight.get(chatId) === task) this.inFlight.delete(chatId);
        });
        this.inFlight.set(chatId, task);
        return task;
    }

    async advance(chatId) {
        const revision = this.revisions.get(chatId);
        const current = () => this.storage && this.hasChat(chatId) && this.revisions.get(chatId) === revision;
        const local = await this.access((storage) => storage.page(chatId, { limit: 1 }));
        if (!current() || !local) return;
        if (local.head === '0') {
            // 新账号只初始化最近一页，不遍历整个会话历史。
            await this.page(chatId, { limit: 20, silent: true });
            return;
        }
        let after = local.head;
        while (current()) {
            const response = await syncHistory({ chatId, afterChatSeq: after, limit: 100 }, true);
            if (!current()) return;
            const page = unpack(response, chatId, [], null, after, 100);
            if (!page.records.length) {
                // Redis 分配序号与 Mongo 落库并非同一事务。较小序号可能晚到，回看最近页补漏。
                await this.page(chatId, { limit: 20, silent: true });
                return;
            }
            await this.access((storage) => storage.save(chatId, page.records, { after }));
            if (!current()) return;
            this.onPage?.(chatId, page.records);
            if (!page.hasMore) return;
            after = page.records.at(-1).chatSeq;
        }
    }
}
