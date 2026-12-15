// 消息管理只在主窗口查询历史。页内面板直接消费快照，独立窗口仅接收展示所需的字段。
import { onBeforeUnmount, watch } from 'vue';
import { Notification } from 'animal-island-vue';
import { normalizeHistory } from '@/im/messageCodec.js';
import { getPlatform } from '@/platform/index.js';
import { getToken } from '@/utils/storage.js';

export async function loadManagerPage(chatStore, chatId, before, isCurrent) {
    const page = await chatStore.historySnapshot(chatId, before, 50);
    // 合并撤回会更新 Store，必须先丢弃已关闭、切换账号或切换会话前的请求。
    if (!isCurrent()) return null;
    if (!page || !chatStore.findChat(chatId)) throw new Error('会话已失效');
    const { standaloneMessageWindow } = getPlatform().capabilities;
    const records = (page.records || []).filter((record) => record.chatId === chatId).map((record) => {
        const item = chatStore.applyKnownRecall(normalizeHistory(record));
        const timestamp = record.serverTime ? item.timestamp : null;
        // 页内定位可按上界重取原页。跨窗只发送展示字段，定位上界由主窗单独保存。
        if (!standaloneMessageWindow) return { ...item, pageBefore: before, timestamp };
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
            timestamp,
        };
    });
    return { records, nextBeforeChatSeq: page.nextBeforeChatSeq, hasMore: !!page.hasMore };
}

export function useMessageManagerWindow(chatStore, userStore, onLocate) {
    const { messageWindow } = getPlatform();
    let active = null;
    let opening = false;
    let disposed = false;

    function isCurrent(session) {
        return !!session && active === session && userStore.token === session.token && getToken() === session.token;
    }

    function detach() {
        const session = active;
        active = null;
        session?.unsubscribe?.();
        return session;
    }

    function close() {
        const session = detach();
        if (session) messageWindow.close(session.id).catch(() => {});
    }

    function onClosed({ sessionId, startupTimedOut }) {
        if (active?.id !== sessionId) return;
        detach();
        if (startupTimedOut) {
            Notification.warning({ message: '消息管理器启动超时', description: '请重新打开消息管理器。', position: 'topRight' });
        }
    }

    async function reply({ sessionId, requestId, beforeChatSeq }) {
        const session = active;
        if (!isCurrent(session) || session.id !== sessionId || session.loading) return;
        session.loading = true;
        let message;
        try {
            const page = await loadManagerPage(chatStore, session.chatId, beforeChatSeq, () => isCurrent(session));
            if (!page) return;
            message = { kind: 'page', requestId, page: { ...page, chatTitle: session.chatTitle } };
        } catch {
            message = { kind: 'error', requestId };
        } finally {
            session.loading = false;
        }
        if (!isCurrent(session)) return;
        const publication = messageWindow.publish(session.id, message).then(() => {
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
        await messageWindow.completeLocate(sessionId, requestId, located && canLocate()).catch(() => {});
    }

    async function open(chatId) {
        if (disposed || opening || !chatId || !userStore.token) return;
        // 重复打开仅聚焦原窗口，不能把旧窗的请求切换到新选中的聊天会话。
        const creating = !active;
        const session = active || {
            id: messageWindow.createSessionId(),
            chatId,
            chatTitle: chatStore.findChat(chatId)?.title || '',
            token: userStore.token,
            loading: false,
            deliveredPages: new Map(),
            publications: new Set(),
        };
        active = session;
        opening = true;
        try {
            if (creating) {
                const unsubscribe = await messageWindow.subscribe({ onPage: reply, onLocate: locate, onClosed });
                if (active !== session) return unsubscribe();
                session.unsubscribe = unsubscribe;
            }
            if (!isCurrent(session)) return close();
            await messageWindow.open(session.id);
            // 关闭可能早于原生窗口创建完成，补做一次仅针对该会话的关闭。
            if (!isCurrent(session)) {
                if (active === session) detach();
                await messageWindow.close(session.id).catch(() => {});
            }
        } catch (error) {
            if (active !== session) return;
            if (creating) close();
            throw error;
        } finally {
            opening = false;
        }
    }

    watch([() => userStore.token, () => userStore.userId], close, { flush: 'sync' });
    watch(() => chatStore.conversations.map((chat) => chat.chatId), (ids) => {
        if (active && !ids.includes(active.chatId)) close();
    });
    watch(() => chatStore.recalledMessageIdsByChat, () => {
        const session = active;
        if (isCurrent(session)) {
            const ids = chatStore.recalledMessageIdsByChat[session.chatId] || [];
            messageWindow.publish(session.id, { kind: 'recalls', messageIds: [...ids] }).catch(() => {});
        }
    }, { deep: true });
    onBeforeUnmount(() => {
        disposed = true;
        close();
    });
    return { open };
}
