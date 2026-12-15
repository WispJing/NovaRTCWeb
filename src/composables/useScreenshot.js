// 截图按钮与全局快捷键共用当前编辑器授权；只向仍有效的会话草稿添加图片。
import { onBeforeUnmount, onMounted, watch } from 'vue';
import { Notification } from 'animal-island-vue';
import { getPlatform } from '@/platform/index.js';
import { useChatStore } from '@/stores/chat.js';
import { pendingFeature } from '@/utils/pending.js';
import { getToken } from '@/utils/storage.js';

export function useScreenshot({ props, userStore, busy, recording, previewOpen, addDraftImage }) {
    const { capabilities, screenshot } = getPlatform();
    const chatStore = useChatStore();
    const owner = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let revision = 0;
    let context = null;
    let disposed = false;
    let stopWatch;
    let unsubscribe;

    function showError(error) {
        if (disposed) return;
        Notification.error({
            message: '截图失败',
            description: error?.message || String(error || '请重试'),
            position: 'topRight',
        });
    }

    function enabled() {
        return !disposed && !!props.chatId && props.chatId === chatStore.currentChatId
            && !props.disabled && !busy.value && !recording.value
            && !previewOpen.value && !!userStore.userId && !!userStore.token && userStore.token === getToken();
    }

    function syncContext() {
        const next = enabled() ? `${owner}:${++revision}` : null;
        context = next;
        screenshot.setContext(owner, next).catch((error) => {
            if (next === context) showError(error);
        });
    }

    function receive(result) {
        if (result.context === context && enabled()) addDraftImage(result.file);
    }

    onMounted(async () => {
        if (!capabilities.screenshot) return;
        try {
            const stop = await screenshot.onResult(owner, receive, showError);
            if (disposed) return stop();
            unsubscribe = stop;
            // 监听就绪后才允许原生快捷键启动，避免结果无人领取。
            stopWatch = watch(
                [() => chatStore.currentChatId, () => props.chatId, () => props.disabled,
                    () => userStore.token, () => userStore.userId, busy, recording, previewOpen],
                syncContext,
                { immediate: true, flush: 'sync' },
            );
            // 快捷键诊断失败不影响按钮和结果订阅。
            screenshot.takeShortcutError().then((error) => {
                if (error) showError(error);
            }).catch(showError);
        } catch (error) {
            unsubscribe?.();
            unsubscribe = null;
            showError(error);
        }
    });

    onBeforeUnmount(() => {
        disposed = true;
        stopWatch?.();
        unsubscribe?.();
        unsubscribe = null;
        context = null;
        screenshot?.setContext(owner, null).catch(() => {});
    });

    async function screenshotTool() {
        if (props.disabled || busy.value) return;
        if (!capabilities.screenshot) return pendingFeature('截图（仅桌面端支持）');
        const current = context;
        if (!current || !enabled()) return;
        try {
            await screenshot.start(current);
        } catch (error) {
            if (current === context) showError(error);
        }
    }

    return { screenshotTool };
}
