// 消息管理只在主窗口查询历史。页内面板直接消费快照，独立窗口仅接收展示所需的字段。
import { onBeforeUnmount, shallowRef, watch } from 'vue';
import { Notification } from 'animal-island-vue';
import { normalizeHistory } from '@/im/messageCodec.js';
import { getPlatform } from '@/platform/index.js';
import { getToken } from '@/utils/storage.js';

function managerRecord(item, standalone, timestamp = item.timestamp) {
    const time = Number.isFinite(timestamp) ? timestamp : null;
    if (!standalone) return { ...item, timestamp: time };
    const recalled = item.type === 'recall';
    const hasImage = item.type === 'image' || item.type === 'textAndImage';
    return {
        messageId: item.messageId,
        type: item.type,
        text: recalled ? '' : item.text,
        imageUrl: hasImage && /^https?:\/\//i.test(item.imageUrl || '') ? item.imageUrl : '',
        imageDescription: recalled ? '' : item.imageDescription,
        fileName: recalled ? '' : item.fileName,
        sender: item.sender ? { ...item.sender } : null,
        timestamp: time,
    };
}

// 记录打开管理器时的尾消息作为边界；此后只取边界后的新确认消息，避免把补载的历史页当成实时消息。
export function createManagerLiveCursor(chatStore, chatId) {
    const list = chatStore.messagesByChat[chatId] || [];
    let anchorId = '';
    for (let index = list.length - 1; index >= 0; index -= 1) {
        if (list[index]?.messageId) {
            anchorId = list[index].messageId;
            break;
        }
    }
    return { chatId, anchorId, deliveredIds: new Set() };
}

// 返回尚未同步的已确认消息（按 Store 中的先后顺序）。没有正式 ID 的发送中消息不进入管理器。
export function readManagerLiveRecords(chatStore, cursor, standalone) {
    const list = chatStore.messagesByChat[cursor.chatId] || [];
    if (!cursor.anchorId) {
        const confirmed = list.filter((item) => item.messageId);
        // 打开时会话尚未载入内存，随后补入的带序号历史页是既有消息，只把它们设为边界。
        if (confirmed.some((item) => item.chatSeq)) {
            cursor.anchorId = confirmed.at(-1).messageId;
            return [];
        }
    }
    let start = 0;
    if (cursor.anchorId) {
        const anchorIndex = list.findIndex((item) => item.messageId === cursor.anchorId);
        if (anchorIndex >= 0) {
            start = anchorIndex + 1;
        } else {
            let deliveredIndex = -1;
            for (let index = list.length - 1; index >= 0; index -= 1) {
                if (cursor.deliveredIds.has(list[index]?.messageId)) {
                    deliveredIndex = index;
                    break;
                }
            }
            if (deliveredIndex >= 0) {
                start = deliveredIndex + 1;
            } else {
                // 边界已被回收时不能把新载入的历史当作实时消息，改以当前尾消息重新建立边界。
                cursor.anchorId = '';
                for (let index = list.length - 1; index >= 0; index -= 1) {
                    if (list[index]?.messageId) {
                        cursor.anchorId = list[index].messageId;
                        break;
                    }
                }
                return [];
            }
        }
    }
    const records = [];
    for (let index = start; index < list.length; index += 1) {
        const item = list[index];
        if (!item?.messageId || cursor.deliveredIds.has(item.messageId)) continue;
        cursor.deliveredIds.add(item.messageId);
        records.push(managerRecord(item, standalone));
    }
    if (!cursor.anchorId && records.length) cursor.anchorId = records.at(-1).messageId;
    return records;
}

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
        const message = managerRecord(item, standaloneMessageWindow, timestamp);
        return standaloneMessageWindow ? message : { ...message, pageBefore: before };
    });
    return { records, nextBeforeChatSeq: page.nextBeforeChatSeq, hasMore: !!page.hasMore };
}

