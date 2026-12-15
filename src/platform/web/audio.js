// 浏览器选择 MP3，以秒返回时长；取消选择或中途放弃时不返回文件。
import { platformError } from '../errors.js';
import { pickFile } from '../shared/files.js';

function readDuration(file, signal) {
    return new Promise((resolve) => {
        const audio = new Audio();
        const url = URL.createObjectURL(file);
        const timeout = setTimeout(finish, 10000);
        // 沿用无法探测时长时填 0 的协议，避免损坏的媒体一直占用对象 URL。
        function finish() {
            clearTimeout(timeout);
            signal?.removeEventListener('abort', finish);
            audio.onloadedmetadata = audio.onerror = null;
            URL.revokeObjectURL(url);
            resolve(Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0);
        }
        signal?.addEventListener('abort', finish, { once: true });
        audio.onloadedmetadata = audio.onerror = finish;
        audio.preload = 'metadata';
        audio.src = url;
    });
}

export function createAudio() {
    return {
        async pick({ signal, accept } = {}) {
            try {
                const file = await pickFile('.mp3', signal);
                if (!file || signal?.aborted || (accept && !accept(file))) return null;
                const duration = await readDuration(file, signal);
                return signal?.aborted ? null : { file, duration };
            } catch (error) {
                throw platformError(error, 'IO_ERROR');
            }
        },
    };
}
