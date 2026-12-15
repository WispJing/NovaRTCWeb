// 主窗串行切换截图授权；覆盖层只读冻结图、提交选区或取消。PNG 始终使用原始字节 IPC。
import { PlatformError, platformError } from '../errors.js';
import { callNative, listenAll } from './ipc.js';
import { screenshotBytes } from './screenshotBytes.js';

export function createScreenshot() {
    let desired = null;
    let queue = Promise.resolve();
    let starting = false;

    function setContext(owner, context = null) {
        // 旧编辑器晚于新编辑器卸载时，不能撤销新授权。
        if (!context && desired?.owner !== owner) return Promise.resolve();
        const target = context ? { owner, context } : null;
        desired = target;
        queue = queue.catch(() => {}).then(async () => {
            if (target !== desired) return;
            await callNative('set_screenshot_enabled', { enabled: false, context: null });
            if (target && target === desired) {
                await callNative('set_screenshot_enabled', { enabled: true, context: target.context });
            }
        });
        return queue;
    }

    async function start(context = desired?.context) {
        const target = desired;
        if (!target || context !== target.context) return;
        if (starting || target.reading) throw new PlatformError('BUSY', '截图正在进行中');
        starting = true;
        try {
            await queue;
            if (target === desired) await callNative('start_screenshot');
        } finally {
            starting = false;
        }
    }

    function onResult(owner, receive, report) {
        return listenAll({
            'screenshot-completed': async (payload) => {
                const target = desired;
                if (!target || target.owner !== owner || target.context !== payload?.context || target.reading) return;
                target.reading = true;
                try {
                    const { context } = target;
                    const response = await callNative('take_screenshot', { context }, 'IO_ERROR');
                    // 领取结果期间授权可能已切换，旧图不交给新编辑器。
                    if (target !== desired) return;
                    const file = new File([screenshotBytes(response)], `screenshot-${Date.now()}.png`, { type: 'image/png' });
                    receive({ context, file });
                } catch (error) {
                    if (target === desired) report(platformError(error, 'IO_ERROR'));
                } finally {
                    target.reading = false;
                }
            },
            'screenshot-error': (message) => {
                if (!desired || desired.owner === owner) report(platformError(message));
            },
        });
    }

    return { setContext, start, onResult, takeShortcutError: () => callNative('take_screenshot_shortcut_error') };
}

export function createScreenshotOverlay() {
    return {
        getInfo: () => callNative('screenshot_info'),
        async getImage() {
            const response = await callNative('screenshot_image', undefined, 'IO_ERROR');
            return new Blob([screenshotBytes(response)], { type: 'image/png' });
        },
        ready: () => callNative('screenshot_ready'),
        cancel: (reason) => callNative('cancel_screenshot', { reason }),
        async complete(blob, signal) {
            try {
                const buffer = await blob.arrayBuffer();
                if (signal?.aborted) return;
                if (!buffer.byteLength || buffer.byteLength !== blob.size) throw new PlatformError('IO_ERROR', '截图大小无效');
                // 原生端只接受直接作为请求体传入的 ArrayBuffer，不用 JSON 包装。
                await callNative('complete_screenshot', buffer, 'IO_ERROR');
            } catch (error) {
                throw platformError(error, 'IO_ERROR');
            }
        },
    };
}