export function useMessageManagerWindow(chatStore, userStore, onLocate) {
    const { messageWindow } = getPlatform();
    const active = shallowRef(null);
    let opening = false;
    let pendingChatId = null;
    let disposed = false;

    function isCurrent(session) {
        return !!session && !session.onDetached && active.value === session && userStore.token === session.token && getToken() === session.token;
    }

    function detach() {
        const session = active.value;
        active.value = null;
        session?.onDetached?.();
        session?.unsubscribe?.();
        return session;
    }

    function close() {
        pendingChatId = null;
        const session = detach();
        if (session) messageWindow.close(session.id).catch(() => {});
    }

    function onClosed({ sessionId, startupTimedOut }) {
        if (active.value?.id !== sessionId) return;
        detach();
        if (startupTimedOut) {
            Notification.warning({ message: '消息管理器启动超时', description: '请重新打开消息管理器。', position: 'topRight' });
        }
    }

    function collectLive() {
        const session = active.value;
        if (!isCurrent(session)) return;
        const records = readManagerLiveRecords(chatStore, session.liveCursor, true);
        if (!records.length) return;
        session.liveRecords.push(...records);
        const publication = messageWindow.publish(session.id, { kind: 'messages', records }).then(() => {
            if (!isCurrent(session)) return;
            for (const { messageId } of records) {
                if (typeof messageId === 'string' && messageId) session.deliveredPages.set(messageId, null);
            }
        }).catch(() => {});
        session.publications.add(publication);
        publication.finally(() => session.publications.delete(publication));
    }

    async function reply({ sessionId, requestId, beforeChatSeq }) {
        const session = active.value;
        if (!isCurrent(session) || session.id !== sessionId || session.loading) return;
        session.loading = true;
        let message;
        try {
            const page = await loadManagerPage(chatStore, session.chatId, beforeChatSeq, () => isCurrent(session));
            if (!page) return;
            if (beforeChatSeq == null && session.liveRecords.length) {
                const seen = new Set(page.records.map((item) => item.messageId));
                const live = session.liveRecords.filter((item) => item.messageId && !seen.has(item.messageId));
                if (live.length) page.records = [...live.slice().reverse(), ...page.records];
            }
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
        const session = active.value;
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

    // 原生窗口销毁事件才会释放固定窗口名和会话 ID，不能只等关闭命令返回。
    async function closeForSwitch(session) {
        let timer;
        try {
            await new Promise((resolve, reject) => {
                session.onDetached = resolve;
                timer = setTimeout(() => reject(new Error('消息管理器关闭超时')), 5000);
                messageWindow.close(session.id).catch(reject);
            });
        } finally {
            clearTimeout(timer);
            session.onDetached = null;
        }
    }

    async function open(chatId) {
        if (disposed || !chatId || !userStore.token) return;
        pendingChatId = chatId;
        if (opening) return;
        opening = true;
        try {
            while (pendingChatId) {
                if (active.value && active.value.chatId !== pendingChatId) {
                    await closeForSwitch(active.value);
                    continue;
                }
                const target = pendingChatId;
                pendingChatId = null;
                await openWindow(target);
            }
        } finally {
            opening = false;
        }
    }

    async function openWindow(chatId) {
        const creating = !active.value;
        const session = active.value || {
            id: messageWindow.createSessionId(),
            chatId,
            chatTitle: chatStore.findChat(chatId)?.title || '',
            token: userStore.token,
            loading: false,
            deliveredPages: new Map(),
            publications: new Set(),
            liveCursor: createManagerLiveCursor(chatStore, chatId),
            liveRecords: [],
        };
        active.value = session;
        try {
            if (creating) {
                const unsubscribe = await messageWindow.subscribe({ onPage: reply, onLocate: locate, onClosed });
                if (active.value !== session) return unsubscribe();
                session.unsubscribe = unsubscribe;
            }
            if (!isCurrent(session)) return close();
            await messageWindow.open(session.id);
            // 关闭可能早于原生窗口创建完成，补做一次仅针对该会话的关闭。
            if (!isCurrent(session)) {
                if (active.value === session) detach();
                await messageWindow.close(session.id).catch(() => {});
            }
        } catch (error) {
            if (active.value !== session) return;
            if (creating) close();
            throw error;
        }
    }

    watch([() => userStore.token, () => userStore.userId], close, { flush: 'sync' });
    watch(() => chatStore.conversations.map((chat) => chat.chatId), (ids) => {
        if (active.value && !ids.includes(active.value.chatId)) close();
    });
    watch(
        () => active.value
            ? (chatStore.messagesByChat[active.value.chatId] || []).map((message) => message.messageId || '')
            : null,
        collectLive,
        { flush: 'sync' },
    );
    watch(() => chatStore.recalledMessageIdsByChat, () => {
        const session = active.value;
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
