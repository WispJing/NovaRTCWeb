<script setup>
// 输入区：工具栏 + 输入框 + 发送
// 工具栏能力：
// - 表情与消息管理器
// - 发送图片/视频/文件：选择文件 → 上传（/api/file/upload）→ 发送对应消息
// - 语音消息：桌面端插件录音（WAV，≤60s，试听后发送）；Web 端选择 mp3
// - 截图：仅桌面端，xcap 冻结截图 → 独立覆盖层框选/标注 → 加入输入区
// - 输入区支持选择/拖拽/粘贴图片，与文字组成一条消息

import { inject, onBeforeUnmount, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { Button, Notification, Tooltip } from 'animal-island-vue';
import EmojiPicker from './EmojiPicker.vue';
import MessageManager from './MessageManager.vue';
import { useGroupMentions } from './useGroupMentions.js';
import { usePaneResize } from './usePaneResize.js';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiAttachmentPreview from '@/components/animal/AiAttachmentPreview.vue';
import { useScreenshot } from '@/composables/useScreenshot.js';
import { useVoiceMessage } from '@/composables/useVoiceMessage.js';
import { getPlatform } from '@/platform/index.js';
import { createManagerLiveCursor, readManagerLiveRecords, useManagerMedia } from '@/utils/messageManagerWindow.js';
import { uploadFile } from '@/api/file.js';
import {
    createUploadPolicy,
    getFileExtension,
    notifyInvalidFile,
    toAccept,
    validateFile,
} from '@/utils/upload.js';
import { useSettingStore } from '@/stores/setting.js';
import { useChatStore } from '@/stores/chat.js';
import { useUserStore } from '@/stores/user.js';
import { getToken } from '@/utils/storage.js';

const props = defineProps({
    disabled: { type: Boolean, default: false },
    chatId: { type: String, default: '' },
    replyTo: { type: Object, default: null },
    locateMessage: { type: Function, default: null },
});

const emit = defineEmits(['send', 'send-image', 'send-text-image', 'send-attachment', 'cancel-reply', 'open-message-manager']);

const platform = getPlatform();
const { capabilities } = platform;
const upload = createUploadPolicy();
const settingStore = useSettingStore();
const editorPane = ref(null);
const MIN_INPUT_HEIGHT = 64;
const MAX_INPUT_HEIGHT = 360;
const inputHeightLimit = ref(MAX_INPUT_HEIGHT);
let paneObserver;
const { size: inputHeight, startResize, moveResize, stopResize, resizeWithKeyboard } = usePaneResize({
    value: () => settingStore.chatInputHeight,
    min: MIN_INPUT_HEIGHT,
    max: inputHeightLimit,
    fallback: 84,
    axis: 'y',
    save: (height) => settingStore.update({ chatInputHeight: height }),
});

onMounted(() => {
    const chatPane = editorPane.value?.parentElement;
    if (!chatPane) return;
    // 小窗口临时压缩输入框，不覆盖用户保存的高度。
    const fitHeight = () => {
        inputHeightLimit.value = Math.max(MIN_INPUT_HEIGHT, Math.min(MAX_INPUT_HEIGHT, Math.floor(chatPane.clientHeight * 0.46)));
    };
    fitHeight();
    paneObserver = new ResizeObserver(fitHeight);
    paneObserver.observe(chatPane);
});
onUnmounted(() => paneObserver?.disconnect());

const chatStore = useChatStore();
const userStore = useUserStore();
let disposed = false;
let authRevision = 0;
let draftRevision = 0;
watch([() => userStore.token, () => userStore.userId], () => { authRevision += 1; }, { flush: 'sync' });

function captureAuth() {
    return { token: getToken(), revision: authRevision };
}

function isCurrentAuth(auth) {
    return !disposed && !!userStore.userId && !!auth.token && auth.token === getToken()
        && auth.token === userStore.token && auth.revision === authRevision;
}

// 切换会话后 Store 可能先于组件属性变化；即使切回原会话，旧草稿仍然失效。
function captureChatGuard() {
    const auth = captureAuth();
    const revision = draftRevision;
    const chatId = props.chatId;
    return () => !!chatId && chatId === props.chatId && chatId === chatStore.currentChatId
        && revision === draftRevision && isCurrentAuth(auth);
}

function captureDraftGuard() {
    const valid = captureChatGuard();
    return () => !props.disabled && valid();
}

const text = ref('');
const emojiOpen = ref(false);
const moreRef = ref(null);
const moreTrigger = ref(null);
const messageManagerOpen = ref(false);
const managerMedia = capabilities.standaloneMessageWindow ? null : useManagerMedia(chatStore);
const managerLiveRecords = ref([]);
let managerLiveCursor = null;
const messagePlaceholder = '输入消息，或选择、拖入、粘贴一张图片';

function closeMore(restoreFocus = false) {
    if (!moreRef.value?.open) return;
    moreRef.value.open = false;
    if (restoreFocus) moreTrigger.value?.focus();
}

function onMoreEscape(event) {
    if (!moreRef.value?.open) return;
    event.stopPropagation();
    event.preventDefault();
    closeMore(true);
}

function onMoreFocusOut(event) {
    if (event.relatedTarget && !moreRef.value?.contains(event.relatedTarget)) closeMore();
}

function onOutsidePointer(event) {
    if (!moreRef.value?.contains(event.target)) closeMore();
}

function runMoreAction(action) {
    closeMore(true);
    action();
}

onMounted(() => document.addEventListener('pointerdown', onOutsidePointer, true));
onUnmounted(() => document.removeEventListener('pointerdown', onOutsidePointer, true));

function openMessageManager() {
    if (capabilities.standaloneMessageWindow) emit('open-message-manager', props.chatId);
    else messageManagerOpen.value = true;
}

function resetManagerLive() {
    managerLiveCursor = messageManagerOpen.value && props.chatId
        ? createManagerLiveCursor(chatStore, props.chatId)
        : null;
    managerLiveRecords.value = [];
}
watch([messageManagerOpen, () => props.chatId], resetManagerLive, { flush: 'sync' });
watch(
    () => (chatStore.messagesByChat[props.chatId] || []).map((message) => message.messageId || ''),
    () => {
        if (!managerLiveCursor || managerLiveCursor.chatId !== props.chatId) return;
        const records = readManagerLiveRecords(chatStore, managerLiveCursor);
        if (records.length) managerLiveRecords.value = [...managerLiveRecords.value, ...records];
    },
    { flush: 'sync' },
);

function loadManagerSnapshot(before, isCurrent) {
    // 禁言或断线不影响查看历史；过期请求不能把撤回结果写回新会话。
    const valid = captureChatGuard();
    const canApply = () => messageManagerOpen.value && isCurrent() && valid();
    return canApply() ? managerMedia.page(props.chatId, before, canApply) : null;
}

const editorRef = ref(null);

// 上传进行中（禁用工具按钮防重复）
const busy = ref(false);
const mentionListId = `chat-mentions-${useId()}`;
const {
    isGroup, trigger: mentionTrigger, activeIndex: mentionIndex, status: mentionStatus, options: mentionOptions, listRef: mentionListRef,
    closePicker: closeMentionPicker, clearDraft: clearMentionDraft, refreshPicker: refreshMentionPicker, openPicker: openMentionPicker,
    onBeforeInput, onInput, startComposition, endComposition, replaceText, focusAt, selectOption: selectMention,
    pasteText, onClipboard, onPickerKeydown, onEditorKeydown, getMentions,
} = useGroupMentions({ props, text, editorRef, busy, chatStore, userStore });

// 当前协议的图文消息只包含一张图片，图片在发送时才上传。
const draftImageUrl = ref('');
let draftImage = null;

function clearDraftImage() {
    if (draftImageUrl.value) URL.revokeObjectURL(draftImageUrl.value);
    draftImageUrl.value = '';
    draftImage = null;
}

function canSend() {
    return !props.disabled && !busy.value && (text.value.trim().length > 0 || !!draftImage);
}

async function send() {
    if (!canSend()) return;
    const messageText = text.value.trim();
    const mentions = getMentions();
    const file = draftImage;
    const chatId = props.chatId;
    const revision = draftRevision;
    const auth = captureAuth();
    const replyMessageId = props.replyTo?.messageId || '';
    if (!file) {
        emit('send', messageText, replyMessageId, mentions);
        emit('cancel-reply');
        text.value = '';
        clearMentionDraft();
        emojiOpen.value = false;
        return;
    }
    busy.value = true;
    try {
        const result = await uploadFile(file, 'image');
        // 上传开始时绑定目标，切换会话后仍发往原会话，不清除新会话草稿。
        if (!isCurrentAuth(auth)) return;
        if (messageText) chatStore.sendTextImage(messageText, result.url, chatId, replyMessageId, mentions, file);
        else chatStore.sendImage(result.url, chatId, replyMessageId, file);
        if (revision === draftRevision && chatId === props.chatId) {
            text.value = '';
            clearMentionDraft();
            clearDraftImage();
            if (props.replyTo?.messageId === replyMessageId) emit('cancel-reply');
            emojiOpen.value = false;
        }
    } catch {
        // 上传失败保留草稿，错误提示由 request.js 统一弹出。
    } finally {
        busy.value = false;
    }
}

function onKeydown(event) {
    const isEnter = event.key === 'Enter';
    if (onPickerKeydown(event) || onEditorKeydown(event) || !isEnter) return;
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
    if (busy.value || props.disabled) return;
    if (!emoji) {
        emojiOpen.value = false;
        return;
    }
    replaceText(text.value.length, text.value.length, emoji);
    if (isGroup.value) focusAt(text.value.length);
    else editorRef.value?.focus();
}

function mentionHermes() {
    if (props.disabled || busy.value) return;
    if (!/^Hermes(?:\s|$)/i.test(text.value)) {
        replaceText(0, 0, 'Hermes ');
    }
    focusAt(text.value.length);
}

// ---- 选择文件上传发送 ----

let picker = null;

async function pickForDraft(extensions, bizType) {
    const valid = captureDraftGuard();
    if (!valid() || busy.value || picker) return;
    picker = new AbortController();
    let file;
    try {
        file = await platform.files.pick(toAccept(extensions), picker.signal);
    } catch {
        if (valid()) Notification.error({ message: '选择文件失败', description: '请重试', position: 'topRight' });
        return;
    } finally {
        picker = null;
    }
    if (!file || !valid() || busy.value) return;
    if (bizType === 'image') return addDraftImage(file);
    const error = validateFile(file, extensions, upload.maxFileMB);
    if (error) {
        notifyInvalidFile(error);
        return;
    }
    await uploadAndSend(file, bizType);
}

const sendImagePick = () => pickForDraft(upload.imageExtensions, 'image');
const sendVideoPick = () => pickForDraft(['mp4'], 'video');
const sendFilePick = () => pickForDraft(upload.allowedExtensions, 'file');

async function uploadAndSend(file, bizType, duration = 0) {
    if (busy.value || props.disabled) return;
    const chatId = props.chatId;
    const revision = draftRevision;
    const replyMessageId = props.replyTo?.messageId || '';
    const auth = captureAuth();
    busy.value = true;
    try {
        const result = await uploadFile(file, bizType);
        if (!isCurrentAuth(auth)) return;
        chatStore.sendAttachment({
            type: bizType,
            url: result.url,
            name: file.name,
            size: file.size,
            contentType: file.type || '',
            duration,
            replyMessageId,
        }, chatId, file);
        if (revision === draftRevision && chatId === props.chatId && props.replyTo?.messageId === replyMessageId) {
            emit('cancel-reply');
        }
    } catch {
        // 上传错误提示由 request.js 统一弹出
    } finally {
        busy.value = false;
    }
}

const {
    recording, recordSeconds, maxDuration, preview, previewOpen,
    voiceTool, stopRecordingFlow, cancelVoice, sendPreview,
} = useVoiceMessage({ busy, captureDraftGuard, uploadAndSend });
const { screenshotTool } = useScreenshot({ props, userStore, busy, recording, previewOpen, addDraftImage });
inject('webUpdate', null)?.guard(() => {
    if (busy.value) return '正在上传文件，请等待上传完成后再重启。';
    if (recording.value || previewOpen.value) return '请先完成或取消语音录制和试听。';
    if (text.value.trim() || draftImageUrl.value) return '有未发送的草稿，请先发送或清空后再重启。';
    return '';
});

function cancelPendingMedia() {
    picker?.abort();
    cancelVoice();
}

watch([() => chatStore.currentChatId, () => userStore.token, () => userStore.userId], () => {
    messageManagerOpen.value = false;
    closeMore();
    draftRevision += 1;
    text.value = '';
    clearDraftImage();
    cancelPendingMedia();
}, { flush: 'sync' });

watch(() => props.disabled, (disabled) => {
    if (disabled) cancelPendingMedia();
}, { flush: 'sync' });

onBeforeUnmount(() => {
    disposed = true;
    draftRevision += 1;
    clearDraftImage();
    cancelPendingMedia();
});

// ---- 拖拽 / 粘贴图片 ----

function findImageFile(files) {
    return Array.from(files || []).find((file) =>
        upload.imageExtensions.includes(getFileExtension(file.name))
    );
}

async function handleDrop(event) {
    event.preventDefault();
    if (props.disabled || busy.value) return;
    const files = event.dataTransfer ? event.dataTransfer.files : null;
    const file = findImageFile(files);
    if (!file) {
        if (files && files.length) {
            notifyInvalidFile('仅支持拖拽图片发送');
        }
        return;
    }
    addDraftImage(file);
}

function handlePaste(event) {
    const richInput = isGroup.value && editorRef.value?.contains(event.target);
    if (richInput) event.preventDefault();
    if (props.disabled || busy.value) return;
    const file = findImageFile(event.clipboardData?.files);
    if (file) {
        event.preventDefault();
        addDraftImage(file);
    } else if (richInput) {
        pasteText(event.clipboardData?.getData('text/plain'));
    }
}

function addDraftImage(file) {
    if (disposed || props.chatId !== chatStore.currentChatId) return false;
    const error = validateFile(file, upload.imageExtensions, upload.maxFileMB);
    if (error) {
        notifyInvalidFile(error);
        return false;
    }
    if (draftImage) {
        Notification.warning({ message: '只能添加一张图片', description: '请先移除输入区中的图片', position: 'topRight' });
        return false;
    }
    draftImage = file;
    draftImageUrl.value = URL.createObjectURL(file);
    return true;
}
</script>

<template>
    <div
        ref="editorPane"
        class="chat-editor"
        :style="{ '--chat-input-height': `${inputHeight}px` }"
        @drop="handleDrop"
        @dragover.prevent
        @paste="handlePaste"
    >
        <div
            class="chat-editor__resize"
            role="separator"
            tabindex="0"
            title="上下拖动调整输入框高度"
            aria-label="调整输入框高度"
            aria-orientation="horizontal"
            :aria-valuemin="MIN_INPUT_HEIGHT"
            :aria-valuemax="inputHeightLimit"
            :aria-valuenow="inputHeight"
            @pointerdown="startResize"
            @pointermove="moveResize"
            @pointerup="stopResize"
            @pointercancel="stopResize"
            @lostpointercapture="stopResize"
            @keydown="resizeWithKeyboard"
        />
        <div class="chat-editor__toolbar">
            <div class="chat-editor__tools" role="group" aria-label="表情与图片">
                <div class="chat-editor__tool">
                    <Tooltip title="表情" placement="top">
                        <button
                            type="button"
                            class="chat-editor__tool-btn"
                            aria-label="表情"
                            :aria-expanded="emojiOpen"
                            :disabled="disabled || busy"
                            @click="emojiOpen = !emojiOpen"
                        >
                            <svg class="chat-editor__tool-icon" viewBox="0 0 24 24" aria-hidden="true">
                                <circle cx="12" cy="12" r="8.5" />
                                <path d="M8.5 14a4 4 0 0 0 7 0M9 10h.01M15 10h.01" />
                            </svg>
                        </button>
                    </Tooltip>
                    <div v-if="emojiOpen" class="chat-editor__emoji-panel">
                        <EmojiPicker @select="insertEmoji" />
                    </div>
                </div>
                <Tooltip title="添加图片" placement="top">
                    <button type="button" class="chat-editor__tool-btn" aria-label="添加图片" :disabled="disabled || busy" @click="sendImagePick">
                        <svg v-if="!busy" class="chat-editor__tool-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="3" y="4" width="18" height="16" rx="2" />
                            <circle cx="8.5" cy="9" r="1.5" />
                            <path d="m4 17 4-4 3 3 4-5 5 6" />
                        </svg>
                        <span v-else class="chat-editor__tool-busy" aria-hidden="true">…</span>
                    </button>
                </Tooltip>
                <Tooltip title="截图" placement="top">
                    <button
                        type="button"
                        class="chat-editor__tool-btn"
                        aria-label="截图"
                        :class="{ 'ai-pending-btn': !capabilities.screenshot }"
                        :disabled="disabled || busy"
                        @click="screenshotTool"
                    >
                        <svg v-if="!busy" class="chat-editor__tool-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="6" cy="7" r="2.5" />
                            <circle cx="6" cy="17" r="2.5" />
                            <path d="m8 8.5 12 10m-12-4L20 5" />
                        </svg>
                        <span v-else class="chat-editor__tool-busy" aria-hidden="true">…</span>
                    </button>
                </Tooltip>
            </div>
            <div class="chat-editor__tools" role="group" aria-label="语音、提及与文件">
                <Tooltip title="语音消息" placement="top">
                    <button type="button" class="chat-editor__tool-btn" aria-label="语音消息" :disabled="disabled || busy" @click="voiceTool">
                        <svg v-if="!busy" class="chat-editor__tool-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="9" y="3" width="6" height="12" rx="3" />
                            <path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6" />
                        </svg>
                        <span v-else class="chat-editor__tool-busy" aria-hidden="true">…</span>
                    </button>
                </Tooltip>
                <Tooltip v-if="isGroup" title="提及群成员" placement="top">
                    <button
                        type="button"
                        class="chat-editor__tool-btn"
                        aria-label="提及群成员"
                        :aria-expanded="!!mentionTrigger"
                        :aria-controls="mentionTrigger ? mentionListId : undefined"
                        :disabled="disabled || busy"
                        @mousedown.prevent
                        @click="openMentionPicker"
                    >
                        <svg class="chat-editor__tool-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="12" cy="12" r="3.5" />
                            <path d="M15.5 8.5v5a2.2 2.2 0 0 0 4.4 0A8 8 0 1 0 17 18.3" />
                        </svg>
                    </button>
                </Tooltip>
                <Tooltip title="发送文件" placement="top">
                    <button type="button" class="chat-editor__tool-btn" aria-label="发送文件" :disabled="disabled || busy" @click="sendFilePick">
                        <svg v-if="!busy" class="chat-editor__tool-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="m9 13 5.5-5.5a2 2 0 0 1 2.8 2.8l-7 7a4 4 0 0 1-5.6-5.6l8-8a5.5 5.5 0 0 1 7.8 7.8l-7.2 7.2" />
                        </svg>
                        <span v-else class="chat-editor__tool-busy" aria-hidden="true">…</span>
                    </button>
                </Tooltip>
            </div>
            <details ref="moreRef" class="chat-editor__more" @focusout="onMoreFocusOut" @keydown.esc="onMoreEscape">
                <summary ref="moreTrigger" class="chat-editor__tool-btn chat-editor__more-trigger" @click="emojiOpen = false">
                    <span aria-hidden="true">⋯</span> 更多
                </summary>
                <div class="chat-editor__more-panel" role="group" aria-label="更多操作">
                    <Button type="text" size="small" :disabled="disabled || busy" @click="runMoreAction(sendVideoPick)">视频消息</Button>
                    <Button type="text" size="small" @click="runMoreAction(openMessageManager)">消息管理器</Button>
                    <Button type="text" size="small" :disabled="disabled || busy" @click="runMoreAction(mentionHermes)">呼叫 Hermes</Button>
                </div>
            </details>
        </div>

        <!-- 录音中状态条：点击停止进入试听预览 -->
        <div v-if="recording" class="chat-editor__recording">
            <span class="chat-editor__recording-dot" />
            录音中 {{ recordSeconds }}s（最长 {{ maxDuration }}s）
            <Button size="small" type="primary" @click="stopRecordingFlow">停止</Button>
            <Button size="small" @click="cancelVoice">取消</Button>
        </div>

        <div v-if="replyTo" class="chat-editor__reply">
            <span>回复 {{ replyTo.sender?.username || '用户' }}：{{ replyTo.text || '[附件消息]' }}</span>
            <button type="button" aria-label="取消回复" :disabled="busy" @click="emit('cancel-reply')">×</button>
        </div>
        <div class="chat-editor__compose">
            <div
                v-if="isGroup"
                ref="editorRef"
                class="chat-editor__input chat-editor__input--rich"
                :contenteditable="!disabled && !busy"
                :data-placeholder="messagePlaceholder"
                :data-empty="!text"
                role="textbox"
                aria-label="输入消息"
                aria-multiline="true"
                :aria-disabled="disabled || busy"
                :aria-autocomplete="mentionTrigger ? 'list' : undefined"
                :aria-controls="mentionTrigger ? mentionListId : undefined"
                :aria-activedescendant="mentionTrigger && mentionOptions.length ? `${mentionListId}-${mentionIndex}` : undefined"
                @beforeinput="onBeforeInput"
                @input="onInput"
                @compositionstart="startComposition"
                @compositionend="endComposition"
                @keydown="onKeydown"
                @click="refreshMentionPicker"
                @blur="closeMentionPicker"
                @copy="onClipboard"
                @cut="onClipboard"
                @dragstart.prevent
            ></div>
            <textarea
                v-else
                ref="editorRef"
                :value="text"
                class="chat-editor__input"
                :disabled="disabled || busy"
                :placeholder="messagePlaceholder"
                aria-label="输入消息"
                @input="text = $event.target.value"
                @compositionstart="startComposition"
                @compositionend="endComposition"
                @keydown="onKeydown"
            />
            <div v-if="mentionTrigger" class="chat-editor__mention-panel">
                <div v-if="!mentionOptions.length" class="chat-editor__mention-status" role="status">
                    {{ mentionStatus === 'loading' ? '正在加载群成员…' : mentionStatus === 'error' ? '成员加载失败，请重新输入 @' : '没有匹配的群成员' }}
                </div>
                <div :id="mentionListId" ref="mentionListRef" role="listbox" aria-label="选择要提及的群成员">
                    <div
                        v-for="(item, index) in mentionOptions"
                        :id="`${mentionListId}-${index}`"
                        :key="item.key"
                        role="option"
                        :aria-selected="index === mentionIndex"
                        class="chat-editor__mention-option"
                        @mousedown.prevent
                        @click="selectMention(item)"
                    >
                        <AiAvatar :name="item.name" :src="item.avatarUrl || ''" :size="26" aria-hidden="true" />
                        <span class="chat-editor__mention-name">{{ item.name }}</span>
                        <span v-if="item.account" class="chat-editor__mention-account" :title="item.account">{{ item.account }}</span>
                    </div>
                </div>
            </div>
            <div v-if="draftImageUrl" class="chat-editor__draft-image">
                <img :src="draftImageUrl" alt="待发送图片" />
                <button type="button" aria-label="移除图片" :disabled="busy" @click="clearDraftImage">×</button>
            </div>
        </div>

        <div class="chat-editor__footer">
            <span class="chat-editor__hint">
                {{ settingStore.sendKey === 'enter' ? 'Enter 发送 / Shift+Enter 换行' : 'Ctrl+Enter 发送' }}
            </span>
            <Button type="primary" size="small" class="chat-editor__send" :disabled="!canSend()" @click="send">
                发送
            </Button>
        </div>

        <MessageManager
            v-if="!capabilities.standaloneMessageWindow"
            :open="messageManagerOpen && !!userStore.userId && !!userStore.token"
            :chat-id="chatId"
            :locate-message="locateMessage"
            :load-snapshot="loadManagerSnapshot"
            :load-image="managerMedia.load"
            :can-use-image="managerMedia.canUse"
            :download-media="managerMedia.download"
            :connected="managerMedia.connected.value"
            :media-epoch="managerMedia.revision.value"
            :recalled-ids="chatStore.recalledMessageIdsByChat[chatId]"
            :live-records="managerLiveRecords"
            @close="messageManagerOpen = false"
        />

        <!-- 仅录音需要试听；截图直接进入图片草稿。 -->
        <AiAttachmentPreview
            v-if="preview"
            :open="previewOpen"
            kind="audio"
            :preview-url="preview.url"
            :duration="preview.duration"
            :sending="busy"
            title="试听语音"
            @update:open="cancelVoice"
            @send="sendPreview"
        />
    </div>
</template>

<style lang="less" scoped>
.chat-editor {
    position: relative;
    border-top: 1px solid var(--border-subtle);
    background: var(--bg-composer);
    flex-shrink: 0;
    min-width: 0;
    padding: 8px 16px 12px;

    &__resize {
        // 热区跨过分割线，平时不绘制额外手柄。
        position: absolute;
        z-index: 2;
        inset-inline: 0;
        top: -5px;
        height: 8px;
        cursor: ns-resize;
        touch-action: none;

        &::before {
            position: absolute;
            inset-inline: 0;
            top: 50%;
            height: 1px;
            content: '';
        }

        &:hover::before,
        &:active::before {
            background: var(--primary);
        }

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
            outline-offset: -2px;
        }
    }

    &__reply {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        color: var(--text-secondary);
        font-size: 12px;
        span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        button { border: 0; background: transparent; color: var(--text-secondary); cursor: pointer; }
    }

    &__toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 8px;
        padding-bottom: 6px;
    }

    &__tools {
        display: flex;
        align-items: center;
        gap: 2px;

        + .chat-editor__tools {
            padding-left: 8px;
            border-left: 1px solid var(--border-subtle);
        }
    }

    &__tool,
    &__more {
        position: relative;
    }

    &__tool-btn {
        display: flex;
        width: 28px;
        height: 28px;
        padding: 0;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: var(--r-chat-tool);
        background: transparent;
        color: var(--icon-toolbar);
        font-size: 16px;
        cursor: pointer;
        transition: background var(--d-fast) var(--ease), color var(--d-fast) var(--ease);

        &:not(:disabled):hover,
        &[aria-expanded='true'] {
            background: var(--primary-bg);
            color: var(--accent-ink);
        }

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
            outline-offset: 1px;
        }

        &:disabled {
            cursor: not-allowed;
            opacity: 0.6;
        }
    }

    &__tool-icon {
        width: 18px;
        height: 18px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    &__tool-busy {
        font-size: 16px;
        line-height: 1;
    }

    &__more {
        margin-left: auto;

        &[open] > summary {
            background: var(--primary-bg);
            color: var(--accent-ink);
        }
    }

    &__more-trigger {
        width: auto;
        padding: 0 8px;
        gap: 4px;
        font-size: 12px;
        font-weight: 600;
        list-style: none;

        &::-webkit-details-marker {
            display: none;
        }

        span {
            font-size: 18px;
        }
    }

    &__more-panel {
        position: absolute;
        right: 0;
        bottom: calc(100% + 4px);
        z-index: 100;
        display: grid;
        min-width: 128px;
        gap: 2px;
        padding: 4px;
        border: 1px solid var(--border);
        border-radius: var(--r-sm);
        background: var(--bg-content);
        box-shadow: var(--shadow-surface);
    }

    &__recording {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 10px;
        margin-bottom: 6px;
        border-radius: var(--r-sm);
        background: rgba(224, 93, 75, 0.1);
        color: var(--error);
        font-size: 13px;
        font-weight: 600;
    }

    &__recording-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--error);
        animation: chat-editor-blink 1s infinite;
    }

    &__emoji-panel {
        position: absolute;
        left: 0;
        bottom: 34px;
        z-index: 100;
    }

    &__compose {
        position: relative;
        display: flex;
        align-items: flex-start;
        gap: 8px;
    }

    &__mention-panel {
        position: absolute;
        left: 0;
        bottom: calc(100% + 4px);
        z-index: 90;
        width: min(280px, 100%);
        max-height: 196px;
        overflow-y: auto;
        padding: 4px;
        border: 1px solid var(--border);
        border-radius: var(--r-sm);
        background: var(--bg-content);
        color: var(--text);
        box-shadow: 0 2px 8px var(--shadow-input);
    }

    &__mention-option {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 5px 8px;
        border-radius: var(--r-sm);
        cursor: pointer;

        &:hover,
        &[aria-selected='true'] {
            background: var(--primary-bg);
        }
    }

    &__mention-name,
    &__mention-account {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &__mention-name {
        font-size: 13px;
    }

    &__mention-account {
        flex-shrink: 0;
        max-width: 50%;
        margin-left: auto;
        color: var(--text-muted);
        font-size: 11px;
    }

    &__mention-status {
        padding: 8px;
        color: var(--text-muted);
        font-size: 12px;
    }

    &__draft-image {
        position: relative;
        flex: 0 0 auto;
        margin: 4px 4px 4px 0;

        img {
            display: block;
            max-width: 100px;
            max-height: 76px;
            border-radius: var(--r-sm);
            object-fit: contain;
        }

        button {
            position: absolute;
            top: -5px;
            right: -5px;
            border: 1px solid var(--border);
            border-radius: 50%;
            background: var(--bg-content);
            color: var(--text);
            cursor: pointer;
        }
    }

    &__input {
        flex: 1;
        min-width: 0;
        display: block;
        width: 100%;
        height: var(--chat-input-height);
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
            color: var(--icon-toolbar);
            font-weight: 400;
            opacity: 1;
        }

        &:disabled,
        &[aria-disabled='true'] {
            cursor: not-allowed;
        }

        &--rich {
            position: relative;
            box-sizing: border-box;
            overflow-y: auto;
            padding: 2px;
            white-space: pre-wrap;
            overflow-wrap: anywhere;

            &[data-empty='true']::before {
                position: absolute;
                color: var(--icon-toolbar);
                font-weight: 400;
                content: attr(data-placeholder);
                pointer-events: none;
            }
        }
    }

    :deep(.chat-editor__mention-atom) {
        display: inline-block;
        max-width: 100%;
        white-space: pre-wrap;
    }

    :deep(.chat-editor__mention-label) {
        border-radius: var(--r-sm);
        background: var(--primary-bg);
        color: var(--text);
        font-weight: 700;
    }

    &__footer {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 12px;
    }

    &__footer &__send {
        min-width: 72px;
        min-height: 32px;
        color: var(--chat-send-text);
        background: var(--primary);
        border: 0;
        border-radius: var(--r-chat-send);
        box-shadow: none;
        font-weight: 700;

        &:not(:disabled):hover {
            background: var(--chat-send-hover);
            box-shadow: none;
        }

        &:not(:disabled):active {
            background: var(--accent-ink);
            box-shadow: none;
        }

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
            outline-offset: 2px;
        }

        &:disabled {
            color: var(--text-on-disabled);
            background: var(--chat-send-disabled-bg);
            opacity: 1;
        }
    }

    &__hint {
        margin-right: auto;
        font-size: 12px;
        color: var(--text-disabled);
    }
}

@keyframes chat-editor-blink {
    0%,
    100% {
        opacity: 1;
    }
    50% {
        opacity: 0.3;
    }
}
</style>
