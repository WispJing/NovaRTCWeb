// 消息管理只在主窗口查询历史。页内面板直接消费快照，独立窗口仅接收展示所需的字段。
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue';
import { Notification } from 'animal-island-vue';
import { normalizeHistory } from '@/im/messageCodec.js';
import { getPlatform } from '@/platform/index.js';
import { downloadBlob } from '@/utils/download.js';
import { getToken } from '@/utils/storage.js';

// 只在发布边界裁剪消息，资源定位信息始终留在主窗。
function displayRecord(item) {
    const recalled = item.type === 'recall';
    return {
        messageId: item.messageId,
        type: item.type,
        text: recalled ? '' : item.text,
        imageDescription: recalled ? '' : item.imageDescription,
        fileName: recalled ? '' : item.fileName,
        sender: item.sender ? { ...item.sender } : null,
        timestamp: item.timestamp,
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
export function readManagerLiveRecords(chatStore, cursor) {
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
        records.push({ ...item, timestamp: Number.isFinite(item.timestamp) ? item.timestamp : null });
    }
    if (!cursor.anchorId && records.length) cursor.anchorId = records.at(-1).messageId;
    return records;
}

async function loadManagerPage(chatStore, chatId, before, isCurrent, revision) {
    const page = await chatStore.managerSnapshot(chatId, before);
    // 合并撤回会更新 Store，必须先丢弃已关闭、切换账号或切换会话前的请求。
    if (!isCurrent()) return null;
    const chat = chatStore.findChat(chatId);
    if (!page || !chat) throw new Error('会话已失效');
    const offlineRevision = page.offline ? revision : null;
    const records = (page.records || []).filter((record) => record.chatId === chatId).map((record) => {
        if (page.offline && chat.lastMessageType === 'RECALL' && chat.lastChatSeq && chat.lastChatSeq === record.chatSeq) {
            chatStore.applyRecallToList(chatId, record.messageId);
        }
        const item = chatStore.applyKnownRecall(normalizeHistory(record));
        const timestamp = record.serverTime ? item.timestamp : null;
        // 页内定位可按上界重取原页。跨窗只发送展示字段，定位上界由主窗单独保存。
        return { ...item, timestamp: Number.isFinite(timestamp) ? timestamp : null, pageBefore: before, offlineRevision };
    });
    if (page.offline && before == null) {
        // 确认帧可能早于历史落库，断线时把这部分正式消息补到首屏，不改变本地翻页游标。
        const seen = new Set(records.map((item) => item.messageId));
        const recent = (chatStore.messagesByChat[chatId] || []).filter((item) => item.chatId === chatId
            && item.messageId && !seen.has(item.messageId) && (!item.chatSeq || !records.length));
        records.unshift(...recent.reverse().map((item) => ({ ...chatStore.applyKnownRecall(item), offlineRevision })));
    }
    return { records, nextBeforeChatSeq: page.nextBeforeChatSeq, hasMore: !!page.hasMore, offline: !!page.offline };
}

// 只给管理器的已确认消息开放离线读取。浏览器断网事件可能比 WS 断线先到，HTTP 也可能单独失败。
export function useManagerMedia(chatStore) {
    const network = shallowRef(navigator.onLine !== false);
    const revision = shallowRef(0);
    const connected = computed(() => network.value && chatStore.wsStatus);
    const update = () => { network.value = navigator.onLine !== false; };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    onBeforeUnmount(() => {
        window.removeEventListener('online', update);
        window.removeEventListener('offline', update);
    });
    watch([connected, () => chatStore.mediaEpoch], () => { revision.value++; }, { flush: 'sync' });

    function mode(item) {
        if (!item.messageId || !chatStore.findChat(item.chatId)
            || chatStore.recalledMessageIdsByChat[item.chatId]?.includes(item.messageId)) return '';
        if (!connected.value || item.offlineRevision === revision.value) return 'local';
        return chatStore.canUseMedia(item) ? 'online' : '';
    }

    async function load(item, { signal }) {
        const source = mode(item);
        const before = revision.value;
        if (!source || signal.aborted) return null;
        const blob = source === 'local' ? await chatStore.getManagerCachedBlob(item, { signal })
            : await chatStore.getMediaBlob(item, { signal });
        if (signal.aborted || before !== revision.value || source !== mode(item)) {
            throw new DOMException('媒体请求已失效', 'AbortError');
        }
        return blob;
    }

    async function download(item, signal, isCurrent = () => true) {
        const before = revision.value;
        const blob = await load(item, { signal });
        if (signal.aborted || !isCurrent() || before !== revision.value || !mode(item)) return 'unavailable';
        if (!blob) return 'missing';
        const name = item.fileName || new URL(item.imageUrl || item.fileUrl, window.location.href).pathname.split('/').pop();
        downloadBlob(blob, name || '聊天附件');
        return 'started';
    }

    return {
        revision, connected, load, download, canUse: (item) => !!mode(item),
        page: (chatId, before, isCurrent) => loadManagerPage(chatStore, chatId, before, isCurrent, revision.value),
    };
}

// 独立窗只展示 112×80 的缩略图。以双倍尺寸重编码并保留透明通道，不跨窗传原件。
async function thumbnail(blob, signal) {
    if (signal.aborted) return '';
    const bitmap = await createImageBitmap(blob);
    try {
        if (signal.aborted) return '';
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 224 / bitmap.width, 160 / bitmap.height);
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/webp', 0.8);
        return data.length <= 65536 ? data : '';
    } finally {
        bitmap.close();
    }
}

