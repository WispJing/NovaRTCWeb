// 主窗负责创建和定向发布；子窗只持有本次窗口会话，不能指定聊天会话或定位游标。
import { PlatformError } from '../errors.js';
import { callNative, listenAll, listenNative } from './ipc.js';

export function createMessageWindow() {
    return {
        // 与原生窗口会话协议一致：16 字节随机数，编码为 32 位小写十六进制。
        createSessionId() {
            const bytes = crypto.getRandomValues(new Uint8Array(16));
            return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
        },
        open: (sessionId) => callNative('open_message_manager', { sessionId }),
        close: (sessionId) => callNative('close_message_manager', { sessionId }),
        publish: (sessionId, message) => callNative('publish_message_manager', { sessionId, message }),
        completeLocate: (sessionId, requestId, located) => callNative('complete_message_manager_locate', {
            sessionId, requestId, located,
        }),
        subscribe: ({ onPage, onLocate, onClosed }) => listenAll({
            'message-manager:page-request': onPage,
            'message-manager:locate-request': onLocate,
            'message-manager:closed': onClosed,
        }, { target: 'main' }),
    };
}

export function createMessageWindowClient(sessionId) {
    const pending = new Map();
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

    async function subscribe({ onRecalls, onMessages }) {
        const unsubscribe = await listenNative('message-manager:update', (payload) => {
            if (!connected) return;
            if (payload.kind === 'recalls') onRecalls(payload.messageIds);
            else if (payload.kind === 'messages' && Array.isArray(payload.records)) onMessages(payload.records);
            else if (payload.kind === 'page') settle(payload.requestId, payload.page);
            else settle(payload.requestId, null, new PlatformError('UNAVAILABLE', '历史消息加载失败'));
        }, { target: 'message-manager' });
        connected = true;
        return () => {
            connected = false;
            for (const id of pending.keys()) settle(id, null, new PlatformError('UNAVAILABLE', '窗口已关闭'));
            return unsubscribe();
        };
    }

    function loadPage(beforeChatSeq) {
        if (!connected) return Promise.reject(new PlatformError('UNAVAILABLE', '窗口未连接'));
        const requestId = ++sequence;
        return new Promise((resolve, reject) => {
            const fail = (error) => settle(requestId, null, error);
            const timer = setTimeout(() => fail(new PlatformError('UNAVAILABLE', '历史消息加载超时')), 35000);
            // 先登记再请求：子窗可能先收到分页事件，再收到原生命令回执。
            pending.set(requestId, { resolve, reject, timer });
            callNative('request_message_manager_page', {
                sessionId, requestId, beforeChatSeq: beforeChatSeq == null ? null : String(beforeChatSeq),
            }).catch(fail);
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
        subscribe, loadPage, locateMessage,
    };
}
