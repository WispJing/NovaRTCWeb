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
import { createMomentsHost, createMomentsClient } from '../shared/moments.js';
import { socialConfig } from '@/config/social.js';

export async function createAdapter(runtime) {
    const win = getCurrentWindow();
    const { role, sessionId } = resolveDesktopWindow(win.label);
    if (role === 'screenshot') return { role, screenshotOverlay: createScreenshotOverlay() };
    const { bridge } = socialConfig();
    const controls = createWindowControls(win, { allowClose: role === 'main' || role === bridge.role });
    if (role === bridge.role) {
        controls.pin = (value) => win.setAlwaysOnTop(value);
        controls.isPinned = () => win.isAlwaysOnTop();
        const key = await callNative(bridge.nativeKey, { sessionId });
        return { role, window: controls, moments: createMomentsClient(key) };
    }
    if (role === 'message-manager') {
        return { role, window: controls, messageWindow: createMessageWindowClient(sessionId) };
    }
    if (role === 'image-viewer') {
        return { role, window: controls, imageWindow: createImageWindowClient(sessionId) };
    }
    // Windows 旧壳不支持按消息 ID 另存，使用主窗内的受控面板。
    const imageWindow = await createImageWindow();
    const mediaCache = runtime.os === 'windows' ? await createMediaCache() : null;
    return {
        role,
        window: controls,
        moments: createMomentsHost((sessionId, close, key) => callNative(bridge.nativeWindow, { sessionId, close, key })),
        ...(runtime.os === 'windows' ? { tray: createTray(), taskbar: createTaskbar() } : {}),
        ...(runtime.os === 'windows' && import.meta.env.PROD ? { webUpdate: createWebUpdate() } : {}),
        audio: createAudio(),
        screenshot: createScreenshot(),
        imageWindow,
        messageWindow: imageWindow && (runtime.os !== 'windows' || mediaCache?.supportsReferences) ? createMessageWindow() : null,
        mediaCache,
        messageCache: createMessageCache(),
        inbox: createInbox((owner) => ({
            run: (operation) => callNative('message_inbox', { owner, operation }, 'IO_ERROR'),
        })),
        outbox: createOutbox(),
    };
}
