// 本地签名与联网发布使用不同命令。发布端只需要壳的公钥，验签对象始终是原始 payload 字节。
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { releaseId, webVersion } from './web-assets.mjs';
import { createWebZip, maxZipSize } from './web-zip.mjs';
import { publishRelease } from './web-upload.mjs';

function publicKey() {
    const encoded = process.env.NOVARTC_WEB_UPDATE_PUBLIC_KEY;
    const raw = Buffer.from(encoded ?? '', 'base64');
    if (raw.length !== 32 || raw.toString('base64') !== encoded) {
        throw new Error('NOVARTC_WEB_UPDATE_PUBLIC_KEY 必须是 32 字节 Ed25519 公钥的标准 Base64');
    }
    // SubjectPublicKeyInfo 的固定前缀（Ed25519 OID 1.3.101.112），壳只存后面的裸公钥。
    const key = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]);
    return createPublicKey({ key, type: 'spki', format: 'der' });
}

async function signingKey(trustedKey) {
    const file = process.env.NOVARTC_WEB_SIGNING_KEY_FILE;
    if (!file || !path.isAbsolute(file)) throw new Error('请设置 NOVARTC_WEB_SIGNING_KEY_FILE 的绝对路径');
    const resolved = await realpath(file);
    const relative = path.relative(await realpath('.'), resolved);
    if (!path.isAbsolute(relative) && !relative.startsWith(`..${path.sep}`)) {
        throw new Error('请将签名私钥保存在仓库外');
    }
    const key = createPrivateKey(await readFile(resolved));
    if (key.asymmetricKeyType !== 'ed25519' || !createPublicKey(key).equals(trustedKey)) {
        throw new Error('签名私钥与壳的 Ed25519 公钥不匹配');
    }
    return key;
}

function checkRange(min, max) {
    // 发布工具只接受稳定版 X.Y.Z；按数值分段比较而非字符串比较。
    const parse = (version) => {
        if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)
            || !version.split('.').map(Number).every(Number.isSafeInteger)) {
            throw new Error('壳版本必须是 X.Y.Z 格式的稳定版本');
        }
        return version.split('.').map(Number);
    };
    const lower = parse(min);
    const upper = parse(max);
    const diff = lower.findIndex((value, i) => value !== upper[i]);
    if (diff < 0 || lower[diff] > upper[diff]) throw new Error('最低壳版本必须小于排他上限');
}

function readManifest(bytes, config, local = false) {
    const { keyId, payload, signature } = JSON.parse(bytes.toString('utf8'));
    // 外层不在签名范围内；避免重复键、额外字段等被客户端拒绝的改动随本地产物上线。
    if (local && !bytes.equals(Buffer.from(JSON.stringify({ keyId, payload, signature })))) {
        throw new Error('本地清单封装已被改写，请使用签名作业的原始产物');
    }
    const raw = Buffer.from(payload, 'base64');
    const sig = Buffer.from(signature, 'base64');
    if (keyId !== config.keyId || raw.toString('base64') !== payload || sig.toString('base64') !== signature
        || sig.length !== 64 || !verify(null, raw, config.key, sig)) throw new Error('清单验签失败');
    const data = JSON.parse(raw.toString('utf8'));
    if (data.schemaVersion !== 1 || data.appId !== config.appId || data.platform !== 'windows'
        || data.channel !== 'stable' || !Number.isSafeInteger(data.releaseId) || data.releaseId <= 0
        || data.url !== `${config.base}releases/${data.releaseId}/web.zip`) {
        throw new Error('清单与发布渠道、序号或下载地址不匹配');
    }
    return data;
}

async function packageRelease(config) {
    const minShellVersion = process.env.NOVARTC_WEB_MIN_SHELL_VERSION ?? '0.1.0';
    const maxShellVersionExclusive = process.env.NOVARTC_WEB_MAX_SHELL_VERSION_EXCLUSIVE ?? '0.2.0';
    checkRange(minShellVersion, maxShellVersionExclusive);
    const { build } = await import('vite');
    await build({ mode: 'tauri' });
    const version = await webVersion();
    const zip = await createWebZip('dist', version, config.id);
    const payload = Buffer.from(JSON.stringify({
        schemaVersion: 1,
        appId: config.appId,
        platform: 'windows',
        channel: 'stable',
        releaseId: config.id,
        webVersion: version,
        minShellVersion,
        maxShellVersionExclusive,
        url: `${config.base}releases/${config.id}/web.zip`,
        size: zip.length,
        sha256: createHash('sha256').update(zip).digest('hex'),
        publishedAt: new Date().toISOString(),
        description: process.env.NOVARTC_WEB_DESCRIPTION ?? '',
    }));
    const key = await signingKey(config.key);
    const manifest = Buffer.from(JSON.stringify({
        keyId: config.keyId,
        payload: payload.toString('base64'),
        signature: sign(null, payload, key).toString('base64'),
    }));
    if (manifest.length > config.maxManifestSize) throw new Error('清单超过 64 KiB');
    const data = readManifest(manifest, config, true);
    await mkdir(path.dirname(config.dir), { recursive: true });
    await mkdir(config.dir);
    await writeFile(path.join(config.dir, 'web.zip'), zip, { flag: 'wx' });
    await writeFile(path.join(config.dir, 'latest.json'), manifest, { flag: 'wx' });
    console.log(`已生成 ${config.dir}，未上传。${data.size} 字节，SHA-256：${data.sha256}`);
}

async function loadArtifact(file, maxSize) {
    const info = await stat(file);
    if (!info.isFile() || !info.size || info.size > maxSize) throw new Error(`无效发布文件：${file}`);
    const bytes = await readFile(file);
    if (bytes.length !== info.size) throw new Error(`读取时文件发生变化：${file}`);
    return bytes;
}

async function main() {
    const base = process.env.NOVARTC_WEB_UPDATE_BASE_URL;
    const url = URL.parse(base);
    if (!url || url.protocol !== 'https:' || url.username || url.password || !url.pathname.endsWith('/windows/stable/')
        || `${url.origin}${url.pathname}` !== base) {
        throw new Error('NOVARTC_WEB_UPDATE_BASE_URL 必须是以 /windows/stable/ 结尾的规范 HTTPS 地址');
    }
    const id = releaseId(true);
    const config = {
        id, base, dir: path.join('web-releases', String(id)), key: publicKey(),
        keyId: 'web-release-01', appId: 'io.github.xiaotang.novartc.web', maxManifestSize: 64 * 1024,
    };
    if (process.argv[2] === 'package') return packageRelease(config);
    if (process.argv[2] !== 'publish') throw new Error('请选择 package 或 publish');
    const manifest = await loadArtifact(path.join(config.dir, 'latest.json'), config.maxManifestSize);
    const data = readManifest(manifest, config, true);
    const zip = await loadArtifact(path.join(config.dir, 'web.zip'), maxZipSize);
    if (data.releaseId !== id || data.size !== zip.length || data.sha256 !== createHash('sha256').update(zip).digest('hex')) {
        throw new Error('本地发布序号、ZIP 大小或摘要不匹配');
    }
    await publishRelease(config, data, zip, manifest, (bytes) => readManifest(bytes, config));
}

main().catch((error) => {
    console.error(`前端资源发布工具：${error.message}`);
    process.exitCode = 1;
});
