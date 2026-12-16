// Node 22.2+ 内置 CRC32 和原始 Deflate；只写单卷 ZIP32 普通文件，固定时间以消除本地时区差异。
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { listAssets } from './web-assets.mjs';

export const maxZipSize = 32 * 1024 * 1024;

function zipEntry(name, data, offset) {
    const filename = Buffer.from(name, 'utf8');
    const compressed = deflateRawSync(data);
    // 本地头的 4..29 与中央目录的 6..31 是相同的 26 字节。
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(8, 8); // Deflate
    local.writeUInt16LE(0x21, 12); // DOS 日期 1980-01-01
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(0x0314, 4); // Unix, ZIP 2.0
    local.copy(central, 6, 4);
    central.writeUInt32LE(0o100644 * 65536, 38);
    central.writeUInt32LE(offset, 42);
    return { filename, local, compressed, central };
}

export async function createWebZip(dir, webVersion, releaseId) {
    const names = await listAssets(dir);
    if (names.length > 2048 || !names.includes('web-version.json')) {
        throw new Error('构建产物超过 2048 个文件或缺少 web-version.json');
    }
    const entries = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    let expanded = 0;
    for (const name of names) {
        const file = path.join(dir, name);
        const { size } = await stat(file);
        expanded += size;
        if (size > 16 * 1024 * 1024 || expanded > 64 * 1024 * 1024) {
            throw new Error(`资源超限（单文件 16 MiB，总计 64 MiB）：${name}`);
        }
        const data = await readFile(file);
        if (data.length !== size) throw new Error(`打包期间资源发生变化：${name}`);
        if (name === 'web-version.json') {
            const expected = { webVersion, releaseId, files: names.filter((item) => item !== name) };
            if (!data.equals(Buffer.from(JSON.stringify(expected)))) throw new Error('构建版本或文件索引不匹配');
        }
        const { filename, local, compressed, central } = zipEntry(name, data, offset);
        entries.push(local, filename, compressed);
        directory.push(central, filename);
        offset += local.length + filename.length + compressed.length;
        directorySize += central.length + filename.length;
        if (offset + directorySize + 22 > maxZipSize) throw new Error('ZIP 超过 32 MiB');
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(names.length, 8);
    end.writeUInt16LE(names.length, 10);
    end.writeUInt32LE(directorySize, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...entries, ...directory, end]);
}
