// 桌面消息管理桥：主窗口固定会话、代查历史并处理已下发消息的定位。
import { onBeforeUnmount, watch } from 'vue';
import { Notification } from 'animal-island-vue';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { normalizeHistory } from '@/im/messageCodec.js';
import { getToken } from '@/utils/storage.js';

export function useMessageManagerWindow(chatStore, userStore, onLocate) {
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
            const page = await chatStore.historySnapshot(session.chatId, beforeChatSeq, 50);
            if (!isCurrent(session)) return;
            if (!page || !chatStore.findChat(session.chatId)) throw new Error('会话已失效');
            const records = (page.records || []).filter((record) => record.chatId === session.chatId).map((record) => {
                const item = chatStore.applyKnownRecall(normalizeHistory(record));
                const recalled = item.type === 'recall';
                const hasImage = item.type === 'image' || item.type === 'textAndImage';
                return {
                    messageId: item.messageId,
                    type: item.type,
                    text: recalled ? '' : item.text,
                    imageUrl: hasImage && /^https?:\/\//i.test(item.imageUrl) ? item.imageUrl : '',
                    imageDescription: recalled ? '' : item.imageDescription,
                    fileName: recalled ? '' : item.fileName,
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
        if (!isCurrent(session)) return;
        const publication = publish(session, message).then(() => {
            if (message.kind !== 'page' || !isCurrent(session)) return;
            for (const { messageId } of message.page.records) {
                // 仅信任主窗实际发出的分页上界，不接受子窗传入任意会话或定位游标。
                if (typeof messageId === 'string' && messageId) session.deliveredPages.set(messageId, beforeChatSeq);
            }
        }).catch(() => {});
        session.publications.add(publication);
        await publication;
        session.publications.delete(publication);
    }

    async function locate({ sessionId, requestId, messageId, expiresAt }) {
        const session = active;
        if (session?.id !== sessionId) return;
        // 留出 IPC 回执时间，避免原生等待已超时后还切换主页面。
        const deadline = performance.now() + Math.min(34000, expiresAt - Date.now() - 1000);
        const canLocate = () => isCurrent(session) && performance.now() < deadline;
        let located = false;
        try {
            if (canLocate() && typeof messageId === 'string' && typeof onLocate === 'function') {
                // 子窗可能先收到分页事件，再由主窗收到原生发布成功的回执。
                if (!session.deliveredPages.has(messageId)) await Promise.all(session.publications);
                if (canLocate() && session.deliveredPages.has(messageId)) {
                    located = await onLocate(session.chatId, messageId, canLocate, session.deliveredPages.get(messageId)) === true;
                }
            }
        } catch {
            // 失败统一由子窗提示；主窗不因失败聚焦。
        }
        await invoke('complete_message_manager_locate', { sessionId, requestId, located: located && canLocate() })
            .catch(() => {});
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
            deliveredPages: new Map(),
            publications: new Set(),
        };
        active = session;
        try {
            if (!unlisteners.length) {
                unlisteners.push(await listen('message-manager:page-request', ({ payload }) => { void reply(payload); }, { target: 'main' }));
                unlisteners.push(await listen('message-manager:locate-request', ({ payload }) => { void locate(payload); }, { target: 'main' }));
                unlisteners.push(await listen('message-manager:closed', ({ payload }) => {
                    if (active?.id !== payload.sessionId) return;
                    active = null;
                    if (payload.startupTimedOut) {
                        Notification.warning({ message: '消息管理器启动超时', description: '请重新打开消息管理器。', position: 'topRight' });
                    }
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
    const unlisten = await listen('message-manager:update', ({ payload }) => {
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
        async locateMessage(messageId) {
            if (disposed || typeof messageId !== 'string' || !messageId) return false;
            try {
                const located = await invoke('request_message_manager_locate', { sessionId, messageId });
                return !disposed && located === true;
            } catch {
                return false;
            }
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
