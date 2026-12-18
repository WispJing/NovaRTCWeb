// 每个登录会话一个执行器。平台存储保留原帧与重试预算，内存只管理本轮核对和定时器。
import { getMessageStatuses } from '@/api/chat.js';
import { uuid } from '@/utils/id.js';
import { decodeMsgBody, normalizeIncoming } from './messageCodec.js';

export class MessageOutbox {
    constructor(storage, socket, store, isCurrent, reliability, warn) {
        this.reliability = reliability;
        this.storage = storage;
        this.socket = socket;
        this.store = store;
        this.isCurrent = isCurrent;
        this.warn = warn;
        this.owner = uuid();
        this.entries = new Map();
        this.generation = 0;
        this.closed = false;
    }

    open() {
        if (!this.connection) {
            this.connection = this.storage.open(this.socket.userId).catch((error) => {
                this.connection = null;
                throw error;
            });
        }
        return this.connection;
    }

    pause() {
        this.generation++;
        for (const entry of this.entries.values()) {
            clearTimeout(entry.timer);
            this.setStatus(entry, 'unknown');
        }
        this.entries.clear();
    }

    close() {
        this.closed = true;
        this.pause();
        this.connection?.then((db) => db.close()).catch(() => {});
    }

    active(entry) {
        return !this.closed && this.isCurrent() && this.socket.ready && this.entries.get(entry.localId) === entry
            && !!this.store.findChat(entry.chatId);
    }

    setStatus(entry, status) {
        const list = this.store.messagesByChat[entry.chatId] || [];
        const message = list.find((item) => !item.messageId && item.localId === entry.localId);
        if (message) {
            message.status = status;
            message.retrySafe = entry.safe;
        }
    }

    // WebSocket 回显、历史快照与查询结果均可完成确认；先停止计时，再提交无正文的正式 ID。
    confirm(localId, messageId, recalled = false) {
        const entry = this.entries.get(localId);
        if (entry) {
            clearTimeout(entry.timer);
            this.reliability.outcome(entry, this.store.sendPolicy.retryWindowMs, true);
        }
        this.entries.delete(localId);
        this.open().then(async (db) => {
            if (await db.confirm(localId, messageId, recalled ? 'RECALLED' : 'SENT')) await db.remove(localId);
        }).catch(() => {
            if (this.isCurrent()) this.warn();
        });
    }

    async enqueue(message, frame) {
        const db = await this.open();
        if (this.closed || !this.isCurrent()) return;
        const entry = {
            localId: message.localId, chatId: message.chatId, userId: this.socket.userId, frame,
            createdAt: message.timestamp, attempts: 0, deadline: null, nextRetryAt: null,
            status: 'PENDING', safe: false, lastError: null,
        };
        await db.add(entry);
        if (this.closed || !this.isCurrent()) return;
        // 落盘期间可能已经触发断线事件，不能留下阻止下一轮恢复的内存占位。
        if (!this.socket.ready || !this.store.findChat(entry.chatId)) {
            this.setStatus(entry, 'unknown');
            return;
        }
        if (this.entries.has(entry.localId)) return;
        this.entries.set(entry.localId, entry);
        await this.attempt(entry);
    }

    // 认证和会话列表加载均完成后恢复。已尝试发送的记录必须先核对，不能直接重放。
    async recover() {
        const generation = this.generation;
        const current = () => !this.closed && generation === this.generation && this.isCurrent() && this.socket.ready;
        try {
            const db = await this.open();
            const records = await db.list();
            if (!current()) return;
            const batches = new Map();
            for (const entry of records.sort((a, b) => a.createdAt - b.createdAt)) {
                if (entry.messageId) {
                    db.remove(entry.localId).catch(() => { if (current()) this.warn(); });
                    continue;
                }
                const chat = this.store.findChat(entry.chatId);
                if (this.entries.has(entry.localId) || !chat) continue;
                try {
                    const msg = normalizeIncoming(decodeMsgBody(entry.frame), this.socket.userId);
                    if (entry.userId !== this.socket.userId || msg.sender?.userId !== entry.userId
                        || msg.chatId !== entry.chatId || msg.clientMessageId !== entry.localId || msg.messageId
                        || msg.isGroup !== (chat.chatType === 'group')
                        || (msg.isGroup ? msg.groupId !== chat.groupId : msg.targetUserId !== chat.targetUserId)
                        || !['text', 'image', 'textAndImage', 'file', 'video', 'audio'].includes(msg.type)) continue;
                    this.entries.set(entry.localId, entry);
                    if (!entry.attempts) {
                        this.store.restorePending(msg, entry);
                        if (!this.active(entry)) continue;
                        await this.attempt(entry);
                        if (!current()) return;
                    } else {
                        // 查询之前不把本地原文放到界面，避免已撤回消息在刷新后短暂重现。
                        entry.preview = msg;
                        if (!batches.has(entry.chatId)) batches.set(entry.chatId, []);
                        batches.get(entry.chatId).push(entry);
                    }
                } catch {
                    // 单条损坏记录不阻塞其他会话，也不把无法识别的帧发到网络。
                    if (current()) this.warn();
                }
            }
            for (const entries of batches.values()) {
                for (let i = 0; i < entries.length; i += 100) {
                    if (!current()) return;
                    await this.check(entries.slice(i, i + 100));
                }
            }
        } catch {
            if (current()) this.warn();
        }
    }

