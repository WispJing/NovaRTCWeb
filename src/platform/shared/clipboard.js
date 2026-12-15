// 浏览器和桌面 WebView 复用同一异步剪贴板，能力存在不代表用户已授权。
import { platformError } from '../errors.js';

export function createClipboard() {
    let clipboard;
    try {
        clipboard = navigator.clipboard;
        if (typeof clipboard?.writeText !== 'function') return null;
    } catch {
        // 部分受限浏览器读取能力本身就会报错，不能因此阻断主窗口启动。
        return null;
    }
    return {
        async writeText(text) {
            try {
                await clipboard.writeText(text);
            } catch (error) {
                throw platformError(error, 'IO_ERROR');
            }
        },
    };
}
