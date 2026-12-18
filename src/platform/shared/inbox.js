// 双端收件箱只暂存单聊正文和附件元数据；不复制引用摘要，避免被引用消息撤回后残留原文。
import { PlatformError, platformError } from '../errors.js';

// 局域网 HTTP 页面可能没有 randomUUID，仍须使用安全随机源生成 UUID v4。
function newDeviceId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function requireId(value) {
    if (typeof value !== 'string' || !value.trim()) throw new PlatformError('INVALID_ARGUMENT', '收件标识不能为空');
    return value;
}

function snapshot(chatId, record, userId) {
    if (record?.chatId !== chatId || record.isGroup || record.sender?.userId === userId
        || record.recalled || record.type === 'recall') {
        throw new PlatformError('INVALID_ARGUMENT', '收件消息与会话不匹配');
    }
    const data = { chatId, messageId: requireId(record.messageId) };
    if (record.sender?.userId) data.senderId = requireId(record.sender.userId);
    for (const key of ['chatSeq', 'clientMessageId', 'type', 'timestamp', 'replyMessageId', 'forwardMessageId',
        'text', 'imageUrl', 'imageDescription', 'fileUrl', 'fileName', 'fileSize', 'contentType', 'duration']) {
        const value = record[key];
        if (typeof value === 'string' || Number.isFinite(value)) data[key] = value;
    }
    return data;
}

export function createInbox(openPartition) {
    // 同一窗口跨登录串行，关闭后已提交的操作仍归原账号，新请求则拒绝。
    let queue = Promise.resolve();
    function open(userId) {
        const owner = JSON.stringify([import.meta.env.VITE_API_BASE || window.location.origin, requireId(userId)]);
        const partition = openPartition(owner);
        let closed = false;
        function run(operation) {
            if (closed) throw new PlatformError('UNAVAILABLE', '收件箱已关闭');
            const task = queue.then(() => partition.run(operation)).catch((error) => {
                throw platformError(error, 'IO_ERROR');
            });
            queue = task.catch(() => {});
            return task;
        }
        return {
            async save(chatId, records) {
                requireId(chatId);
                return run({ op: 'save', chatId, records: records.map((item) => snapshot(chatId, item, userId)) });
            },
            async pending(limit = 100) {
                if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
                    throw new PlatformError('INVALID_ARGUMENT', '收件批次大小无效');
                }
                // 候选值仅用于首次建档；只信任与待确认列表同事务读出的持久化身份。
                const batch = await run({ op: 'pending', limit, candidate: newDeviceId() });
                if (!Array.isArray(batch?.pending) || typeof batch.deviceId !== 'string'
                    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(batch.deviceId)) {
                    throw new PlatformError('IO_ERROR', '收件设备标识无效');
                }
                return batch;
            },
            async confirm(chatId, messageIds, deviceId) {
                return run({
                    op: 'confirm', chatId: requireId(chatId), messageIds: [...messageIds].map(requireId),
                    deviceId: requireId(deviceId),
                });
            },
            async recall(chatId, messageId) {
                return run({ op: 'recall', chatId: requireId(chatId), messageId: requireId(messageId) });
            },
            close() {
                if (closed) return;
                closed = true;
                if (partition.close) queue = queue.then(() => partition.close());
            },
        };
    }
    return { open };
}
