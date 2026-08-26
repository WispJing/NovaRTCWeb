<script setup>
// 输入区：工具栏 + 输入框 + 发送
// 工具栏：表情可用；截图/图片/语音/视频/文件/消息管理器后端待补

import { ref } from 'vue';
import { Button, Tooltip } from 'animal-island-vue';
import EmojiPicker from './EmojiPicker.vue';
import { pendingFeature } from '@/utils/pending.js';
import { useSettingStore } from '@/stores/setting.js';

const props = defineProps({
    disabled: { type: Boolean, default: false },
});

const emit = defineEmits(['send']);

const settingStore = useSettingStore();

const text = ref('');
const emojiOpen = ref(false);
const editorRef = ref(null);

// 工具按钮：截图/图片/语音/视频/文件/消息管理器（后端待补）
const PENDING_TOOLS = [
    { key: '截图', icon: '✂️' },
    { key: '发送图片', icon: '🖼️' },
    { key: '语音消息', icon: '🎤' },
    { key: '视频消息', icon: '🎬' },
    { key: '发送文件', icon: '📎' },
    { key: '消息管理器', icon: '🗂️' },
];

function canSend() {
    return !props.disabled && text.value.trim().length > 0;
}

function send() {
    if (!canSend()) return;
    emit('send', text.value.trim());
    text.value = '';
    emojiOpen.value = false;
}

function onKeydown(event) {
    const isEnter = event.key === 'Enter';
    if (!isEnter) return;
    // 设置：enter 直接发送；ctrlEnter 仅 Ctrl+Enter 发送，普通回车换行
    if (settingStore.sendKey === 'enter' && !event.ctrlKey && !event.shiftKey) {
        event.preventDefault();
        send();
    } else if (settingStore.sendKey === 'ctrlEnter' && event.ctrlKey) {
        event.preventDefault();
        send();
    }
}

function insertEmoji(emoji) {
    if (!emoji) {
        emojiOpen.value = false;
        return;
    }
    text.value += emoji;
    editorRef.value && editorRef.value.focus();
}
</script>

<template>
    <div class="chat-editor">
        <div class="chat-editor__toolbar">
            <div class="chat-editor__tool chat-editor__tool--emoji">
                <Tooltip title="表情" placement="top">
                    <button class="chat-editor__tool-btn" @click="emojiOpen = !emojiOpen">😊</button>
                </Tooltip>
                <div v-if="emojiOpen" class="chat-editor__emoji-panel">
                    <EmojiPicker @select="insertEmoji" />
                </div>
            </div>
            <Tooltip
                v-for="tool in PENDING_TOOLS"
                :key="tool.key"
                :title="tool.key"
                placement="top"
            >
                <button
                    class="chat-editor__tool-btn ai-pending-btn"
                    @click="pendingFeature(tool.key)"
                >
                    {{ tool.icon }}
                </button>
            </Tooltip>
        </div>

        <textarea
            ref="editorRef"
            v-model="text"
            class="chat-editor__input"
            :disabled="disabled"
            placeholder="输入消息，按 Enter 发送"
            @keydown="onKeydown"
        />

        <div class="chat-editor__footer">
            <span class="chat-editor__hint">
                {{ settingStore.sendKey === 'enter' ? 'Enter 发送 / Shift+Enter 换行' : 'Ctrl+Enter 发送' }}
            </span>
            <Button type="primary" size="small" :disabled="!canSend()" @click="send">
                发送
            </Button>
        </div>
    </div>
</template>

<style lang="less" scoped>
.chat-editor {
    border-top: 2px solid var(--border);
    background: var(--bg-content);
    padding: 8px 16px 12px;

    &__toolbar {
        display: flex;
        gap: 2px;
        padding-bottom: 6px;
    }

    &__tool {
        position: relative;

        &--emoji {
            position: relative;
        }
    }

    &__tool-btn {
        display: flex;
        width: 30px;
        height: 30px;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: 8px;
        background: transparent;
        font-size: 17px;
        cursor: pointer;
        transition: background var(--d-fast) var(--ease);

        &:hover {
            background: #efe9d2;
        }
    }

    &__emoji-panel {
        position: absolute;
        left: 0;
        bottom: 34px;
        z-index: 100;
    }

    &__input {
        display: block;
        width: 100%;
        height: 84px;
        resize: none;
        border: none;
        outline: none;
        background: transparent;
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        color: var(--text-body);
        line-height: 1.6;

        &::placeholder {
            color: var(--text-disabled);
        }

        &:disabled {
            cursor: not-allowed;
        }
    }

    &__footer {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 12px;
    }

    &__hint {
        margin-right: auto;
        font-size: 12px;
        color: var(--text-secondary);
    }
}
</style>
