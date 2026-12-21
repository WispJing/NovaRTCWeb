// 气泡只持有本窗口的展示地址。缓存、请求合并及消息权限由聊天 Store 管理。
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useChatStore } from '@/stores/chat.js';

export function useMediaResource(getMessage) {
    const chatStore = useChatStore();
    const placeholder = ref(null);
    const player = ref(null);
    const mediaSrc = ref('');
    const mediaState = ref('idle');
    const percent = ref(null);
    const loadedBytes = ref(0);
    let controller;

    // 已读等更新可替换消息对象，但同一资源不应因此中断播放。
    const mediaKey = computed(() => {
        const message = getMessage();
        const { chatId, messageId, localId, type, imageUrl, fileUrl } = message;
        if (!(imageUrl || fileUrl) || !chatStore.canUseMedia(message)) return '';
        return JSON.stringify([chatStore.mediaEpoch, chatId, messageId, localId, type, imageUrl, fileUrl]);
    });
    const canUseMedia = computed(() => !!mediaKey.value);
    const isImage = computed(() => ['image', 'textAndImage'].includes(getMessage().type));

    function release() {
        controller?.abort();
        controller = null;
        if (player.value) {
            player.value.pause();
            player.value.removeAttribute('src');
            player.value.load();
        }
        if (mediaSrc.value.startsWith('blob:')) URL.revokeObjectURL(mediaSrc.value);
        mediaSrc.value = '';
        mediaState.value = 'idle';
    }

    function cancelMedia() {
        release();
        mediaState.value = 'retry';
    }

    function onMediaError(event) {
        if (mediaSrc.value && event.target.getAttribute('src') === mediaSrc.value) cancelMedia();
    }

    async function loadMedia() {
        if (!canUseMedia.value || mediaSrc.value || controller) return;
        const message = getMessage();
        controller = new AbortController();
        const { signal } = controller;
        mediaState.value = 'loading';
        percent.value = null;
        loadedBytes.value = 0;
        try {
            const blob = await chatStore.getMediaBlob(message, {
                signal,
                onProgress(loaded, total) {
                    if (signal.aborted) return;
                    loadedBytes.value = loaded;
                    percent.value = total > 0 ? Math.min(100, Math.floor(loaded * 100 / total)) : null;
                },
            });
            if (!signal.aborted && canUseMedia.value) mediaSrc.value = URL.createObjectURL(blob);
        } catch (error) {
            if (!signal.aborted && canUseMedia.value && error?.name !== 'AbortError' && error?.allowNetwork === true) {
                mediaSrc.value = chatStore.mediaNetworkUrl(message);
            }
        } finally {
            if (!signal.aborted) {
                controller = null;
                // 手动取消或清理中断后必须显式重试，不能由观察器立即发起新请求。
                mediaState.value = mediaSrc.value ? 'ready' : 'retry';
            }
        }
    }

    // 虚拟列表会预挂载上下缓冲区；只观察图片占位本身，不以整行挂载作为可见信号。
    const autoImageKey = () => isImage.value && !chatStore.mainHiddenToTray && mediaKey.value;
    watch([placeholder, autoImageKey], ([target, key], _, onCleanup) => {
        if (!target || !key || !window.IntersectionObserver) return;
        let active = true;
        function stopLoading() {
            if (mediaState.value === 'loading') release();
        }
        const observer = new IntersectionObserver((entries) => {
            if (!active || document.hidden) return;
            if (!entries[entries.length - 1].intersectionRatio) stopLoading();
            else if (mediaState.value === 'idle') loadMedia();
        }, { threshold: 0.001 });
        function observe() {
            observer.disconnect();
            if (document.hidden) stopLoading();
            else observer.observe(target);
        }
        observe();
        document.addEventListener('visibilitychange', observe);
        onCleanup(() => {
            active = false;
            observer.disconnect();
            document.removeEventListener('visibilitychange', observe);
            stopLoading();
        });
    }, { flush: 'post' });

    watch(mediaKey, release, { flush: 'sync' });
    onBeforeUnmount(release);
    return {
        placeholder, player, canUseMedia, isImage, mediaSrc, mediaState, percent, loadedBytes,
        loadMedia, cancelMedia, onMediaError,
    };
}
