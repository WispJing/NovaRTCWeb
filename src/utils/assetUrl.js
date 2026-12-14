// 消息只传文件代理路径；展示时由当前客户端决定访问地址，Web 未配置时使用同源 /api。
function resolveAsset(value, forDisplay) {
    const fileBase = import.meta.env.VITE_FILE_BASE || '';
    const objectPrefix = '/api/file/object/';

    // 兼容历史代理绝对地址和旧 MinIO 直链。第三方头像、blob:、data: 等保持原样。
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return '';

    try {
        const url = new URL(raw, fileBase || window.location.origin);
        if (!['http:', 'https:'].includes(url.protocol)) return raw;
        if (url.pathname.startsWith('/novartc/')) {
            url.pathname = objectPrefix + url.pathname.slice(1);
        }
        if (!url.pathname.startsWith(objectPrefix)) return raw;
        const path = url.pathname + url.search + url.hash;
        return forDisplay && fileBase ? new URL(path, fileBase).href : path;
    } catch {
        return raw;
    }
}

export function toAssetPath(value) {
    return resolveAsset(value, false);
}

export function normalizeAssetUrl(value) {
    return resolveAsset(value, true);
}
