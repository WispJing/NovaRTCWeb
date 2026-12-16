// 主窗口生命周期内只确认一次首屏；登录与退出不重置更新状态，也不等待业务连接。
import { nextTick, onBeforeUnmount, onErrorCaptured, onMounted, reactive } from 'vue';
import { useRouter } from 'vue-router';
import { Notification } from 'animal-island-vue';

export function useWebUpdate(updater) {
    const router = useRouter();
    const state = reactive({ status: null, confirmed: false, checking: false, refresh, check: () => check(true) });
    let disposed = false;
    let renderFailed = false;
    let retryTimer;
    let inFlight;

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
            if (state.confirmed && status.enabled) void check();
        } catch (error) {
            console.warn('[WebUpdate] 无法确认首屏', error.code);
        }
    });
    onBeforeUnmount(() => {
        disposed = true;
        clearTimeout(retryTimer);
    });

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
        if (disposed || !state.confirmed || !state.status?.enabled) return;
        if (inFlight) return inFlight;
        clearTimeout(retryTimer);
        state.checking = true;
        inFlight = updater.check().then((status) => {
            if (disposed) return;
            state.status = status;
            if (status.pending) {
                Notification.success({
                    message: '新版本已准备就绪，重启后生效',
                    description: `完全退出并重新打开 NovaRTC 即可使用界面版本 ${status.pending.webVersion}。`,
                    position: 'topRight',
                });
            } else if (manual && status.enabled) {
                // 回滚后线上可能仍是已拒绝的坏包，不能宣称本地就是线上最新版。
                Notification.success({ message: '暂无可用的界面更新', position: 'topRight' });
            }
        }).catch((error) => {
            if (disposed) return;
            const delay = [10000, 30000][attempt];
            if (error.code === 'NETWORK' && delay) {
                retryTimer = setTimeout(() => check(false, attempt + 1), delay);
            }
            if (manual) Notification.error({ message: '检查更新失败，请稍后重试', position: 'topRight' });
        }).finally(() => {
            inFlight = null;
            state.checking = false;
        });
        return inFlight;
    }

    return state;
}