export function useMessageManagerWindow(chatStore, userStore, onLocate) {
    const { messageWindow } = getPlatform();
    const media = useManagerMedia(chatStore);
    const active = shallowRef(null);
    let opening = false;
    let pendingChatId = null;
    let disposed = false;
    let decoding = Promise.resolve();

    function isCurrent(session) {
        return !!session && !session.onDetached && active.value === session && userStore.token === session.token && getToken() === session.token;
    }

    function detach() {
        const session = active.value;
        active.value = null;
        session?.download?.abort();
        session?.thumbnails.forEach((cancel) => cancel());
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

    function remember(session, records, before) {
        if (!isCurrent(session)) return;
        for (const item of records) {
            const { messageId, imageUrl, fileUrl, fileName, type, chatId, offlineRevision } = item;
            if (typeof messageId !== 'string' || !messageId) continue;
            session.deliveredPages.set(messageId, before);
            if (chatId === session.chatId && ['image', 'textAndImage', 'file', 'video', 'audio'].includes(type)) {
                session.media.set(messageId, { messageId, chatId, type, imageUrl, fileUrl, fileName, offlineRevision });
            } else {
                session.media.delete(messageId);
            }
        }
    }

    async function requestThumbnail({ sessionId, requestId, messageId }) {
        const session = active.value;
        if (!isCurrent(session) || session.id !== sessionId) return;
        const jobs = session.thumbnails;
        if (!messageId) return jobs.get(requestId)?.();
        const send = (kind, data = '') => messageWindow.publish(sessionId, { kind, requestId, data }).catch(() => {});
        if (jobs.has(requestId) || jobs.size >= 32) return send('thumbnail');
        const controller = new AbortController();
        const { signal } = controller;
        let stop;
        const cancel = () => {
            clearTimeout(timer);
            controller.abort();
            stop?.();
            jobs.delete(requestId);
        };
        const timer = setTimeout(cancel, 30000);
        jobs.set(requestId, cancel);
        // 子窗可能比发布成功回执更早请求。只接受当前会话已成功下发的消息。
        await Promise.all(session.publications);
        if (signal.aborted || !isCurrent(session)) return;
        const item = session.media.get(messageId);
        if (!item || !['image', 'textAndImage'].includes(item.type)) {
            cancel();
            return send('thumbnail');
        }
        // 只在可见期间监听这条授权；断线、撤回、重新核对均让子窗释放旧地址并重新申请。
        const allowed = () => media.canUse(item);
        stop = watch([media.revision, allowed], () => {
            cancel();
            if (isCurrent(session)) send('thumbnail-invalidated');
        }, { flush: 'sync' });
        let data = '';
        try {
            if (allowed()) {
                const blob = await media.load(item, { signal });
                if (signal.aborted || !isCurrent(session)) return;
                if (blob) {
                    // 串行化原图解码，避免大图同时占用多份位图内存。
                    const task = decoding.then(() => thumbnail(blob, signal));
                    decoding = task.then(() => {}, () => {});
                    data = await task;
                }
            }
        } catch {
            // 不向子窗泄露下载地址或内部错误。
        }
        clearTimeout(timer);
        if (!signal.aborted && isCurrent(session)) send('thumbnail', allowed() ? data : '');
    }

    // 子窗不接收附件正文、路径或下载地址。主窗一次只接受一个用户发起的另存请求。
    async function requestDownload({ sessionId, requestId, messageId }) {
        const session = active.value;
        if (!isCurrent(session) || session.id !== sessionId) return;
        const send = (result) => messageWindow.publish(sessionId, { kind: 'download', requestId, result }).catch(() => {});
        if (session.download) return send('unavailable');
        const controller = new AbortController();
        session.download = controller;
        const timer = setTimeout(() => controller.abort(), 120000);
        let result = 'unavailable';
        try {
            await Promise.all(session.publications);
            const item = session.media.get(messageId);
            const valid = () => isCurrent(session) && session.media.get(messageId) === item;
            if (item && valid()) result = await media.download(item, controller.signal, valid);
        } catch {
            // 只返回操作结果，子窗不接触主窗的错误详情。
        } finally {
            clearTimeout(timer);
            session.download = null;
        }
        if (isCurrent(session)) send(result);
    }

    function collectLive() {
        const session = active.value;
        if (!isCurrent(session)) return;
        const records = readManagerLiveRecords(chatStore, session.liveCursor);
        if (!records.length) return;
        session.liveRecords.push(...records);
        const publication = messageWindow.publish(session.id, { kind: 'messages', records: records.map(displayRecord) })
            .then(() => remember(session, records, null)).catch(() => {});
        session.publications.add(publication);
        publication.finally(() => session.publications.delete(publication));
    }

    async function reply({ sessionId, requestId, beforeChatSeq }) {
        const session = active.value;
        if (!isCurrent(session) || session.id !== sessionId || session.loading) return;
        session.loading = true;
        if (beforeChatSeq == null && session.deliveredPages.size) {
            session.deliveredPages.clear();
            session.media.clear();
            session.liveRecords = [];
        }
        let message;
        let records;
        try {
            const page = await media.page(session.chatId, beforeChatSeq, () => isCurrent(session));
            if (!page) return;
            if (beforeChatSeq == null && session.liveRecords.length) {
                const seen = new Set(page.records.map((item) => item.messageId));
                const live = session.liveRecords.filter((item) => item.messageId && !seen.has(item.messageId));
                if (live.length) page.records = [...live.slice().reverse(), ...page.records];
            }
            records = page.records;
            message = { kind: 'page', requestId, page: {
                ...page, records: records.map(displayRecord), chatTitle: session.chatTitle, connected: media.connected.value,
            } };
        } catch {
            message = { kind: 'error', requestId };
        } finally {
            session.loading = false;
        }
        if (!isCurrent(session)) return;
        const publication = messageWindow.publish(session.id, message).then(() => {
            if (message.kind === 'page') remember(session, records, beforeChatSeq);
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
            media: new Map(),
            thumbnails: new Map(),
            publications: new Set(),
            liveCursor: createManagerLiveCursor(chatStore, chatId),
            liveRecords: [],
        };
        active.value = session;
        try {
            if (creating) {
                const unsubscribe = await messageWindow.subscribe({
                    onPage: reply, onLocate: locate, onThumbnail: requestThumbnail, onDownload: requestDownload, onClosed,
                });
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
    watch(media.connected, (connected) => {
        const session = active.value;
        if (isCurrent(session)) messageWindow.publish(session.id, { kind: 'connection', connected }).catch(() => {});
    });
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
