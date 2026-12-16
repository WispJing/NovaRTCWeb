// 主窗按点击时的消息位置截取图片列表。窗口会话跨聊天复用，原消息 ID 和账号只保留在主窗。
import { onBeforeUnmount, shallowRef, watch } from 'vue';
import { Notification } from 'animal-island-vue';
import { normalizeViewerImages } from '@/components/chat/image-viewer/imageViewerModel.js';
import { getPlatform } from '@/platform/index.js';
import { getToken } from '@/utils/storage.js';

function isProxyImage(value) {
    try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
            && url.origin === new URL(import.meta.env.VITE_FILE_BASE).origin
            && url.pathname.startsWith('/api/file/object/');
    } catch {
        return false;
    }
}

function makeBatch(messages, index, chatId, sequence) {
    const entries = [];
    let selectedKey;
    for (const { sourceIndex, ...image } of normalizeViewerImages(messages)) {
        const message = messages[sourceIndex];
        if (message.chatId !== chatId || !['image', 'textAndImage'].includes(message.type)
            || !isProxyImage(image.imageUrl)) continue;
        // 相同 URL 的不同消息必须能单独撤回。后续删项不会重新计算剩余图片的 key。
        image.key = `${sequence}:${sourceIndex}`;
        if (sourceIndex === index) selectedKey = image.key;
        entries.push({ image, messageId: message.messageId, localId: message.localId });
    }
    return selectedKey ? { chatId, entries, selectedKey } : null;
}

export function useImageViewerWindow(chatStore, userStore, inlineViewer) {
    const { capabilities, imageWindow } = getPlatform();
    // 只有页内遮罩跟随当前会话；独立窗口可留在另一块屏幕继续看图。
    watch(() => chatStore.currentChatId, () => inlineViewer.value?.close());
    if (!capabilities.standaloneImageWindow) {
        return (messages, index) => inlineViewer.value?.open(messages.map((item) =>
            ['recall', 'system'].includes(item.type) ? null : item
        ), index);
    }

    const batch = shallowRef(null);
    let session = null;
    let sequence = 0;
    let closing = Promise.resolve();

    function valid(source) {
        return source && !chatStore.mainHiddenToTray && userStore.token && userStore.token === getToken()
            && chatStore.findChat(source.chatId);
    }

    function release(destroy = true) {
        const current = session;
        session = null;
        batch.value = null;
        current?.unsubscribe?.();
        if (destroy && current?.started) {
            closing = imageWindow.close(current.id).catch(() => {
                Notification.error({ message: '无法关闭图片预览窗口', position: 'topRight' });
            });
        }
    }

    function fallback(source) {
        if (!valid(source) || chatStore.currentChatId !== source.chatId) return;
        const recalled = chatStore.recalledMessageIdsByChat[source.chatId] || [];
        const images = source.entries.filter((entry) => !recalled.includes(entry.messageId)).map((entry) => entry.image);
        const index = images.findIndex((image) => image.key === source.selectedKey);
        if (index >= 0) inlineViewer.value?.open(images, index);
    }

    // 仅追踪未确认的 localId。已确认消息可能因翻页或切换聊天被回收，不能据此当作撤回。
    function sync(current, open = false) {
        const source = batch.value;
        if (!current || current !== session) return;
        if (!valid(source)) return release();
        const recalled = new Set(chatStore.recalledMessageIdsByChat[source.chatId]);
        const live = chatStore.messagesByChat[source.chatId] || [];
        const entries = source.entries.filter((entry) => {
            if (!entry.messageId && entry.localId) {
                const message = live.find((item) => item.localId === entry.localId);
                if (!message || message.type === 'recall') return false;
                entry.messageId = message.messageId;
            }
            return !recalled.has(entry.messageId);
        });
        if (!open && entries.length === source.entries.length) return;
        source.entries = entries;
        if (open) current.pending = true;
        if (!entries.length || (current.pending && !entries.some(({ image }) => image.key === source.selectedKey))) {
            return release();
        }
        if (!current.ready) return;

        const revision = ++current.revision;
        imageWindow.publish({
            sessionId: current.id,
            revision,
            selectedKey: current.pending ? source.selectedKey : null,
            images: entries.map((entry) => entry.image),
        }).catch(() => {
            if (current !== session || revision !== current.revision) return;
            // 确认旧窗确已销毁后再由 closed 处理降级，避免主窗和子窗同时展示。
            imageWindow.close(current.id, true).catch(() => {
                if (current !== session) return;
                release();
                Notification.error({ message: '图片预览更新失败，请重新打开', position: 'topRight' });
            });
        });
    }

    async function start(source) {
        const current = { id: imageWindow.createSessionId(), revision: 0, pending: true, ready: false };
        session = current;
        batch.value = source;
        try {
            await closing;
            if (current !== session) return;
            const unsubscribe = await imageWindow.subscribe({
                onReady(id) {
                    if (current !== session || current.id !== id) return;
                    current.ready = true;
                    sync(current, true);
                },
                onApplied(id, revision) {
                    if (current === session && current.id === id && current.revision === revision) current.pending = false;
                },
                onClosed({ sessionId, revision, failed }) {
                    if (current !== session || current.id !== sessionId) return;
                    const latest = batch.value;
                    release(false);
                    if (!current.pending) return;
                    if (failed) fallback(latest);
                    // 关闭后、通知到达前又点了图。只重放旧窗口未接收的新点击，不重开用户刚关掉的图。
                    else if (current.revision > revision && valid(latest)) void start(latest);
                },
            });
            if (current !== session) return unsubscribe();
            current.unsubscribe = unsubscribe;
            if (!valid(batch.value)) return release();
            current.started = true;
            await imageWindow.open(current.id);
            // 创建请求与退出登录可能交错，补关时原生层还会核对随机会话标识。
            if (current !== session) await imageWindow.close(current.id);
        } catch (error) {
            if (current !== session) return;
            const latest = batch.value;
            release(false);
            if (error.code === 'PERMISSION_DENIED') {
                Notification.warning({ message: '图片预览窗口未获授权，已改用页内预览', position: 'topRight' });
            }
            fallback(latest);
        }
    }

    function close() {
        release();
        inlineViewer.value?.close();
    }

    watch([() => userStore.token, () => userStore.userId, () => chatStore.mainHiddenToTray], close, { flush: 'sync' });
    watch(() => {
        const source = batch.value;
        if (!source) return null;
        const id = source.chatId;
        return [chatStore.findChat(id), chatStore.recalledMessageIdsByChat[id],
            source.entries.some((entry) => !entry.messageId && entry.localId)
                ? chatStore.messagesByChat[id]?.map((item) => [item.localId, item.messageId]) : null];
    }, () => sync(session));
    window.addEventListener('pagehide', close);
    onBeforeUnmount(() => {
        window.removeEventListener('pagehide', close);
        close();
    });

    return (messages, index) => {
        const source = makeBatch(messages, index, chatStore.currentChatId, ++sequence);
        if (!source) {
            Notification.warning({ message: '该图片已失效或地址不受支持', position: 'topRight' });
            return;
        }
        if (!valid(source)) return;
        if (session) {
            batch.value = source;
            sync(session, true);
        } else {
            void start(source);
        }
    };
}
