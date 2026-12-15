// 主窗口独占录音插件；从启动到读完 WAV 之前，不允许下一次录音覆盖临时文件。
import { PlatformError, platformError } from '../errors.js';

export function createAudio() {
    let state = 'idle';
    let recorder;

    async function start({ signal, maxDuration = 60 } = {}) {
        if (state !== 'idle') throw new PlatformError('BUSY', '录音设备正在使用中');
        state = 'starting';
        try {
            recorder = await import('tauri-plugin-audio-recorder-api');
            const { tempDir, join } = await import('@tauri-apps/api/path');
            const outputPath = await join(await tempDir(), 'novartc-voice');
            if (signal?.aborted) {
                state = 'idle';
                return false;
            }
            await recorder.startRecording({ outputPath, quality: 'medium', maxDuration });
            state = 'recording';
            return true;
        } catch (error) {
            state = 'idle';
            throw platformError(error);
        }
    }

    async function finish(save, signal) {
        if (state !== 'recording') throw new PlatformError('UNAVAILABLE', '当前没有录音');
        state = 'stopping';
        try {
            const result = await recorder.stopRecording();
            if (!save || signal?.aborted) return null;
            if (!result?.filePath) throw new PlatformError('IO_ERROR', '未获取到录音文件');
            const { readFile } = await import('@tauri-apps/plugin-fs');
            if (signal?.aborted) return null;
            const bytes = await readFile(result.filePath);
            if (signal?.aborted) return null;
            const file = new File([bytes], 'voice-message.wav', { type: 'audio/wav' });
            return { file, duration: Math.round((result.durationMs || 0) / 1000) };
        } catch (error) {
            throw platformError(error, 'IO_ERROR');
        } finally {
            state = 'idle';
        }
    }

    return { start, stop: (signal) => finish(true, signal), cancel: () => finish(false) };
}
