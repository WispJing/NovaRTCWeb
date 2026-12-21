// 每个 WebView 独立初始化一次。组件和 Store 仅在 bootstrap 完成后同步获取能力。
import { PlatformError, platformError } from './errors.js';
import { detectRuntime, resolveWsUrl } from './runtime.js';
import { createClipboard } from './shared/clipboard.js';
import { pickFile } from './shared/files.js';

let instance;
let initializing;

async function loadPlatform() {
    const runtime = detectRuntime();
    const { createAdapter } = runtime.host === 'tauri-desktop'
        ? await import('./desktop/index.js')
        : await import('./web/index.js');
    const adapter = await createAdapter(runtime);
    if (adapter.role === 'main') {
        adapter.wsUrl = resolveWsUrl(runtime);
        adapter.files = { pick: pickFile };
        adapter.clipboard = createClipboard();
    }
    adapter.capabilities = Object.freeze({
        nativeWindow: !!adapter.window,
        tray: !!adapter.tray,
        taskbar: !!adapter.taskbar,
        webUpdate: !!adapter.webUpdate,
        screenshot: !!adapter.screenshot,
        recording: !!adapter.audio?.start,
        standaloneMessageWindow: !!adapter.messageWindow?.open,
        standaloneImageWindow: !!adapter.imageWindow?.open,
        localMessageCache: !!adapter.messageCache,
        localMediaCache: !!adapter.mediaCache,
        inbox: !!adapter.inbox,
        outbox: !!adapter.outbox,
        clipboardWrite: !!adapter.clipboard,
    });
    instance = Object.freeze(adapter);
    return instance;
}

export function initPlatform() {
    initializing ??= loadPlatform().catch((error) => { throw platformError(error); });
    return initializing;
}

export function getPlatform() {
    if (!instance) throw new PlatformError('UNAVAILABLE', '平台尚未初始化');
    return instance;
}
