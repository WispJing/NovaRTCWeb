// 运行环境判断：区分 Tauri 桌面壳与纯浏览器
// 桌面端才有截图/录音等插件能力；Web 端对应入口提示「仅桌面端支持」

// Tauri 2 注入的全局对象存在即为桌面端
export function isTauri() {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isWindowsTauri() {
    return isTauri() && /Windows/i.test(window.navigator.userAgent);
}
