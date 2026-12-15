// 当前窗口控制：只暴露已授权的操作，消息管理子窗必须通过会话桥关闭。
import { platformError } from '../errors.js';

function rejectWindowError(cause) {
    throw platformError(cause);
}

export function createWindowControls(win, { allowClose }) {
    async function onMaximizedChange(onChange) {
        let revision = 0;
        let unlisten;
        async function refresh() {
            const current = ++revision;
            const value = await win.isMaximized();
            // 连续缩放时只接收最后一次查询，卸载后丢弃在途结果。
            if (current === revision && unlisten) onChange(value);
        }
        async function stop() {
            const release = unlisten;
            unlisten = null;
            await release?.();
        }
        try {
            // 先监听再读初值，避免两者之间漏掉最大化事件。
            unlisten = await win.onResized(() => {
                refresh().catch((error) => console.warn('[Window] 同步最大化状态失败', platformError(error)));
            });
            await refresh();
            return stop;
        } catch (error) {
            await stop().catch((cause) => console.warn('[Window] 释放缩放监听失败', cause));
            throw platformError(error);
        }
    }

    return {
        dragRegion: { 'data-tauri-drag-region': '' },
        minimize: () => win.minimize().catch(rejectWindowError),
        toggleMaximize: () => win.toggleMaximize().catch(rejectWindowError),
        ...(allowClose && { close: () => win.close().catch(rejectWindowError) }),
        onMaximizedChange,
    };
}
