// 主窗 SQLite 存储。沿用历史分区键，队列跨登录串行，避免旧写入赶在新读取之后。
import { PlatformError } from '../errors.js';
import { callNative } from './ipc.js';

export function createMessageCache() {
    let queue = Promise.resolve();

    function open(userId) {
        const owner = JSON.stringify([import.meta.env.VITE_API_BASE || window.location.origin, userId]);
        let closed = false;

        function run(chat, operation) {
            if (closed) return Promise.reject(new PlatformError('UNAVAILABLE', '消息存储已关闭'));
            const task = queue.then(() => callNative('message_cache', { owner, chat, operation }, 'IO_ERROR'));
            // 错误由调用方处理；不能阻塞下一次登录的存储请求。
            queue = task.catch(() => {});
            return task;
        }

        return {
            async page(chat, { before, after, limit }) {
                const page = await run(chat, {
                    op: 'page', before: before ? String(before) : null, after: after == null ? null : String(after), limit,
                });
                if (!Array.isArray(page?.records) || typeof page.head !== 'string'
                    || !Number.isSafeInteger(page.count) || page.count < 0) {
                    throw new PlatformError('IO_ERROR', '本地消息页无效');
                }
                return page;
            },
            save: (chat, records, { after = null, count = 0 } = {}) => run(chat, { op: 'save', records, after, count }),
            reset: (chat, after, count) => run(chat, { op: 'reset', after, count }),
            heads: (chats) => run('', { op: 'heads', chats }),
            markRead: (chat, ids) => run(chat, { op: 'read', ids: [...ids] }),
            markDelivered: (chat, ids) => run(chat, { op: 'delivered', ids: [...ids] }),
            recall: (chat, id) => run(chat, { op: 'recall', id }),
            remove: (chat) => run(chat, { op: 'remove' }),
            close() {
                // 不再接收新请求，已入队的撤回和清除仍按原账号提交，避免下次离线看到旧正文。
                closed = true;
            },
        };
    }

    return { open };
}
