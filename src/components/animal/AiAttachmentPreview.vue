<script setup>
// 附件发送前预览确认弹窗（animal-island-vue 无对应组件，按动森风格自研）
// 场景：桌面截图确认、录音试听后发送
// kind：image 显示图片预览；audio 显示播放器试听

import { Button, Modal } from 'animal-island-vue';

const props = defineProps({
    open: { type: Boolean, default: false },
    kind: { type: String, default: 'image' }, // image | audio
    previewUrl: { type: String, default: '' },
    title: { type: String, default: '发送前预览' },
    // 语音时长（秒），audio 时展示
    duration: { type: Number, default: 0 },
    // 发送按钮加载态（上传中）
    sending: { type: Boolean, default: false },
});

const emit = defineEmits(['update:open', 'send']);

function close() {
    if (props.sending) return;
    emit('update:open', false);
}

function send() {
    if (props.sending) return;
    emit('send');
}
</script>

<template>
    <Modal
        :open="props.open"
        :title="props.title"
        :width="420"
        :mask-closable="false"
        @close="close"
    >
        <div class="ai-attachment-preview">
            <img
                v-if="props.kind === 'image'"
                class="ai-attachment-preview__image"
                :src="props.previewUrl"
                alt="预览图片"
            />
            <div v-else class="ai-attachment-preview__audio">
                <div class="ai-attachment-preview__audio-icon">🎤</div>
                <audio class="ai-attachment-preview__player" :src="props.previewUrl" controls />
                <div v-if="props.duration > 0" class="ai-attachment-preview__duration">
                    {{ props.duration }}″
                </div>
            </div>
        </div>

        <template #footer>
            <Button size="small" :disabled="props.sending" @click="close">取消</Button>
            <Button type="primary" size="small" :loading="props.sending" @click="send">
                发送
            </Button>
        </template>
    </Modal>
</template>

<style lang="less" scoped>
.ai-attachment-preview {
    display: flex;
    justify-content: center;
    padding: 6px 0;

    &__image {
        max-width: 100%;
        max-height: 320px;
        border-radius: var(--r-base);
        border: 2px solid var(--border);
        display: block;
    }

    &__audio {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        width: 100%;
        padding: 10px 0;
    }

    &__audio-icon {
        font-size: 34px;
        line-height: 1;
    }

    &__player {
        width: 100%;
    }

    &__duration {
        font-size: 12px;
        color: var(--text-secondary);
    }
}
</style>
