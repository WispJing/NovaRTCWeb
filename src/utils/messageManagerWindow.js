// 桌面消息管理桥：主窗口固定会话并代查历史，子窗口只接收展示所需的字段。
import { onBeforeUnmount, watch } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getHistorySnapshot } from '@/api/chat.js';
import { normalizeHistory } from '@/im/messageCodec.js';
import { getToken } from '@/utils/storage.js';

const PAGE_REQUEST = 'message-manager:page-request';
const WINDOW_CLOSED = 'message-manager:closed';
const UPDATE = 'message-manager:update';

export function useMessageManagerWindow(chatStore, userStore) {
    let active = null;
    let opening = false;
    const unlisteners = [];
    let disposed = false;

    function isCurrent(session) {
        return !!session && active === session && userStore.token === session.token && getToken() === session.token;
    }

    function publish(session, message) {
        return invoke('publish_message_manager', { sessionId: session.id, message });
    }

    function stopListening() {
        unlisteners.splice(0).forEach((unlisten) => { unlisten().catch(() => {}); });
    }

    function close() {
        const session = active;
        active = null;
        if (session) invoke('close_message_manager', { sessionId: session.id }).catch(() => {});
    }

    async function reply({ sessionId, requestId, beforeChatSeq }) {
        const session = active;
        if (!isCurrent(session) || session.id !== sessionId || session.loading) return;
        session.loading = true;
        let message;
        try {
            const page = await getHistorySnapshot(session.chatId, beforeChatSeq, 50);
            if (!isCurrent(session)) return;
            const records = (page.records || []).filter((record) => record.chatId === session.chatId).map((record) => {
                const item = chatStore.applyKnownRecall(normalizeHistory(record));
                return {
                    messageId: item.messageId,
                    type: item.type,
                    text: item.text,
                    imageDescription: item.imageDescription,
                    fileName: item.fileName,
                    sender: item.sender,
                    timestamp: record.serverTime ? item.timestamp : null,
                };
            });
            message = {
                kind: 'page', requestId,
                page: {
                    records,
                    chatTitle: session.chatTitle,
                    nextBeforeChatSeq: page.nextBeforeChatSeq,
                    hasMore: !!page.hasMore,
                },
            };
        } catch {
            message = { kind: 'error', requestId };
        } finally {
            session.loading = false;
        }
        if (isCurrent(session)) await publish(session, message).catch(() => {});
    }

    async function open(chatId) {
        if (disposed || opening || !chatId || !userStore.token) return;
        if (active) {
            await invoke('open_message_manager', { sessionId: active.id });
            return;
        }
        opening = true;
        const session = {
            id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
            chatId,
            chatTitle: chatStore.findChat(chatId)?.title || '',
            token: userStore.token,
            loading: false,
        };
        active = session;
        try {
            if (!unlisteners.length) {
                unlisteners.push(await listen(PAGE_REQUEST, ({ payload }) => { void reply(payload); }, { target: 'main' }));
                unlisteners.push(await listen(WINDOW_CLOSED, ({ payload }) => {
                    if (active?.id === payload.sessionId) active = null;
                }, { target: 'main' }));
            }
            if (!isCurrent(session)) return;
            await invoke('open_message_manager', { sessionId: session.id });
            // 关闭可能早于原生窗口创建完成，补做一次仅针对该会话的关闭。
            if (!isCurrent(session)) await invoke('close_message_manager', { sessionId: session.id }).catch(() => {});
        } catch (error) {
            if (active === session) close();
            stopListening();
            throw error;
        } finally {
            opening = false;
            if (disposed) stopListening();
        }
    }

    watch(() => userStore.token, close, { flush: 'sync' });
    watch(() => chatStore.conversations, (conversations, previous) => {
        const chatId = active?.chatId;
        if (chatId && previous?.some((chat) => chat.chatId === chatId)
            && !conversations.some((chat) => chat.chatId === chatId)) close();
    });
    watch(() => chatStore.recalledMessageIdsByChat, () => {
        const session = active;
        if (isCurrent(session)) {
            const ids = chatStore.recalledMessageIdsByChat[session.chatId] || [];
            publish(session, { kind: 'recalls', messageIds: [...ids] }).catch(() => {});
        }
    }, { deep: true });
    onBeforeUnmount(() => {
        disposed = true;
        close();
        stopListening();
    });
    return { open };
}

// 子窗口先订阅结果，再发分页请求；不读取或写入登录凭据。
export async function connectMessageManagerWindow(sessionId, onRecalls) {
    const pending = new Map();
    let sequence = 0;
    let disposed = false;
    const unlisten = await listen(UPDATE, ({ payload }) => {
        if (payload.kind === 'recalls') {
            onRecalls(payload.messageIds);
            return;
        }
        const request = pending.get(payload.requestId);
        if (!request) return;
        pending.delete(payload.requestId);
        clearTimeout(request.timer);
        if (payload.kind === 'page') request.resolve(payload.page);
        else request.reject(new Error('历史消息加载失败'));
    }, { target: 'message-manager' });
    return {
        loadPage(beforeChatSeq) {
            if (disposed) return Promise.reject(new Error('窗口已关闭'));
            const requestId = ++sequence;
            return new Promise((resolve, reject) => {
                function fail(error) {
                    const request = pending.get(requestId);
                    if (!request) return;
                    clearTimeout(request.timer);
                    pending.delete(requestId);
                    reject(error);
                }
                const timer = setTimeout(() => fail(new Error('历史消息加载超时')), 35000);
                pending.set(requestId, { resolve, reject, timer });
                invoke('request_message_manager_page', {
                    sessionId, requestId, beforeChatSeq: beforeChatSeq == null ? null : String(beforeChatSeq),
                }).catch(fail);
            });
        },
        dispose() {
            disposed = true;
            unlisten().catch(() => {});
            for (const { reject, timer } of pending.values()) {
                clearTimeout(timer);
                reject(new Error('窗口已关闭'));
            }
            pending.clear();
        },
    };
}
