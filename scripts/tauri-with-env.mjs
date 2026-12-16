// 为 Tauri CLI 注入桌面端公开更新配置，并按服务地址动态补齐 CSP。
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { updateEnv } from './web-update-env.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tauriConfigPath = path.join(projectRoot, 'src-tauri', 'tauri.conf.json');

function originFrom(value, key) {
    if (!value) return '';
    try {
        const url = new URL(value);
        if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) throw new Error('仅支持 HTTP(S)/WS(S)');
        return url.origin;
    } catch (error) {
        throw new Error(`${key} 无效：${error.message}`);
    }
}

function appendCspOrigins(csp, originsByDirective) {
    const directives = csp.split(';').map((part) => part.trim()).filter(Boolean);
    for (const [name, origins] of Object.entries(originsByDirective)) {
        const index = directives.findIndex((part) => part.startsWith(`${name} `));
        if (index >= 0) {
            const sources = new Set([...directives[index].split(' '), ...origins.filter(Boolean)]);
            directives[index] = [...sources].join(' ');
        }
    }
    return `${directives.join('; ')};`;
}

let originsByDirective;
let childEnv;
try {
    childEnv = { ...process.env, ...updateEnv(projectRoot) };
    // 和前端使用同一套 tauri 环境变量优先级，避免本地覆盖地址后 CSP 仍放行旧主机。
    const env = loadEnv('tauri', projectRoot);
    const fileOrigin = originFrom(env.VITE_FILE_BASE, 'VITE_FILE_BASE');
    if (!fileOrigin) throw new Error('请在 .env.tauri 配置 VITE_FILE_BASE');
    const apiOrigin = originFrom(env.VITE_API_BASE, 'VITE_API_BASE');
    const wsOrigin = originFrom(env.VITE_WS_URL, 'VITE_WS_URL');
    originsByDirective = {
        'img-src': [fileOrigin],
        'media-src': [fileOrigin],
        'connect-src': [apiOrigin, wsOrigin, fileOrigin],
    };
} catch (error) {
    console.error(error.message);
    process.exit(1);
}

const tauriConfig = JSON.parse(await readFile(tauriConfigPath, 'utf8'));
const csp = tauriConfig.app?.security?.csp;
if (typeof csp !== 'string') {
    console.error('tauri.conf.json 中未找到 app.security.csp 字符串配置');
    process.exit(1);
}

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'novartc-tauri-'));
const overlayPath = path.join(tempDir, 'tauri.env.conf.json');
await writeFile(overlayPath, JSON.stringify({
    app: { security: { csp: appendCspOrigins(csp, originsByDirective) } },
}), 'utf8');

const cliPath = path.join(projectRoot, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
const child = spawn(process.execPath, [cliPath, ...process.argv.slice(2), '--config', overlayPath], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: childEnv,
});

child.on('error', async (error) => {
    console.error(`无法启动 Tauri CLI：${error.message}`);
    await rm(tempDir, { recursive: true, force: true });
    process.exit(1);
});
child.on('exit', async (code, signal) => {
    await rm(tempDir, { recursive: true, force: true });
    process.exit(signal ? 1 : (code ?? 1));
});
