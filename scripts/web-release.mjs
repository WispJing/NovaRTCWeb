// 本地签名与联网发布使用不同命令。发布端只需要壳的公钥，验签对象始终是原始 payload 字节。
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from 'vite';
import { resolveKeyPath } from './web-key-path.mjs';
import { webVersion } from './web-assets.mjs';
import { updateEnv } from './web-update-env.mjs';
import { createWebZip, maxZipSize } from './web-zip.mjs';
import { publishRelease } from './web-upload.mjs';
import { deployRelease, withDeployLock } from './web-deploy.mjs';
import { commitPackage, planRelease, releaseOptions } from './web-auto-release.mjs';

function publicKey(encoded) {
    const raw = Buffer.from(encoded, 'base64');
    // SubjectPublicKeyInfo 的固定前缀（Ed25519 OID 1.3.101.112），壳只存后面的裸公钥。
    const key = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]);
    return createPublicKey({ key, type: 'spki', format: 'der' });
}

async function signingKey(trustedKey) {
    // 仅在签名时读取路径，不将其加入原生壳共享的公开配置。
    const file = loadEnv('tauri', process.cwd(), 'NOVARTC_WEB_SIGNING_KEY_FILE').NOVARTC_WEB_SIGNING_KEY_FILE;
    if (!file) throw new Error('请在 .env.tauri 或环境变量中设置 NOVARTC_WEB_SIGNING_KEY_FILE');
    const resolved = await resolveKeyPath(path.resolve(file));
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
    const relative = `releases/${data.releaseId}/web.zip`;
    if (data.schemaVersion !== 1 || data.appId !== config.appId || data.platform !== 'windows'
        || data.channel !== 'stable' || !Number.isSafeInteger(data.releaseId) || data.releaseId <= 0
        || (data.url !== relative && data.url !== config.base + relative)) {
        throw new Error('清单与发布渠道、序号或下载地址不匹配');
    }
    return { ...data, url: config.base + relative };
}

async function packageRelease(config, description = process.env.NOVARTC_WEB_DESCRIPTION ?? '') {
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
        url: `releases/${config.id}/web.zip`,
        size: zip.length,
        sha256: createHash('sha256').update(zip).digest('hex'),
        publishedAt: new Date().toISOString(),
        description,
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

async function publishArtifact(config, publish) {
    const manifest = await loadArtifact(path.join(config.dir, 'latest.json'), config.maxManifestSize);
    const data = readManifest(manifest, config, true);
    const zip = await loadArtifact(path.join(config.dir, 'web.zip'), maxZipSize);
    if (data.releaseId !== config.id || data.size !== zip.length || data.sha256 !== createHash('sha256').update(zip).digest('hex')) {
        throw new Error('本地发布序号、ZIP 大小或摘要不匹配');
    }
    await publish(config, data, zip, manifest, (bytes) => readManifest(bytes, config));
}

async function autoRelease(config) {
    const { bump, description } = await releaseOptions(process.argv.slice(3));
    await withDeployLock(async ({ channelDir, currentRelease, deploy }) => {
        const current = await currentRelease(config, (bytes) => readManifest(bytes, config));
        const plan = await planRelease(config, channelDir, current, bump);
        const target = { ...config, id: plan.id, dir: path.join('web-releases', String(plan.id)) };
        process.env.NOVARTC_WEB_RELEASE_ID = String(plan.id);
        process.env.NOVARTC_WEB_BUILD_VERSION = plan.version;
        console.log(`准备发布前端 ${plan.version} · #${plan.id}\n${description}`);
        await packageRelease(target, description);
        try {
            await publishArtifact(target, deploy);
        } catch (error) {
            console.error(`已保留 #${plan.id}。先核对线上清单；若未切换，可执行 $env:NOVARTC_WEB_RELEASE_ID='${plan.id}'; yarn web:deploy`);
            throw error;
        }
        try {
            await plan.save();
        } catch (error) {
            throw new Error(`已发布，请勿重复发布。请手动同步 package.json：version=${plan.version}，webReleaseId=${plan.id}。${error.message}`);
        }
        try {
            const result = await commitPackage(plan, description);
            console.log(result.committed
                ? `已提交 package.json：${result.message}`
                : `package.json 与 HEAD 一致，无需提交：${result.message}`);
        } catch (error) {
            throw new Error(`已发布并更新 package.json，但自动提交失败，请手动提交 package.json。${error.message}`);
        }
    });
}

async function main() {
    const command = process.argv[2];
    const env = updateEnv(process.cwd(), true, command === 'release');
    const base = env.NOVARTC_WEB_UPDATE_BASE_URL;
    const id = Number(env.NOVARTC_WEB_RELEASE_ID);
    const config = {
        id, base, dir: path.join('web-releases', String(id)), key: publicKey(env.NOVARTC_WEB_UPDATE_PUBLIC_KEY),
        keyId: 'web-release-01', appId: 'io.github.xiaotang.novartc.web', maxManifestSize: 64 * 1024,
    };
    if (command === 'release') return autoRelease(config);
    if (command === 'package') return packageRelease(config);
    if (command === 'deploy') return publishArtifact(config, deployRelease);
    if (command !== 'publish') throw new Error('请选择 release、package、deploy 或 publish');
    if (!base.startsWith('https:')) throw new Error('局域网静态目录请使用 yarn web:deploy');
    return publishArtifact(config, publishRelease);
}

main().catch((error) => {
    console.error(`前端资源发布工具：${error.message}`);
    process.exitCode = 1;
});