    schedule(entry, at) {
        clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
            if (this.active(entry)) this.check([entry]).catch(() => {
                if (this.active(entry)) this.stopUnknown(entry);
            });
        }, Math.max(0, at - Date.now()));
    }

    stopUnknown(entry) {
        this.setStatus(entry, 'unknown');
        this.reliability.outcome(entry, this.store.sendPolicy.retryWindowMs, false);
    }

    async check(entries) {
        const batch = entries.filter((entry) => this.active(entry));
        if (!batch.length) return;
        let results;
        try {
            const rows = await getMessageStatuses(batch[0].chatId, batch.map((entry) => entry.localId));
            results = new Map(rows.map((row) => [row.clientMessageId, row]));
        } catch {
            // 查询超时、权限失败、旧版服务端均不是 NOT_FOUND。
            results = new Map();
        }
        for (const entry of batch) {
            if (!this.active(entry)) continue;
            const row = results.get(entry.localId);
            if (entry.preview) {
                this.store.restorePending(entry.preview, entry, row?.status === 'RECALLED');
                delete entry.preview;
                if (!this.active(entry)) continue;
            }
            if (typeof row?.messageId === 'string' && row.messageId && (row.status === 'SENT' || row.status === 'RECALLED')) {
                this.store.resolvePending(entry.chatId, row);
                this.confirm(entry.localId, row.messageId, row.status === 'RECALLED');
            } else if (row?.status === 'NOT_FOUND' && !row.messageId) {
                await this.attempt(entry);
            } else {
                const next = Date.now() + this.store.sendPolicy.ackTimeoutMs;
                if (next < entry.deadline) {
                    this.setStatus(entry, 'unknown');
                    this.schedule(entry, next);
                } else this.stopUnknown(entry);
            }
        }
    }

    // 先原子抢占，再持久化本次预算，最后写 Socket。崩溃时宁可多计一次，也不能重置预算。
    async attempt(entry) {
        const { localId } = entry;
        const { ackTimeoutMs, maxAttempts, retryWindowMs } = this.store.sendPolicy;
        try {
            const db = await this.open();
            if (!this.active(entry)) return;
            const record = await db.claim(localId, this.owner, ackTimeoutMs);
            if (!this.active(entry)) return;
            if (!record) {
                // 另一窗口已抢占或刚完成确认；下一次只核对，不猜测发送结果。
                if (!entry.waitedForOwner || Date.now() < entry.deadline) {
                    this.setStatus(entry, 'unknown');
                    entry.waitedForOwner = true;
                    this.schedule(entry, Date.now() + ackTimeoutMs);
                } else this.stopUnknown(entry);
                return;
            }
            const now = Date.now();
            const safe = this.socket.safeMessageRetry;
            if (record.attempts !== entry.attempts || record.nextRetryAt > now) {
                // 核对期间别的标签页已经发送过，旧 NOT_FOUND 不能授权新一次发送。
                Object.assign(entry, record);
                await db.release(localId, this.owner);
                if (this.active(entry)) this.schedule(entry, Math.max(now, record.nextRetryAt));
                return;
            }
            if (record.attempts && (!record.safe || !safe || now >= record.deadline || record.attempts >= maxAttempts)) {
                this.stopUnknown(entry);
                await db.update(localId, this.owner, { status: 'UNKNOWN', lastError: 'RETRY_STOPPED' });
                await db.release(localId, this.owner);
                return;
            }
            const deadline = record.deadline ?? now + retryWindowMs;
            const patch = { attempts: record.attempts + 1, safe, deadline, status: 'SENDING',
                nextRetryAt: Math.min(deadline, now + ackTimeoutMs), lastError: null };
            const saved = await db.update(localId, this.owner, patch);
            if (!this.active(entry)) return;
            if (!saved || Date.now() >= record.leaseUntil || Date.now() >= deadline) {
                this.setStatus(entry, 'unknown');
                this.schedule(entry, Date.now() + ackTimeoutMs);
                return;
            }
            Object.assign(entry, patch);
            this.setStatus(entry, 'sending');
            this.schedule(entry, patch.nextRetryAt);
            try {
                if (!this.socket.send(record.frame)) this.setStatus(entry, 'unknown');
            } catch {
                this.setStatus(entry, 'unknown');
            }
        } catch {
            if (!this.active(entry)) return;
            this.stopUnknown(entry);
            this.warn();
        }
    }
}
