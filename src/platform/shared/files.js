// 双端共用系统文件选择器。取消不是上传失败，所有结束路径均释放 DOM、监听和兜底计时器。
import { platformError } from '../errors.js';

export function pickFile(accept, signal) {
    if (signal?.aborted) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept || '';
        input.hidden = true;
        let timer;
        function cleanup() {
            clearTimeout(timer);
            window.removeEventListener('focus', onFocus);
            signal?.removeEventListener('abort', finish);
            input.onchange = input.oncancel = null;
            input.remove();
        }
        function finish() {
            const file = signal?.aborted ? null : input.files?.[0] || null;
            cleanup();
            resolve(file);
        }
        function onFocus() {
            // 不支持 cancel 事件的浏览器可能先恢复焦点，再派发 change。
            timer = setTimeout(finish, 500);
        }
        signal?.addEventListener('abort', finish, { once: true });
        input.onchange = input.oncancel = finish;
        // 某些旧 WebView 提供 oncancel 属性，却不会在关闭文件对话框时派发事件。
        window.addEventListener('focus', onFocus, { once: true });
        try {
            document.body.appendChild(input);
            input.click();
        } catch (error) {
            cleanup();
            reject(platformError(error, 'IO_ERROR'));
        }
    });
}
