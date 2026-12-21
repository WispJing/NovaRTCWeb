// 每个 WebView 只组装其窗口所需的接口。实际授权仍由原生命令及 capability 校验。
import { getCurrentWindow } from '@tauri-apps/api/window';
import { resolveDesktopWindow } from '../runtime.js';
import { createInbox } from '../shared/inbox.js';
import { callNative } from './ipc.js';
import { createAudio } from './audio.js';
import { createImageWindow, createImageWindowClient } from './imageWindow.js';
import { createMediaCache } from './mediaCache.js';
import { createMessageCache } from './messageCache.js';
import { createOutbox } from './outbox.js';
import { createMessageWindow, createMessageWindowClient } from './messageWindow.js';
import { createScreenshot, createScreenshotOverlay } from './screenshot.js';
import { createTaskbar } from './taskbar.js';
import { createTray } from './tray.js';
import { createWebUpdate } from './webUpdate.js';
import { createWindowControls } from './window.js';

export async function createAdapter(runtime) {
    const win = getCurrentWindow();
    const { role, sessionId } = resolveDesktopWindow(win.label);
    if (role === 'screenshot') return { role, screenshotOverlay: createScreenshotOverlay() };
    const controls = createWindowControls(win, { allowClose: role === 'main' });
    if (role === 'message-manager') {
        return { role, window: controls, messageWindow: createMessageWindowClient(sessionId) };
    }
    if (role === 'image-viewer') {
        return { role, window: controls, imageWindow: createImageWindowClient(sessionId) };
    }
    // 两个独立窗口的按需取图命令随同一版壳发布，旧壳一律用主窗内的受控视图。
    const imageWindow = await createImageWindow();
    return {
        role,
        window: controls,
        ...(runtime.os === 'windows' ? { tray: createTray(), taskbar: createTaskbar() } : {}),
        ...(runtime.os === 'windows' && import.meta.env.PROD ? { webUpdate: createWebUpdate() } : {}),
        audio: createAudio(),
        screenshot: createScreenshot(),
        imageWindow,
        messageWindow: imageWindow ? createMessageWindow() : null,
        mediaCache: runtime.os === 'windows' ? await createMediaCache() : null,
        messageCache: createMessageCache(),
        inbox: createInbox((owner) => ({
            run: (operation) => callNative('message_inbox', { owner, operation }, 'IO_ERROR'),
        })),
        outbox: createOutbox(),
    };
}
