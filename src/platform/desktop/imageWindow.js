// 图片预览桥：主窗口可复用一个预览窗，子窗仅能确认当前会话的渲染结果和关闭自身。
import { callNative, createWindowSessionId, listenAll, listenNative } from './ipc.js';

export async function createImageWindow() {
    // 独立更新的前端可能比安装包新。缺少命令时保留原有页内预览，不影响主应用启动。
    try {
        if (!await callNative('image_viewer_supported')) return null;
    } catch (error) {
        if (error.code !== 'UNSUPPORTED') console.warn('[图片预览] 无法探测独立窗口能力', error.code);
        return null;
    }
    return {
        createSessionId: createWindowSessionId,
        open: (sessionId) => callNative('open_image_viewer', { sessionId }),
        publish: (snapshot) => callNative('publish_image_viewer', { snapshot }),
        close: (sessionId, failed = false) => callNative('close_image_viewer', { sessionId, failed }),
        subscribe: ({ onReady, onApplied, onClosed }) => listenAll({
            'image-viewer:ready': onReady,
            'image-viewer:applied': ([sessionId, revision]) => onApplied(sessionId, revision),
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
        close: (failed = false) => callNative('close_image_viewer', { sessionId, failed }),
    };
}
