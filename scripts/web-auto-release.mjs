// 仅供单机一键发布：序号避开历史产物，展示版本按稳定版 SemVer 递增，发布成功后才写回基准。
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { promisify } from 'node:util';
import { releaseId } from './web-assets.mjs';

const run = promisify(execFile);

export async function releaseOptions(args) {
    const bump = ['--major', '--minor', '--patch'].includes(args[0]) ? args.shift().slice(2) : 'patch';
    if (args.length > 1 || args[0]?.startsWith('--')) {
        throw new Error('用法：yarn web:release [--major|--minor|--patch] "更新说明"');
    }
    let description = (args[0] ?? process.env.NOVARTC_WEB_DESCRIPTION ?? '').trim();
    if (!description && process.stdin.isTTY) {
        const input = createInterface({ input: process.stdin, output: process.stdout });
        try {
            description = (await input.question('本次更新说明：')).trim();
        } finally {
            input.close();
        }
    }
    if (!description) throw new Error('请填写更新说明，例如 yarn web:release "优化聊天界面"');
    return { bump, description };
}

function nextVersion(local, online, bump) {
    const parse = (value) => {
        if (typeof value !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
            || !value.split('.').map(Number).every(Number.isSafeInteger)) {
            throw new Error('自动发布只支持 X.Y.Z 稳定版，其他版本请使用手动打包流程');
        }
        return value.split('.').map(Number);
    };
    const a = parse(local);
    const b = parse(online);
    const diff = a.findIndex((part, i) => part !== b[i]);
    const base = diff >= 0 && a[diff] > b[diff] ? a : b;
    const index = ['major', 'minor', 'patch'].indexOf(bump);
    if (!Number.isSafeInteger(base[index] + 1)) throw new Error('前端版本号超出安全整数范围');
    return base.map((part, i) => i < index ? part : i === index ? part + 1 : 0).join('.');
}

async function highestArtifact(dir) {
    let highest = 0;
    const names = await readdir(dir).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return [];
    });
    for (const name of names) {
        if (/^[1-9]\d*$/.test(name)) highest = Math.max(highest, releaseId(true, name));
    }
    return highest;
}

export async function planRelease(config, channelDir, current, bump) {
    const original = await readFile('package.json', 'utf8');
    const pkg = JSON.parse(original);
    const version = nextVersion(pkg.version, current ? current.webVersion : pkg.version, bump);
    const highest = Math.max(config.id, current?.releaseId ?? 0,
        await highestArtifact('web-releases'), await highestArtifact(path.join(channelDir, 'releases')));
    const id = releaseId(true, String(highest + 1));
    return {
        id, version,
        async save() {
            // 打包期间可能有编辑器或其他任务修改依赖，不能用发布前的快照覆盖。
            const temp = `.package-${randomUUID()}.tmp`;
            const json = JSON.stringify({ ...pkg, version, webReleaseId: id }, null, 2) + '\n';
            try {
                await writeFile(temp, original.includes('\r\n') ? json.replaceAll('\n', '\r\n') : json, { flag: 'wx' });
                if (await readFile('package.json', 'utf8') !== original) throw new Error('发布期间 package.json 已变更');
                await rename(temp, 'package.json');
            } finally {
                await rm(temp, { force: true });
            }
        },
    };
}

export function commitMessage(plan, description) {
    const summary = description.trim().replace(/\s+/g, ' ');
    return `发布-${plan.version}（${plan.id}）-${summary}`;
}

export async function commitPackage(plan, description) {
    const message = commitMessage(plan, description);
    const options = { cwd: process.cwd(), windowsHide: true };
    await run('git', ['add', '--', 'package.json'], options);
    const { stdout } = await run('git', ['diff', '--cached', '--name-only', '--', 'package.json'], options);
    if (!stdout.trim()) return { committed: false, message };
    // 只提交这次写回的 package.json，不带上工作区里其他已暂存的业务改动。
    await run('git', ['commit', '-m', message, '--', 'package.json'], options);
    return { committed: true, message };
}
