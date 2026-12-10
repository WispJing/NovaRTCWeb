// 将后端返回的资源地址统一到当前客户端可访问的后端地址。
// 后端已把 MinIO 直链替换成本端 7000 端口的 /api/file/object 代理（见后端 MinioUrlResolver），
// 因此这里只需兜住遗留的 localhost/127.0.0.1 直链；.env.tauri 的 VITE_FILE_BASE
// 同时用于 URL 规范化与 Tauri CSP 白名单。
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
