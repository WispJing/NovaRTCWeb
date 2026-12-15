// Tauri raw response 在不同 IPC 实现中可能表现为二进制缓冲区或数字数组。
import { PlatformError } from '../errors.js';

export function screenshotBytes(value) {
    let bytes;
    if (value instanceof ArrayBuffer) {
        bytes = new Uint8Array(value);
    } else if (ArrayBuffer.isView(value)) {
        bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    } else if (Array.isArray(value) && value.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
        bytes = Uint8Array.from(value);
    } else {
        throw new PlatformError('IO_ERROR', `Tauri IPC 未返回二进制截图数据（${Object.prototype.toString.call(value)}）`);
    }

    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < signature.length || !signature.every((byte, index) => bytes[index] === byte)) {
        throw new PlatformError('IO_ERROR', 'Tauri IPC 返回的截图不是有效的 PNG 数据');
    }
    return bytes;
}
