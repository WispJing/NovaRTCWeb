// 主窗负责创建和定向发布；子窗只持有本次窗口会话，不能指定聊天会话或定位游标。
import { PlatformError } from '../errors.js';
import { callNative, createWindowSessionId, listenAll, listenNative } from './ipc.js';

export function createMessageWindow() {
    return {
        createSessionId: createWindowSessionId,
        open: (sessionId) => callNative('open_message_manager', { sessionId }),
        close: (sessionId) => callNative('close_message_manager', { sessionId }),
        publish: (sessionId, message) => callNative('publish_message_manager', { sessionId, message }),
        completeLocate: (sessionId, requestId, located) => callNative('complete_message_manager_locate', {
            sessionId, requestId, located,
        }),
        subscribe: ({ onPage, onLocate, onThumbnail, onDownload, onClosed }) => listenAll({
            'message-manager:page-request': onPage,
            'message-manager:locate-request': onLocate,
            'message-manager:thumbnail-request': onThumbnail,
            'message-manager:download-request': onDownload,
            'message-manager:closed': onClosed,
        }, { target: 'main' }),
    };
}

export function createMessageWindowClient(sessionId) {
    const pending = new Map();
    const thumbnails = new Map();
    let sequence = 0;
    let connected = false;

    function settle(requestId, page, error) {
        const request = pending.get(requestId);
        if (!request) return;
        pending.delete(requestId);
        clearTimeout(request.timer);
        if (error) request.reject(error);
        else request.resolve(page);
    }

    async function subscribe({ onRecalls, onMessages, onConnection }) {
        const unsubscribe = await listenNative('message-manager:update', (payload) => {
            if (!connected) return;
            if (payload.kind === 'recalls') onRecalls(payload.messageIds);
            else if (payload.kind === 'messages' && Array.isArray(payload.records)) onMessages(payload.records);
            else if (payload.kind === 'connection') onConnection(payload.connected);
            else if (payload.kind === 'page') {
                onConnection(payload.page.connected);
                settle(payload.requestId, payload.page);
            } else if (payload.kind === 'download') settle(payload.requestId, payload.result);
            else if (payload.kind === 'thumbnail') thumbnails.get(payload.requestId)?.receive(payload.data);
            else if (payload.kind === 'thumbnail-invalidated') thumbnails.get(payload.requestId)?.invalidate();
            else settle(payload.requestId, null, new PlatformError('UNAVAILABLE', '历史消息加载失败'));
        }, { target: 'message-manager' });
        connected = true;
        return () => {
            connected = false;
            thumbnails.forEach((entry) => entry.cancel());
            for (const id of pending.keys()) settle(id, null, new PlatformError('UNAVAILABLE', '窗口已关闭'));
            return unsubscribe();
        };
    }

    function request(command, args, timeout, timeoutMessage) {
        if (!connected) return Promise.reject(new PlatformError('UNAVAILABLE', '窗口未连接'));
        const requestId = ++sequence;
        return new Promise((resolve, reject) => {
            const fail = (error) => settle(requestId, null, error);
            const timer = setTimeout(() => fail(new PlatformError('UNAVAILABLE', timeoutMessage)), timeout);
            // 先登记再请求：子窗可能先收到分页事件，再收到原生命令回执。
            pending.set(requestId, { resolve, reject, timer });
            callNative(command, { sessionId, requestId, ...args }).catch(fail);
        });
    }

    function loadPage(beforeChatSeq) {
        return request('request_message_manager_page', {
            beforeChatSeq: beforeChatSeq == null ? null : String(beforeChatSeq),
        }, 35000, '历史消息加载超时');
    }

    function download({ messageId }) {
        return request('request_message_manager_download', { messageId }, 125000, '附件另存超时');
    }

    // 独立窗不接收原地址。结果交付后保留轻量订阅，主窗授权变化时立即通知组件释放。
    function loadImage({ messageId }, { signal, onInvalidate }) {
        if (!connected || signal.aborted) return null;
        const requestId = createWindowSessionId();
        const request = (id) => callNative('request_message_manager_thumbnail', { sessionId, requestId, messageId: id });
        return new Promise((resolve) => {
            function cancel() {
                if (!thumbnails.delete(requestId)) return;
                signal.removeEventListener('abort', cancel);
                resolve(null);
                // 先等待订阅命令送达，避免快速滚动时取消先于订阅。
                sent.then(() => request(null)).catch(() => {});
            }
            function receive(data) {
                if (typeof data !== 'string' || data.length > 65536 || !/^data:image\/(webp|png);base64,/.test(data)) {
                    return resolve(null);
                }
                try {
                    const bytes = Uint8Array.from(atob(data.split(',')[1]), (char) => char.charCodeAt(0));
                    resolve(new Blob([bytes], { type: data.slice(5, data.indexOf(';')) }));
                } catch {
                    resolve(null);
                }
            }
            thumbnails.set(requestId, { receive, cancel, invalidate: onInvalidate });
            signal.addEventListener('abort', cancel, { once: true });
            const sent = request(messageId);
            sent.catch(cancel);
        });
    }

    async function locateMessage(messageId) {
        if (!connected || typeof messageId !== 'string' || !messageId) return false;
        const located = await callNative('request_message_manager_locate', { sessionId, messageId });
        return connected && located === true;
    }

    return {
        show: () => callNative('show_message_manager', { sessionId }),
        close: () => callNative('close_message_manager', { sessionId }),
        subscribe, loadPage, loadImage, download, locateMessage,
    };
}
