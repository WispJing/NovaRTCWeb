// 将后端返回的 MinIO 直链统一到桌面端配置的可访问地址。
// .env.tauri 的 VITE_FILE_BASE 同时用于请求 URL 规范化与 Tauri CSP 白名单。
const FILE_BASE = import.meta.env.VITE_FILE_BASE || '';

export function normalizeAssetUrl(value) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw || !FILE_BASE) return raw;

    try {
        const url = new URL(raw, FILE_BASE);
        const base = new URL(FILE_BASE);
        if (['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname)) {
            url.protocol = base.protocol;
            url.host = base.host;
        }
        return url.href;
    } catch {
        return raw;
    }
}
