// 消息只传文件代理路径；展示时由当前客户端决定访问地址，Web 未配置时使用同源 /api。
const FILE_BASE = import.meta.env.VITE_FILE_BASE || '';
const OBJECT_PREFIX = '/api/file/object/';

// 兼容历史代理绝对地址和旧 MinIO 直链。第三方头像、blob:、data: 等保持原样。
export function toAssetPath(value) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return '';

    try {
        const url = new URL(raw, FILE_BASE || window.location.origin);
        if (!['http:', 'https:'].includes(url.protocol)) return raw;
        if (url.pathname.startsWith('/novartc/')) {
            url.pathname = OBJECT_PREFIX + url.pathname.slice(1);
        }
        if (!url.pathname.startsWith(OBJECT_PREFIX)) return raw;
        return url.pathname + url.search + url.hash;
    } catch {
        return raw;
    }
}

export function normalizeAssetUrl(value) {
    const path = toAssetPath(value);
    if (!FILE_BASE || !path.startsWith(OBJECT_PREFIX)) return path;
    return new URL(path, FILE_BASE).href;
}
