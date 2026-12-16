// 原生壳与发布工具共享公开配置。仅取白名单字段，私钥和上传凭据不能从 dotenv 加载。
import { loadEnv } from 'vite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isIPv4 } from 'node:net';
import { releaseId } from './web-assets.mjs';

export function updateEnv(root, required = false, auto = false) {
    const env = loadEnv('tauri', root, 'NOVARTC_WEB_');
    const base = env.NOVARTC_WEB_UPDATE_BASE_URL ?? '';
    const encoded = env.NOVARTC_WEB_UPDATE_PUBLIC_KEY ?? '';
    if (required || base || encoded) {
        const url = URL.parse(base);
        // HTTP 仅限显式指定的 RFC 1918 IPv4，不接受域名、回环或链路本地地址。
        const lan = url?.protocol === 'http:' && isIPv4(url.hostname)
            && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname);
        if (!url || (!lan && url.protocol !== 'https:') || url.username || url.password || !url.pathname.endsWith('/windows/stable/')
            || `${url.origin}${url.pathname}` !== base) {
            throw new Error('更新地址必须以 /windows/stable/ 结尾，仅允许 HTTPS 或私网 IPv4 HTTP');
        }
        const raw = Buffer.from(encoded, 'base64');
        if (raw.length !== 32 || raw.toString('base64') !== encoded) {
            throw new Error('NOVARTC_WEB_UPDATE_PUBLIC_KEY 必须是 32 字节 Ed25519 公钥的标准 Base64');
        }
    }
    // 自动发布成功后将基准与前端版本一起保存。手动部署仍严格使用指定的产物序号。
    const configured = releaseId(required && !auto, env.NOVARTC_WEB_RELEASE_ID);
    const recorded = required && !auto ? 0 : releaseId(false,
        String(JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).webReleaseId ?? 0));
    return {
        NOVARTC_WEB_UPDATE_BASE_URL: base,
        NOVARTC_WEB_UPDATE_PUBLIC_KEY: encoded,
        NOVARTC_WEB_RELEASE_ID: String(Math.max(configured, recorded)),
    };
}
