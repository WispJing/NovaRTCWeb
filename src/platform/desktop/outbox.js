// 主窗口 SQLite 待发队列。只通过专用命令传输消息字段，不把 WS 连接或登录凭据交给存储层。
import { PlatformError } from '../errors.js';
import { callNative } from './ipc.js';

function decodeRecord(record) {
    if (!record || record.messageId) return record;
    return { ...record, frame: Uint8Array.from(record.frame) };
}

export function createOutbox() {
    let queue = Promise.resolve();
    async function open(userId) {
        const owner = JSON.stringify([import.meta.env.VITE_API_BASE || window.location.origin, userId]);
        let closed = false;
        function run(operation) {
            if (closed) return Promise.reject(new PlatformError('UNAVAILABLE', '待发队列已关闭'));
            const task = queue.then(() => callNative('message_outbox', { owner, operation }, 'IO_ERROR'));
            queue = task.catch(() => {});
            return task;
        }
        return {
            add: (record) => run({ op: 'add', record: { ...record, frame: Array.from(record.frame) } }),
            list: async () => (await run({ op: 'list' })).map(decodeRecord),
            claim: async (localId, leaseOwner, leaseMs) => decodeRecord(await run({ op: 'claim', localId, leaseOwner, leaseMs })),
            update: (localId, leaseOwner, patch) => run({ op: 'update', localId, leaseOwner, patch }),
            release: (localId, leaseOwner) => run({ op: 'release', localId, leaseOwner }),
            confirm: (localId, messageId, status) => run({ op: 'confirm', localId, messageId, status }),
            remove: (localId) => run({ op: 'remove', localId }),
            close() { closed = true; },
        };
    }
    return { open };
}
