// 先创建不可变 ZIP 并从客户端下载地址回读，最后用强 ETag 条件替换清单，防止并发发布倒退。
import { createHash } from 'node:crypto';

function uploadUrl(variable, suffix) {
    const url = URL.parse(process.env[variable]);
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.hash || !url.search
        || !url.pathname.endsWith(`/windows/stable/${suffix}`)) {
        throw new Error(`${variable} 必须是对应对象的 HTTPS 预签名 PUT 地址`);
    }
    return url;
}

async function request(url, options) {
    try {
        return await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(120_000) });
    } catch {
        // fetch 的底层异常可能包含带签名的查询串，不透传也不重试不确定的 PUT。
        throw new Error(`${options.method} 请求失败，请检查网络、证书、重定向及远端对象状态`);
    }
}

export async function download(url, limit, allowMissing = false) {
    const response = await request(url, {
        method: 'GET', headers: { 'Cache-Control': 'no-cache', 'Accept-Encoding': 'identity' },
    });
    if (response.status !== 200) {
        await response.body?.cancel();
        if (allowMissing && response.status === 404) return null;
        throw new Error(`回读失败，HTTP ${response.status}`);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
        size += chunk.length;
        if (size > limit) throw new Error('回读字节数超出限制');
        chunks.push(chunk);
    }
    return { bytes: Buffer.concat(chunks), etag: response.headers.get('etag') };
}

async function put(url, bytes, headers, allowExisting = false) {
    const response = await request(url, { method: 'PUT', headers, body: bytes });
    await response.body?.cancel();
    // 上次可能已上传 ZIP 但未切换清单。只允许跳过创建，仍须校验回读摘要。
    if (allowExisting && response.status === 412) return;
    if (![200, 201, 204].includes(response.status)) throw new Error(`条件上传失败，HTTP ${response.status}`);
}

export async function publishRelease(config, data, zip, manifest, verifyManifest) {
    const zipPut = uploadUrl('NOVARTC_WEB_ZIP_PUT_URL', `releases/${data.releaseId}/web.zip`);
    const latestPut = uploadUrl('NOVARTC_WEB_MANIFEST_PUT_URL', 'latest.json');
    const latest = `${config.base}latest.json`;
    const initial = process.env.NOVARTC_WEB_INITIAL_PUBLISH === '1';
    const previous = await download(latest, config.maxManifestSize, initial);
    if (previous) {
        if (initial) throw new Error('首次发布要求线上清单不存在，请核实渠道及序号');
        if (verifyManifest(previous.bytes).releaseId >= data.releaseId) throw new Error('发布序号必须高于线上序号');
        if (!/^"[^"\s]+"$/.test(previous.etag)) throw new Error('线上清单缺少强 ETag，不能安全替换');
    }

    console.log('创建不可变 ZIP，校验公开下载地址…');
    await put(zipPut, zip, {
        'Content-Type': 'application/zip', 'Cache-Control': 'public, max-age=31536000, immutable', 'If-None-Match': '*',
    }, true);
    const { bytes } = await download(data.url, data.size);
    if (bytes.length !== data.size || createHash('sha256').update(bytes).digest('hex') !== data.sha256) {
        throw new Error('回读 ZIP 的长度或 SHA-256 不匹配，未切换清单');
    }

    console.log('ZIP 校验通过，条件切换清单并回读…');
    await put(latestPut, manifest, {
        'Content-Type': 'application/json', 'Cache-Control': 'no-cache',
        ...(previous ? { 'If-Match': previous.etag } : { 'If-None-Match': '*' }),
    });
    const current = await download(latest, config.maxManifestSize);
    if (!current.bytes.equals(manifest)) throw new Error('线上清单回读不一致，请核实源站及 CDN 状态');
    verifyManifest(current.bytes);
    console.log(`发布及回读校验完成：${data.webVersion}（${data.releaseId}）`);
}
