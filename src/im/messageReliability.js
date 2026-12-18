// 每个登录会话独立聚合，只有计数和确认耗时总和出端。上报失败不重试，避免响应丢失导致重复计数。
import { reportReliability } from '@/api/chat.js';

export class MessageReliability {
    constructor(token, current) {
        this.token = token;
        this.current = current;
        this.outcomes = new Set();
    }

    // 同一消息只取首次确认或停止自动核对时的未知结果，忽略中途超时和临时断线。
    outcome(entry, retryWindowMs, confirmed) {
        if (!entry.attempts || !Number.isSafeInteger(entry.deadline) || this.outcomes.has(entry.localId)) return;
        this.outcomes.add(entry.localId);
        if (this.outcomes.size > 4096) this.outcomes.delete(this.outcomes.values().next().value);
        const firstAttempt = entry.deadline - retryWindowMs;
        this.record(confirmed ? 'confirmed' : 'unknown', confirmed ? Math.min(60000, Math.max(0, Date.now() - firstAttempt)) : 0);
    }

    record(key, millis = 0) {
        if (this.closed || !this.current()) return;
        if (!this.batch) {
            this.batch = { confirmed: 0, unknown: 0, ackMillis: 0, syncOk: 0, syncFailed: 0 };
            this.timer = setTimeout(() => this.flush(), 15000);
        }
        const batch = this.batch;
        batch[key]++;
        batch.ackMillis += millis;
        if (batch.confirmed + batch.unknown >= 200 || batch.syncOk + batch.syncFailed >= 200) this.flush();
    }

    flush() {
        clearTimeout(this.timer);
        const batch = this.batch;
        this.batch = null;
        if (batch && !this.closed && this.current()) reportReliability(batch, this.token).catch(() => {});
    }

    close() {
        this.closed = true;
        clearTimeout(this.timer);
        this.batch = null;
        this.outcomes.clear();
    }
}
