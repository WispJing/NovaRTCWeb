// 主窗口生命周期内只确认一次首屏；登录与退出不重置更新状态，也不等待业务连接。
import { computed, nextTick, onBeforeUnmount, onErrorCaptured, onMounted, reactive, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Notification } from 'animal-island-vue';

export function useWebUpdate(updater) {
    const router = useRouter();
    const guards = reactive(new Set());
    const state = reactive({
        status: null, confirmed: false, checking: false, restarting: false, dialogOpen: false,
        refresh, check: () => check(true), showPending: () => notifyPending(true), restart,
        guard(reason) {
            guards.add(reason);
            onBeforeUnmount(() => guards.delete(reason));
        },
        blockedReason: computed(() => {
            for (const reason of guards) {
                const message = reason();
                if (message) return message;
            }
            return '';
        }),
    });
    let disposed = false;
    let renderFailed = false;
    const pollDelay = 5 * 60 * 1000;
    let checkTimer;
    let lastCheckAt = 0;
    let notifiedReleaseId;
    let inFlight;

    watch(() => state.blockedReason, (reason) => {
        if (!reason) notifyPending();
    });

    onErrorCaptured(() => {
        // 生产版 Vue 可能捕获子组件的渲染异常后继续挂载外壳，不得因此确认坏包。
        renderFailed = true;
    });
    onMounted(async () => {
        await nextTick();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const route = router.currentRoute.value;
        if (disposed || renderFailed || !['login', 'home'].includes(route.name)) return;
        // 路由已解析不代表页面真的挂载，空节点或占位注释也不能通过首屏确认。
        const page = route.matched.at(-1)?.instances.default?.$el;
        if (!page?.isConnected || !page.childElementCount || !page.getClientRects().length) return;
        try {
            const status = await updater.ready();
            if (disposed) return;
            state.status = status;
            state.confirmed = !status.trial;
            if (!state.confirmed || !status.enabled) return;
            if (status.activated) {
                Notification.success({
                    message: '界面更新成功',
                    description: `正在使用界面版本 ${status.webVersion} · #${status.releaseId}。`,
                    position: 'topRight',
                });
            }
            window.addEventListener('focus', onForeground);
            document.addEventListener('visibilitychange', onForeground);
            window.addEventListener('online', onOnline);
            void check();
        } catch (error) {
            console.warn('[WebUpdate] 无法确认首屏', error.code);
        }
    });
    onBeforeUnmount(() => {
        disposed = true;
        clearTimeout(checkTimer);
        window.removeEventListener('focus', onForeground);
        document.removeEventListener('visibilitychange', onForeground);
        window.removeEventListener('online', onOnline);
    });

    function notifyPending(manual = false) {
        const pending = state.status?.pending;
        // 托盘或后台下载完成时先保留提示，避免用户切回来时通知已经消失。
        if (disposed || !state.confirmed || !state.status?.enabled || !pending || state.restarting) return;
        if (!manual && (pending.releaseId === notifiedReleaseId || document.hidden || !document.hasFocus() || state.blockedReason)) return;
        notifiedReleaseId = pending.releaseId;
        state.dialogOpen = true;
    }

    async function restart() {
        const pending = state.status?.pending;
        if (disposed || !state.dialogOpen || !state.confirmed || !pending || !state.status.canRestart
            || state.checking || state.restarting || state.blockedReason) return;
        state.restarting = true;
        try {
            await updater.restart(pending.releaseId);
        } catch (error) {
            if (disposed) return;
            state.restarting = false;
            Notification.error({
                message: '未能重启更新',
                description: error.code === 'OTHER_INSTANCE' ? '请先退出其他 NovaRTC 实例，再重试。' : '请稍后重试，或完全退出后重新打开 NovaRTC。',
                position: 'topRight',
            });
            await refresh();
        }
    }

    function onForeground() {
        if (document.hidden) return;
        notifyPending();
        // 切换窗口和恢复可见可能连续触发，避免频繁请求清单。
        if (Date.now() - lastCheckAt >= 60000) void check();
    }

    function onOnline() {
        void check();
    }

    async function refresh() {
        const previous = state.status;
        try {
            const status = await updater.status();
            // 设置页读取期间可能已完成确认或下载，不能用旧快照覆盖新状态。
            if (!disposed && state.status === previous) state.status = status;
        } catch (error) {
            console.warn('[WebUpdate] 无法读取版本', error.code);
        }
    }

    function check(manual = false, attempt = 0) {
        if (disposed || state.restarting || !state.confirmed || !state.status?.enabled) return;
        // 用户查看日志期间保持待更新版本不变，避免确认时悄悄换成另一个包。
        if (state.dialogOpen) {
            clearTimeout(checkTimer);
            checkTimer = setTimeout(() => check(), pollDelay);
            return;
        }
        if (inFlight) return inFlight;
        clearTimeout(checkTimer);
        lastCheckAt = Date.now();
        let retryDelay;
        state.checking = true;
        inFlight = updater.check().then((status) => {
            if (disposed) return;
            state.status = status;
            if (status.pending) {
                notifyPending(manual);
            } else if (manual && status.enabled) {
                // 回滚后线上可能仍是已拒绝的坏包，不能宣称本地就是线上最新版。
                Notification.success({ message: '暂无可用的界面更新', position: 'topRight' });
            }
        }).catch((error) => {
            if (disposed) return;
            if (error.code === 'NETWORK') retryDelay = [10000, 30000][attempt];
            if (manual) Notification.error({ message: '检查更新失败，请稍后重试', position: 'topRight' });
        }).finally(() => {
            inFlight = null;
            state.checking = false;
            // 只保留一个下一次检查任务，网络退避结束后恢复常规轮询。
            if (!disposed && state.status?.enabled) {
                checkTimer = setTimeout(() => check(false, retryDelay ? attempt + 1 : 0), retryDelay ?? pollDelay);
            }
        });
        return inFlight;
    }

    return state;
}
