// 主窗口媒体分区：元数据走固定命令，文件正文只走 Tauri raw IPC；不向业务层返回本地路径。
import { PlatformError, platformError } from '../errors.js';
import { callNative } from './ipc.js';

export async function createMediaCache() {
    // 协议 2 开始加密写盘；协议 3 才能在离线时强制核对已有消息引用。
    let version;
    try {
        version = await callNative('media_cache_supported');
        if (![2, 3].includes(version)) return null;
    } catch {
        return null;
    }

    const maxFile = 20 * 1024 * 1024;
    let queue = Promise.resolve();

    function open(userId) {
        const owner = JSON.stringify([import.meta.env.VITE_API_BASE || window.location.origin, userId]);
        let closed = false;

        function checkOpen() {
            if (closed) throw new PlatformError('UNAVAILABLE', '媒体存储已关闭');
        }

        function run(work, cleanup = false) {
            if (closed) return Promise.reject(new PlatformError('UNAVAILABLE', '媒体存储已关闭'));
            // 读取 Blob 和调用原生命令均在同一条跨登录队列中，不能让旧写入越过后续撤回。
            const task = queue.then(async () => {
                if (!cleanup) checkOpen();
                const result = await work();
                if (!cleanup) checkOpen();
                return result;
            }).catch((error) => { throw platformError(error, 'IO_ERROR'); });
            queue = task.catch(() => {});
            return task;
        }

        function control(operation) {
            return run(() => callNative('media_cache', { owner, operation }, 'IO_ERROR'), true);
        }

        function get({ chatId, messageId, path, type }, referencedOnly = false) {
            if (referencedOnly && version !== 3) return Promise.resolve(null);
            const resource = { chatId, messageId, path, type, referencedOnly };
            return run(async () => {
                const frame = await callNative('media_cache_get', { owner, resource }, 'IO_ERROR');
                if (!(frame instanceof ArrayBuffer || ArrayBuffer.isView(frame)) || !frame.byteLength) {
                    throw new PlatformError('IO_ERROR', '媒体 IPC 未返回二进制数据');
                }
                const bytes = frame instanceof ArrayBuffer ? new Uint8Array(frame)
                    : new Uint8Array(frame.buffer, frame.byteOffset, frame.byteLength);
                if (bytes.length === 1 && bytes[0] === 0) return null;
                // 首字节是 MIME 字节数，其余为 MIME 和完整文件；文件长度和摘要在原生侧核对。
                const offset = 1 + bytes[0];
                if (offset >= bytes.length || bytes.length - offset > maxFile) {
                    throw new PlatformError('IO_ERROR', '媒体缓存大小无效');
                }
                const mime = new TextDecoder().decode(bytes.subarray(1, offset));
                return new Blob([bytes.subarray(offset)], { type: mime });
            });
        }

        function put({ chatId, messageId, path, type }, blob) {
            const resource = { chatId, messageId, path, type };
            return run(async () => {
                if (!(blob instanceof Blob) || !blob.size || blob.size > maxFile) {
                    throw new PlatformError('IO_ERROR', '媒体文件大小无效');
                }
                const header = new TextEncoder().encode(JSON.stringify({
                    owner, resource, contentType: blob.type, size: blob.size,
                }));
                if (header.length > 16 * 1024) throw new PlatformError('IO_ERROR', '媒体元数据过长');
                const prefix = new ArrayBuffer(4);
                new DataView(prefix).setUint32(0, header.length, true);
                const frame = await new Blob([prefix, header, blob]).arrayBuffer();
                checkOpen();
                await callNative('media_cache_put', frame, 'IO_ERROR');
            });
        }

        // 维护失败不阻塞本次登录，也不影响后续读写与清理。
        control({ op: 'maintain' }).catch(() => {});
        return {
            get,
            put,
            removeMessage: (chatId, messageId) => control({ op: 'removeMessage', chatId, messageId }),
            removeChat: (chatId) => control({ op: 'removeChat', chatId }),
            reconcile: (chatIds) => control({ op: 'reconcile', chatIds: [...chatIds] }),
            clear: (type = '') => control({ op: 'clear', kind: type }),
            getStats: () => run(() => callNative('media_cache', { owner, operation: { op: 'getStats' } }, 'IO_ERROR')),
            close() {
                // 已入队的失效操作仍按原账号执行，正在组帧或尚未开始的写请求则取消。
                closed = true;
            },
        };
    }

    return { open, supportsReferences: version === 3 };
}
