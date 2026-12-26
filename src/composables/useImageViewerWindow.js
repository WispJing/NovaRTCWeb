// 主窗按点击时的消息位置截取图片列表。窗口会话跨聊天复用，原消息 ID 和账号只保留在主窗。
import { onBeforeUnmount, shallowRef, triggerRef, watch } from 'vue';
import { Notification } from 'animal-island-vue';
import { normalizeViewerImages } from '@/components/chat/image-viewer/imageViewerModel.js';
import { getPlatform } from '@/platform/index.js';
import { getToken } from '@/utils/storage.js';
import {socialConfig} from '@/config/social.js';
import {useSocialStore} from '@/stores/social.js';

function makeBatch(messages, index, chatStore, sequence) {
    const chatId = chatStore.currentChatId;
    const entries = new Map();
    let selectedKey;
    for (const { sourceIndex, ...image } of normalizeViewerImages(messages, sequence)) {
        const message = messages[sourceIndex];
        if (message.chatId !== chatId || !['image', 'textAndImage'].includes(message.type)
            || !chatStore.canUseMedia(message)) continue;
        if (sourceIndex === index) selectedKey = image.key;
        const { messageId, localId, type, imageUrl } = message;
        entries.set(image.key, { image, message: { chatId, messageId, localId, type, imageUrl } });
    }
    return selectedKey ? { chatId, entries, selectedKey } : null;
}

