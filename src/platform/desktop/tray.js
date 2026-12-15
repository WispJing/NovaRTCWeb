// 主窗口托盘：只有原生层明确返回 false 才表示没有可用的恢复入口。
import { PlatformError } from '../errors.js';
import { callNative, listenNative } from './ipc.js';

export function createTray() {
    return {
        async hideMain() {
            const hidden = await callNative('hide_main_to_tray');
            if (typeof hidden !== 'boolean') throw new PlatformError('UNAVAILABLE', '托盘状态异常');
            return hidden;
        },
        onRestore: (fn) => listenNative('tray-main-shown', fn, { target: { kind: 'Window', label: 'main' } }),
        setUnread: ({ hasUnread, flash }) => callNative('set_tray_unread', { hasUnread, flash }),
    };
}
