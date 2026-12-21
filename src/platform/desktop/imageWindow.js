// 图片预览桥：子窗只提交已确认快照的 key；图片通过 raw IPC 单次传递，不跨窗共享 URL。
import { callNative, createWindowSessionId, listenAll, listenNative } from './ipc.js';

export async function createImageWindow() {
    // 独立更新的前端可能比安装包新。缺少命令时保留原有页内预览，不影响主应用启动。
    try {
        if (await callNative('image_viewer_supported') !== 2) return null;
    } catch (error) {
        if (error.code !== 'UNSUPPORTED') console.warn('[图片预览] 无法探测独立窗口能力', error.code);
        return null;
    }
    return {
        createSessionId: createWindowSessionId,
        open: (sessionId) => callNative('open_image_viewer', { sessionId }),
        publish: (snapshot) => callNative('publish_image_viewer', { snapshot }),
        respond(serial, buffer) {
            // 大端 u64 序号由原生层分配。空载荷让失败的请求立即结束，不用等待超时。
            const frame = new ArrayBuffer(8 + (buffer?.byteLength || 0));
            new DataView(frame).setBigUint64(0, BigInt(serial));
            if (buffer) new Uint8Array(frame, 8).set(new Uint8Array(buffer));
            return callNative('respond_image_viewer_media', frame);
        },
        close: (sessionId, failed = false) => callNative('close_image_viewer', { sessionId, failed }),
        subscribe: ({ onReady, onApplied, onClosed, onMedia, onCancel }) => listenAll({
            'image-viewer:ready': onReady,
            'image-viewer:applied': ([sessionId, revision]) => onApplied(sessionId, revision),
            'image-viewer:media': ([sessionId, revision, key, serial]) => onMedia(sessionId, revision, key, serial),
            'image-viewer:cancel': ([sessionId, serial]) => onCancel(sessionId, serial),
            'image-viewer:closed': onClosed,
        }, { target: 'main' }),
    };
}

export function createImageWindowClient(sessionId) {
    return {
        subscribe: (onUpdate) => listenNative('image-viewer:update', (snapshot) => {
            if (snapshot.sessionId === sessionId) onUpdate(snapshot);
        }, { target: 'image-viewer' }),
        ready: () => callNative('image_viewer_ready', { sessionId }),
        applied: (revision) => callNative('image_viewer_applied', { sessionId, revision }),
        async getBlob(revision, key, signal) {
            signal.throwIfAborted();
            const requestId = createWindowSessionId();
            const cancel = () => callNative('cancel_image_viewer_media', { sessionId, revision, requestId }).catch(() => {});
            signal.addEventListener('abort', cancel, { once: true });
            try {
                const bytes = await callNative('request_image_viewer_media', { sessionId, revision, key, requestId });
                signal.throwIfAborted();
                return new Blob([Array.isArray(bytes) ? Uint8Array.from(bytes) : bytes]);
            } finally {
                signal.removeEventListener('abort', cancel);
            }
        },
        close: (failed = false) => callNative('close_image_viewer', { sessionId, failed }),
    };
}
