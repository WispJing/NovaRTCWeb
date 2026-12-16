// Tauri 内置版与独立包共用同一份文件索引。索引自身不计入 files，但必须进入 ZIP。
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export function releaseId(required, value = required ? '' : '0') {
    if (!/^(0|[1-9]\d*)$/.test(value) || !Number.isSafeInteger(Number(value)) || (required && value === '0')) {
        throw new Error(`NOVARTC_WEB_RELEASE_ID 必须是${required ? '正' : '非负'}安全整数`);
    }
    return Number(value);
}

export async function webVersion() {
    // 一键发布在进程内注入候选版本；构建和签名使用同一值，部署成功前不改源码。
    const version = process.env.NOVARTC_WEB_BUILD_VERSION ?? JSON.parse(await readFile('package.json', 'utf8')).version;
    const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\w.-]+))?(?:\+([\w.-]+))?$/;
    const match = typeof version === 'string' && semver.exec(version);
    if (!match || version.includes('_') || match.slice(1, 4).some((n) => !Number.isSafeInteger(Number(n)))
        || match[4]?.split('.').some((s) => !s || /^0\d+$/.test(s)) || match[5]?.split('.').includes('')) {
        throw new Error('package.json 的 version 必须为合法 SemVer');
    }
    return version;
}

export async function listAssets(dir) {
    const files = [];
    const names = new Set();
    async function visit(prefix) {
        for (const entry of await readdir(path.join(dir, prefix), { withFileTypes: true })) {
            const name = prefix + entry.name;
            const canonical = name.normalize('NFC').toLowerCase();
            if (/[\\:?#%\p{Cc}]/u.test(entry.name) || /[. ]$/.test(entry.name) || names.has(canonical)
                || Buffer.byteLength(name) > 65535 || (!entry.isDirectory() && !entry.isFile())) {
                throw new Error(`资源路径非法、重名或不是普通文件/目录：${name}`);
            }
            names.add(canonical);
            if (entry.isDirectory()) await visit(`${name}/`);
            else files.push(name);
        }
    }
    await visit('');
    if (!files.includes('index.html')) throw new Error('缺少根目录 index.html');
    return files.sort();
}

export async function writeWebVersion(dir, baseline) {
    const files = await listAssets(dir);
    if (files.some((name) => name.toLowerCase() === 'web-version.json')) {
        throw new Error('web-version.json 为构建保留文件，不能来自 public 或其他插件');
    }
    const metadata = { webVersion: await webVersion(), releaseId: releaseId(false, baseline), files };
    await writeFile(path.join(dir, 'web-version.json'), JSON.stringify(metadata), { flag: 'wx' });
}
