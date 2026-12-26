// 宿主探测与连接配置。原生桥不等于桌面窗口，普通网页也不根据 URL 选择子窗口。
import { PlatformError } from './errors.js';
import { socialConfig } from '@/config/social.js';

export function detectRuntime() {
    if (!('__TAURI_INTERNALS__' in window)) return { host: 'web' };

    const system = navigator.userAgentData?.platform || navigator.userAgent;
    if (/Windows/i.test(system)) return { host: 'tauri-desktop', os: 'windows' };
    if (/Mac/i.test(system) && !/iPhone|iPad|iPod/i.test(system)) return { host: 'tauri-desktop', os: 'macos' };
    if (/Linux/i.test(system) && !/Android/i.test(system)) return { host: 'tauri-desktop', os: 'linux' };
    throw new PlatformError('UNSUPPORTED', '当前原生宿主暂不支持桌面功能');
}

// 窗口标签来自原生 API，查询参数只用作该窗口的附加校验，不能改变其角色。
export function resolveDesktopWindow(label) {
    const params = new URLSearchParams(window.location.search);
    const sessions = params.getAll('messageManager');
    const screenshots = params.getAll('screenshot');
    const viewers = params.getAll('imageViewer');
    const { bridge } = socialConfig();
    const moments = params.getAll(bridge.role);
    const count = sessions.length + screenshots.length + viewers.length + moments.length;
    if (label === 'main' && count === 0) return { role: 'main' };
    if (count === 1) {
        if (label === bridge.role && bridge.keyPattern.test(moments[0])) return { role: label, sessionId: moments[0] };
        if (label === 'screenshot' && screenshots[0] === '1') return { role: 'screenshot' };
        const id = label === 'message-manager' ? sessions[0] : label === 'image-viewer' ? viewers[0] : null;
        if (id && /^[a-f0-9]{32}$/.test(id)) return { role: label, sessionId: id };
    }
    throw new PlatformError('PERMISSION_DENIED', '窗口身份与启动参数不匹配');
}

export function resolveWsUrl(runtime) {
    const localDefault = 'ws://localhost:9688/ws';
    const configured = import.meta.env.VITE_WS_URL || localDefault;
    if (configured !== localDefault || import.meta.env.DEV || runtime.host === 'tauri-desktop') return configured;

    // 生产网页经同源 /ws 反代，不依赖访客电脑或对外暴露 IM 端口。
    const { protocol, host } = window.location;
    return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`;
}
