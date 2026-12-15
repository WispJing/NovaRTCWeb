// 主窗口任务栏只接收是否有未读消息，不参与未读数计算。
import { callNative } from './ipc.js';

export function createTaskbar() {
    return {
        setUnread: (hasUnread) => callNative('set_taskbar_unread', { hasUnread }),
    };
}
