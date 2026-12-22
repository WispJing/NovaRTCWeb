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
    constructor(storage, { hasChat, onPage, online, onRepair, onCommitted, warn, reliability }) {
        this.reliability = reliability;
        this.storage = storage;
        this.hasChat = hasChat;
        this.onPage = onPage;
        this.online = online;
        this.onRepair = onRepair;
        this.onCommitted = onCommitted;
        this.warn = warn;
        this.audits = new Set();
        this.repairs = new Set();
        this.wakeups = new Map();
        this.failures = new Map();
        this.epoch = 0;
        this.pending = new Set();
        this.inFlight = new Map();
        this.revisions = new Map();
        this.closed = false;
    }

    // 仅存储故障降级；服务端拒绝、同步校验失败仍由上层处理。
    async access(operation, syncCurrent) {
        if (!this.storage) return null;
        try {
            return await operation(this.storage);
        } catch {
            if (this.storage) {
                if (syncCurrent?.()) this.reliability.record('syncFailed');
                this.disableStorage();
                this.warn('本地历史存储不可用，已改用在线快照，请检查存储空间后重新登录');
            }
            return null;
        }
    }

    disableStorage() {
        this.storage?.close();
        this.storage = null;
        this.pause();
    }

    pause() {
        this.epoch++;
        clearTimeout(this.timer);
        this.timer = null;
        for (const timer of this.wakeups.values()) clearTimeout(timer);
        this.wakeups.clear();
        this.audits.clear();
        this.failures.clear();
        this.pending.clear();
    }

    close() {
        this.closed = true;
        this.disableStorage();
    }

    remove(chatId) {
        this.revisions.set(chatId, (this.revisions.get(chatId) || 0) + 1);
        clearTimeout(this.wakeups.get(chatId));
        this.wakeups.delete(chatId);
        this.failures.delete(chatId);
        this.audits.delete(chatId);
        this.repairs.delete(chatId);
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
                // 仅交回本次请求的连接版本。历史存储降级不等于聊天断线。
                this.onPage(chatId, page.records, options.connection).catch(() => {});
            }
            return page;
        };
        const local = await this.access((storage) => storage.page(chatId, { before, after, limit }));
        if (!current()) return null;
        const cached = local?.records || [];
        const offlinePage = () => ({
            chatId, records: cached, nextBeforeChatSeq: cached.at(-1)?.chatSeq,
            hasMore: cached.length === limit, offline: true,
        });
        // 管理器断网时直接翻本地页，不等待 HTTP 超时，不触发收件和已读逻辑。
        if (options.manager && (!this.online() || navigator.onLine === false)) return offlinePage();
        if (!local) {
            const page = after ? await syncHistoryPage(chatId, options) : await getHistorySnapshot(chatId, before, limit, silent);
            return online(page);
        }
        if (cached.length) preview?.(cached);
        try {
            const page = await syncHistoryPage(chatId, options, cached);
            if (!current()) return null;
            // 人工浏览、定位、重连快照都不能证明前缀已覆盖。
            const records = page.records.filter((item) => !cached.includes(item));
            if (records.length) await this.access((storage) => storage.save(chatId, records, {}));
            return online(page);
        } catch (error) {
            if (!current()) return null;
            if (!after && (error.response?.status === 404 || error.response?.status === 405)) {
                this.disableStorage();
                const page = await getHistorySnapshot(chatId, before, limit, silent);
                return online(page);
            }
            // 只在传输失败时保留本地历史。业务拒绝、权限变化和无效响应不能伪装为同步成功。
            if (error.isAxiosError && !error.response && (options.manager || (!silent && cached.length))) return offlinePage();
            throw error;
        }
    }

    async reconcile(chats, audit = false) {
        const epoch = this.epoch;
        const heads = await this.access((storage) => storage.heads(chats.map((chat) => chat.chatId)));
        if (!heads || epoch !== this.epoch || !this.online()) return;
        for (const { chatId, lastChatSeq } of chats) {
            // 迟到提交不一定改变列表末条或未读数。登录、重连时对所有会话重新核对。
            if (audit || (lastChatSeq && lastChatSeq !== heads[chatId])) this.schedule(chatId, audit);
        }
    }

    wake(chatId, delay) {
        if (this.wakeups.has(chatId)) return;
        this.wakeups.set(chatId, setTimeout(() => {
            this.wakeups.delete(chatId);
            this.schedule(chatId, true);
        }, delay));
    }

    // WS 帧没有 chatSeq。合并一小段时间内的收发确认，以服务端序号落库，绝不以客户端时间推进。
    schedule(chatId, audit = false) {
        if (!this.storage || !this.online() || !this.hasChat(chatId)) return;
        if (audit) this.audits.add(chatId);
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

    // 一次只处理一页，长会话排到队尾继续，不阻塞其他会话和展示窗口。
    flush(chatId) {
        if (this.inFlight.has(chatId)) return this.inFlight.get(chatId);
        if (!this.pending.delete(chatId)) return;
        const epoch = this.epoch;
        const revision = this.revisions.get(chatId);
        const current = () => this.storage && this.online() && this.hasChat(chatId)
            && this.epoch === epoch && this.revisions.get(chatId) === revision;
        const task = this.advance(chatId, current, this.audits.delete(chatId)).then(() => {
            if (current()) this.failures.delete(chatId);
        }).catch(() => {
            if (!current()) return;
            this.reliability.record('syncFailed');
            const delay = Math.min(60000, (this.failures.get(chatId) || 1000) * 2);
            this.failures.set(chatId, delay);
            if (delay >= 8000 && !this.warned) {
                this.warned = true;
                this.warn('部分会话同步未完成，将自动重试，请检查网络和服务端版本');
            }
            clearTimeout(this.wakeups.get(chatId));
            this.wakeups.delete(chatId);
            this.wake(chatId, delay);
        }).finally(() => {
            if (this.inFlight.get(chatId) === task) this.inFlight.delete(chatId);
        });
        this.inFlight.set(chatId, task);
        return task;
    }

    async advance(chatId, current, audit) {
        if (!current()) return;
        const local = await this.access((storage) => storage.page(chatId, { limit: 1 }), current);
        if (!current() || !local) return;
        const { head: after, count } = local;
        const limit = 100;
        const cached = await this.access((storage) => storage.page(chatId, { after, limit }), current);
        if (!current() || !cached) return;
        if (cached.head !== after || cached.count !== count) return this.schedule(chatId, true);
        const verifyPrefix = audit && BigInt(after) > BigInt(count);
        const response = await syncHistory({ chatId, afterChatSeq: after, limit,
            knownMessageIds: cached.records.map((item) => item.messageId), verifyPrefix }, true);
        if (!current()) return;
        const { records, hasMore } = unpack(response, chatId, cached.records, null, after, limit);
        const next = records.at(-1)?.chatSeq || after;
        const processed = count + records.length;
        if (!Number.isSafeInteger(processed)) throw new Error('消息同步计数越界');
        // 正序处理条数与实际提交数比较，而非与序号比较。普通跳号不会触发重扫。
        if (!hasMore && verifyPrefix) {
            if (typeof response.prefixCount !== 'string' || !/^\d+$/.test(response.prefixCount)) {
                throw new Error('服务端未返回同步核对结果');
            }
            if (BigInt(response.prefixCount) !== BigInt(processed)) {
                const reset = await this.access((storage) => storage.reset(chatId, after, count), current);
                if (!current()) return;
                if (reset) this.repairs.add(chatId);
                this.schedule(chatId, true);
                return;
            }
        }
        if (records.length) {
            // 两个库不能共享事务：先幂等提交收件与 ACK 队列，再原子提交历史页和断点。
            if (!await this.onPage(chatId, records)) throw new Error('收件事务未提交');
            if (!current()) return;
            const saved = await this.access((storage) => storage.save(chatId, records, { after, count }), current);
            if (!current()) return;
            if (!saved) return this.schedule(chatId, true);
            this.onCommitted(chatId, records);
        }
        // 只统计校验、收件和断点提交完成的正向页（含空页），不计竞争或前缀修复引起的重新调度。
        this.reliability.record('syncOk');
        if (hasMore) return this.schedule(chatId, audit);
        // 连续正整数前缀不可能再插入更小的唯一序号；有空洞的前缀必须持续核对，不能仅回看最近一页。
        if (BigInt(next) > BigInt(processed)) {
            if (!verifyPrefix && !this.wakeups.has(chatId)) return this.schedule(chatId, true);
            this.wake(chatId, 60000);
        }
        if (this.repairs.delete(chatId)) this.onRepair(chatId);
    }
}
