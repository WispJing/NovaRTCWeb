// 单机静态目录发布：排他锁保护序号，原子切换清单。HTTP 端口永远不提供写入功能。
import { link, mkdir, mkdtemp, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { download } from './web-upload.mjs';

const channelDir = path.resolve('web-distribution', 'windows', 'stable');

// 自动发布先确认线上和本地一致，再分配序号，避免网络故障时白打一个包。
async function currentRelease(config, verifyManifest) {
    const latest = path.join(channelDir, 'latest.json');
    const address = `${config.base}latest.json`;
    let previous;
    try {
        previous = await readFile(latest);
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    const current = previous ? verifyManifest(previous) : null;
    const online = await download(address, config.maxManifestSize, !previous);
    if (online && (!previous || !online.bytes.equals(previous))) {
        throw new Error('下载地址与本地分发目录的清单不一致，请检查服务和缓存');
    }
    return current;
}

async function deployLocked(config, data, zip, manifest, verifyManifest, stage) {
    const latest = path.join(channelDir, 'latest.json');
    const address = `${config.base}latest.json`;
    const previous = await currentRelease(config, verifyManifest);
    if (previous && previous.releaseId >= data.releaseId) throw new Error('发布序号必须高于静态目录中的版本');
    const dir = path.join(channelDir, 'releases', String(data.releaseId));
    await mkdir(dir, { recursive: true });
    const stagedZip = path.join(stage, 'web.zip');
    const target = path.join(dir, 'web.zip');
    await writeFile(stagedZip, zip, { flag: 'wx' });
    try {
        // 同盘硬链接：只公布完整文件，且无法覆盖已存在的序号。
        await link(stagedZip, target);
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (!(await readFile(target)).equals(zip)) throw new Error('该序号已有不同资源包，禁止覆盖');
    }
    const remote = await download(data.url, zip.length);
    if (!remote.bytes.equals(zip)) throw new Error('ZIP 回读不一致，未切换清单');
    const stagedManifest = path.join(stage, 'latest.json');
    await writeFile(stagedManifest, manifest, { flag: 'wx' });
    await rename(stagedManifest, latest);
    const current = await download(address, config.maxManifestSize);
    if (!current.bytes.equals(manifest)) throw new Error('清单已切换但回读不一致，请检查缓存');
    verifyManifest(current.bytes);
    console.log(`发布完成：${data.webVersion}（${data.releaseId}） ${address}`);
}

export async function withDeployLock(action) {
    await mkdir(channelDir, { recursive: true });
    const lock = path.join(channelDir, '.publish-lock');
    try {
        await mkdir(lock);
    } catch (error) {
        if (error.code === 'EEXIST') throw new Error('发布锁已存在，请确认没有其他发布任务');
        throw error;
    }
    try {
        const stage = await mkdtemp(path.join(lock, 'stage-'));
        try {
            return await action({
                channelDir,
                currentRelease,
                deploy: (...args) => deployLocked(...args, stage),
            });
        } finally {
            await rm(stage, { recursive: true, force: true });
        }
    } finally {
        await rmdir(lock);
    }
}

export function deployRelease(...args) {
    return withDeployLock(({ deploy }) => deploy(...args));
}
