// 将后端返回的资源地址统一到当前客户端可访问的后端地址。
// 后端已把 MinIO 直链替换成本端 /api/file/object 代理（见后端 MinioUrlResolver），
// 这里兜住两类遗留值，避免旧数据（或后端尚未重写）拼出无法访问的地址：
//   1) 旧 MinIO 直链路径 /novartc/{key}（如 http://localhost:9002/novartc/image/x.png）：
//      域名、端口、路径三重失效，统一重写成 FILE_BASE 下的代理路径；
//   2) 仍指向回环 localhost/127.0.0.1/0.0.0.0 的地址，仅重定向域名、路径保留。
// .env.tauri 的 VITE_FILE_BASE 同时用于 URL 规范化与 Tauri CSP 白名单。
const FILE_BASE = import.meta.env.VITE_FILE_BASE || '';

export function normalizeAssetUrl(value) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw || !FILE_BASE) return raw;

    try {
        const url = new URL(raw, FILE_BASE);
        const base = new URL(FILE_BASE);

        // 旧 MinIO 直链路径 /novartc/{key} → 代理路径，并切到文件基址（域名含端口）
        const legacy = url.pathname.match(/^\/(novartc)\/(.+)$/);
        if (legacy) {
            url.pathname = `/api/file/object/${legacy[1]}/${legacy[2]}`;
            url.protocol = base.protocol;
            url.host = base.host;
        } else if (['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname)) {
            url.protocol = base.protocol;
            url.host = base.host;
        }
        return url.href;
    } catch {
        return raw;
    }
}
