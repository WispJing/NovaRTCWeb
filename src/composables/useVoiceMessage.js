// 语音消息：选择后直接发送，录音则需先试听确认。每次操作只属于发起它的草稿。
import { computed, ref, shallowRef } from 'vue';
import { Notification } from 'animal-island-vue';
import { getPlatform } from '@/platform/index.js';
import { notifyInvalidFile, validateFile } from '@/utils/upload.js';

export function useVoiceMessage({ busy, captureDraftGuard, uploadAndSend }) {
    const { capabilities, audio } = getPlatform();
    const maxDuration = 60;
    const recording = ref(false);
    const recordSeconds = ref(0);
    const preview = shallowRef(null);
    const previewOpen = computed(() => !!preview.value);
    let current = null;

    function report(session, description) {
        if (session.valid()) Notification.error({ message: '语音消息失败', description, position: 'topRight' });
    }

    function cancelVoice() {
        const session = current;
        if (!session) return;
        current = null;
        session.controller.abort();
        clearInterval(session.timer);
        if (recording.value && !session.stopping) {
            audio.cancel().catch(() => report(session, '停止录音时出错'));
        }
        recording.value = false;
        if (preview.value) URL.revokeObjectURL(preview.value.url);
        preview.value = null;
    }

    async function voiceTool() {
        if (busy.value || current) return;
        const valid = captureDraftGuard();
        if (!valid()) return;
        const session = { valid, controller: new AbortController() };
        const { signal } = session.controller;
        current = session;
        try {
            if (!capabilities.recording) {
                const result = await audio.pick({
                    signal,
                    accept(file) {
                        if (!valid() || busy.value) return false;
                        const error = validateFile(file, ['mp3']);
                        if (error) notifyInvalidFile(error);
                        return !error;
                    },
                });
                if (result && session === current && valid() && !busy.value) {
                    await uploadAndSend(result.file, 'audio', result.duration);
                }
                return;
            }
            const started = await audio.start({ signal, maxDuration });
            if (!started) return;
            // 原生启动不可中断；等待期间失效的录音必须由发起者立即停止。
            if (session !== current || !valid()) {
                await audio.cancel();
                return;
            }
            recording.value = true;
            recordSeconds.value = 0;
            const startedAt = performance.now();
            session.timer = setInterval(() => {
                if (session !== current) return;
                if (!valid()) return cancelVoice();
                recordSeconds.value = Math.min(maxDuration, Math.round((performance.now() - startedAt) / 1000));
                if (recordSeconds.value >= maxDuration) stopRecordingFlow();
            }, 1000);
        } catch (error) {
            if (session !== current) return;
            if (!capabilities.recording) report(session, '无法读取音频文件，请重试');
            else if (error.code === 'BUSY') report(session, '录音设备正在使用中，请稍后重试');
            else report(session, '无法访问麦克风，请检查系统权限');
        } finally {
            if (session === current && !recording.value) cancelVoice();
        }
    }

    async function stopRecordingFlow() {
        const session = current;
        if (!recording.value || session.stopping) return;
        session.stopping = true;
        clearInterval(session.timer);
        try {
            const result = await audio.stop(session.controller.signal);
            if (!result || session !== current || !session.valid()) return;
            const { file, duration } = result;
            const error = validateFile(file, ['wav']);
            if (error) return notifyInvalidFile(error);
            preview.value = {
                file,
                url: URL.createObjectURL(file),
                duration: Math.min(maxDuration, duration || recordSeconds.value),
            };
        } catch {
            if (session === current) report(session, '无法停止或读取录音，请重试');
        } finally {
            if (session === current) {
                recording.value = false;
                if (!preview.value) cancelVoice();
            }
        }
    }

    async function sendPreview() {
        const session = current;
        if (!preview.value || busy.value) return;
        if (!session.valid()) return cancelVoice();
        const { file, duration } = preview.value;
        await uploadAndSend(file, 'audio', duration);
        if (session === current) cancelVoice();
    }

    return {
        recording, recordSeconds, maxDuration, preview, previewOpen,
        voiceTool, stopRecordingFlow, cancelVoice, sendPreview,
    };
}