export function useImageViewerWindow(chatStore, userStore, inlineViewer) {
    const {capabilities, imageWindow, moments} = getPlatform();
    const social = useSocialStore();
    const {api, media, protocol, limits, labels} = socialConfig();
    const batch = shallowRef(null);
    const requests = new Map();
    let session = null;
    let sequence = 0;
    let closing = Promise.resolve();

    function valid(source) {
        return source && !chatStore.mainHiddenToTray && userStore.token && userStore.token === getToken()
            && (source.moment ? moments.connected() && source.epoch === social.epoch && social.owner === userStore.userId
                : chatStore.findChat(source.chatId));
    }

    function cancelRequests() {
        for (const controller of requests.values()) controller.abort();
        requests.clear();
    }

    function release(destroy = true) {
        const current = session;
        if (destroy) batch.value?.settle?.(true);
        session = null;
        batch.value = null;
        cancelRequests();
        current?.unsubscribe?.();
        if (destroy && current?.started) {
            closing = imageWindow.close(current.id).catch(() => {
                Notification.error({ message: '无法关闭图片预览窗口', position: 'topRight' });
            });
        }
    }

    function fallback(source) {
        if (source?.moment) return source.settle(!valid(source));
        if (!valid(source) || chatStore.currentChatId !== source.chatId || !inlineViewer.value) return;
        batch.value = source;
        sync(null, true);
    }

    function authorized(source, key) {
        if (source?.moment) return source === batch.value && valid(source) && source.entries.has(key);
        const message = source?.entries.get(key)?.message;
        return message && source === batch.value && valid(source) && chatStore.canUseMedia(message);
    }

    async function loadBlob(source, key, signal) {
        if (!authorized(source, key)) throw new Error('图片已失效');
        const entry = source.entries.get(key);
        const blob = source.moment
            ? await social.request(api.media, {id: entry.id, variant: media.original})
            : await chatStore.getMediaBlob(entry.message, {signal});
        if (signal.aborted || !authorized(source, key)) throw new Error('图片已失效');
        return blob;
    }

    async function respond(current, id, revision, key, serial) {
        const source = batch.value;
        if (current !== session || id !== current.id || revision !== current.revision || requests.has(serial)) return;
        const controller = new AbortController();
        requests.set(serial, controller);
        let buffer;
        try {
            const blob = await loadBlob(source, key, controller.signal);
            buffer = await blob.arrayBuffer();
        } catch {
            // 失败只返回空载荷，子窗可主动重试，不能绕过主窗改用网络地址。
        } finally {
            requests.delete(serial);
        }
        if (controller.signal.aborted || current !== session || revision !== current.revision) return;
        // 读出字节期间也可能已被撤回；原生层再检查授权是否超时或取消。
        await imageWindow.respond(serial, authorized(source, key) ? buffer : null).catch(() => {});
    }

    // 仅追踪未确认的 localId。已确认消息可能因翻页或切换聊天被回收，不能据此当作撤回。
    function syncMessages(source) {
        const live = chatStore.messagesByChat[source.chatId] || [];
        const { entries } = source;
        let linked = false;
        for (const [key, { message }] of entries) {
            if (!message.messageId && message.localId) {
                // 历史同步可能以正式记录替换待发项，只保留本人的 clientMessageId。
                const matches = (item) => item.localId === message.localId
                    || (item.clientMessageId === message.localId && item.sender?.userId === userStore.userId);
                const confirmed = live.find(matches) || chatStore.windowFor(source.chatId)?.messages.find(matches);
                if (!confirmed || confirmed.type === 'recall') {
                    entries.delete(key);
                    continue;
                }
                if (confirmed.messageId) {
                    message.messageId = confirmed.messageId;
                    linked = true;
                }
            }
            if (!chatStore.canUseMedia(message)) entries.delete(key);
        }
        // 快照有意使用 shallowRef；补齐正式 ID 后要重新订阅对应消息的授权变化。
        if (linked) triggerRef(batch);
    }

    function sync(current, open = false) {
        const source = batch.value;
        if (!source || current !== session) return;
        if (!valid(source)) return close();
        const {entries} = source;
        const before = entries.size;
        if (!source.moment) syncMessages(source);
        if (!open && entries.size === before) return;
        if (!entries.size || ((open || current?.pending) && !entries.has(source.selectedKey))) return close();
        const images = Array.from(entries.values(), (entry) => entry.image);
        if (!current) {
            const viewer = inlineViewer.value;
            if (!viewer?.applySnapshot({ images, selectedKey: open ? source.selectedKey : null }, () => {
                if (batch.value === source) release();
            })) return release();
            viewer.loadImages((key, signal) => loadBlob(source, key, signal));
            return;
        }
        if (open) current.pending = true;
        if (!current.ready) return;

        cancelRequests();
        const revision = ++current.revision;
        imageWindow.publish({
            sessionId: current.id,
            revision,
            selectedKey: current.pending ? source.selectedKey : null,
            images,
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
                    if (current === session && current.id === id && current.revision === revision) {
                        current.pending = false;
                        batch.value?.settle?.(true);
                    }
                },
                onMedia: (...args) => respond(current, ...args),
                onCancel(id, serial) {
                    if (current === session && current.id === id) requests.get(serial)?.abort();
                },
                onClosed({ sessionId, revision, failed }) {
                    if (current !== session || current.id !== sessionId) return;
                    const latest = batch.value;
                    release(false);
                    if (!current.pending) return;
                    if (failed) fallback(latest);
                    // 关闭后、通知到达前又点了图。只重放旧窗口未接收的新点击，不重开用户刚关掉的图。
                    else if (current.revision > revision && valid(latest)) void start(latest);
                    else latest?.settle?.(true);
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

    // 只有页内遮罩跟随当前会话；独立窗口可留在另一块屏幕继续看图。
    watch(() => chatStore.currentChatId, () => inlineViewer.value?.close());
    watch([() => userStore.token, () => userStore.userId, () => chatStore.mainHiddenToTray,
        () => chatStore.mediaEpoch], close, { flush: 'sync' });
    watch(() => {
        const source = batch.value;
        if (!source || source.moment) return null;
        const id = source.chatId;
        const messages = Array.from(source.entries.values(), (entry) => entry.message);
        return [chatStore.findChat(id), messages.map((message) => chatStore.canUseMedia(message)),
            messages.some((message) => !message.messageId && message.localId)
                ? chatStore.messagesByChat[id]?.map((item) => [item.localId, item.messageId, item.type]) : null];
    }, () => sync(session));
    window.addEventListener('pagehide', close);
    onBeforeUnmount(() => {
        window.removeEventListener('pagehide', close);
        close();
    });

    function open(source) {
        if (!valid(source)) return source.settle?.(true);
        if (!capabilities.standaloneImageWindow) {
            fallback(source);
        } else if (session) {
            batch.value?.settle?.(true);
            batch.value = source;
            sync(session, true);
        } else {
            inlineViewer.value?.close();
            void start(source);
        }
    }

    function previewImage(messages, index) {
        const source = makeBatch(messages, index, chatStore, ++sequence);
        if (!source) {
            Notification.warning({message: '该图片已失效或地址不受支持', position: 'topRight'});
            return;
        }
        open(source);
    }

    // 动态窗只传媒体 ID。与聊天共用窗口和序号，子窗仅收到不含资源地址的快照。
    const momentPreview = {
        open({ids, index, timestamp}) {
            if (!Array.isArray(ids) || ids.length > limits.images || !ids.every(protocol.validId)
                || !Number.isInteger(index) || !ids[index]) throw new Error(labels.badImage);
            if (!capabilities.standaloneImageWindow) return false;
            const serial = ++sequence;
            const entries = new Map(ids.map((id, i) => {
                const key = `${serial}:${i}`;
                const image = {
                    key, imageDescription: labels.image(i + 1), width: 0, height: 0, fileSize: 0,
                    timestamp: Number.isSafeInteger(timestamp) && timestamp > 0 ? timestamp : 0,
                };
                return [key, {id, image}];
            }));
            // 仅开窗失败时返回 false，让发起点击的动态窗降级，不在主聊天页弹遮罩。
            return new Promise(settle => open({
                moment: true, epoch: social.epoch, entries, selectedKey: `${serial}:${index}`, settle,
            }));
        },
        close() {
            if (batch.value?.moment) close();
        },
    };
    return {previewImage, momentPreview};
}
