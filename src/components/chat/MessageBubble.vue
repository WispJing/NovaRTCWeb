<script setup>
// 消息气泡：文本/图片/图文/视频/语音/文件/撤回占位/系统/未知类型
// 悬停操作：支持转发、引用和撤回，删除仍待补。
// 失败重试：自己发送失败的消息显示「↻ 重试」，按原内容重新组帧发送

import { computed, ref } from 'vue';
import { Button, Image, Notification, Progress, Tooltip } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AppDialog from '@/components/common/AppDialog.vue';
import { useMediaResource } from '@/composables/useMediaResource.js';
import { pendingFeature } from '@/utils/pending.js';
import { formatBytes } from '@/utils/upload.js';
import { getPlatform } from '@/platform/index.js';
import { useChatStore } from '@/stores/chat.js';

// 撤回时限：与后端一致（2 分钟）
const RECALL_WINDOW_MS = 2 * 60 * 1000;

const props = defineProps({
    message: { type: Object, required: true },
    myId: { type: String, default: '' },
    // 群聊中显示发送者昵称
    showName: { type: Boolean, default: false },
});

const emit = defineEmits(['previewImage', 'forward', 'quote']);

const chatStore = useChatStore();

const isMine = computed(() => props.message.sender && props.message.sender.userId === props.myId);

// 用发送时记录的 UTF-16 区间拆正文，不把手打或转发的普通 @ 字样当作提及。
const textParts = computed(() => {
    const { mentionSpans, isGroup, forwardMessageId } = props.message;
    const text = props.message.text || '';
    if (!isGroup || forwardMessageId || !Array.isArray(mentionSpans) || !mentionSpans.length) {
        return [{ text, mention: false }];
    }
    const parts = [];
    let cursor = 0;
    for (const span of mentionSpans) {
        const { start, length } = span || {};
        if (!Number.isInteger(start) || !Number.isInteger(length) || start < cursor
            || length < 2 || start + length > text.length || text[start] !== '@') continue;
        if (start > cursor) parts.push({ text: text.slice(cursor, start), mention: false });
        cursor = start + length;
        parts.push({ text: text.slice(start, cursor), mention: true });
    }
    if (cursor < text.length) parts.push({ text: text.slice(cursor), mention: false });
    return parts;
});

const unsupported = computed(() => props.message.type === 'unknown');
const imageOnly = computed(() => props.message.type === 'image' && props.message.imageUrl
    && !props.message.text && !props.message.forwardMessageId && !props.message.replyMessageId);
const {
    placeholder, player, canUseMedia, isImage, mediaSrc, mediaState, percent, loadedBytes,
    loadMedia, cancelMedia, onMediaError,
} = useMediaResource(() => props.message);
const mediaLabel = computed(() => ({
    image: '图片', textAndImage: '图片', video: '视频', audio: '语音', file: '文件',
})[props.message.type]);
const canReference = computed(() => props.message.status === 'sent' && !!props.message.messageId
    && ['text', 'image', 'textAndImage', 'video', 'audio', 'file'].includes(props.message.type));
const replyTarget = computed(() => chatStore.findMessage(props.message.chatId, props.message.replyMessageId));
const replySummary = computed(() => {
    const target = replyTarget.value;
    const summary = props.message.replySummary;
    const recalled = (chatStore.recalledMessageIdsByChat[props.message.chatId] || []).includes(props.message.replyMessageId);
    if (recalled || target?.type === 'recall' || summary?.recalled) return '原消息已撤回';
    if (target) {
        const content = target.text || ({ image: '[图片]', video: '[视频]', audio: '[语音]', file: '[文件]' }[target.type] || '[消息]');
        return `${target.sender?.username || '用户'}：${content}`;
    }
    if (!summary || summary.messageId !== props.message.replyMessageId) return '原消息不可用或未加载';
    const content = summary.messageText || ({ IMAGE: '[图片]', TEXT_AND_IMAGE: '[图文]', VIDEO: '[视频]', AUDIO: '[语音]', FILE: '[文件]' }[summary.messageType] || '[消息]');
    return `${summary.senderName || '用户'}：${content}`;
});

// 撤回入口可见性：仅自己的普通消息且在 2 分钟窗口内（服务端仍会二次校验）
const canRecall = computed(() => {
    if (!isMine.value) return false;
    if (!props.message.messageId || props.message.status !== 'sent') return false;
    if (['recall', 'system', 'unknown'].includes(props.message.type)) return false;
    return Date.now() - (props.message.timestamp || 0) <= RECALL_WINDOW_MS;
});

// 撤回提示文案：区分自己撤回与对方撤回
const recallText = computed(() =>
    props.message.operatorId && props.message.operatorId === props.myId
        ? '你撤回了一条消息'
        : '对方撤回了一条消息'
);

const statusText = computed(() => {
    if (!isMine.value) return '';
    if (props.message.status === 'sending') return '发送中…';
    if (props.message.status === 'failed') return '发送失败';
    if (props.message.status === 'unknown') return '发送结果未知，请检查聊天记录';
    // 单聊回执可能乱序，已读优先；没有设备确认时只显示服务端已保存。
    if (props.message.isGroup || props.message.status !== 'sent' || !props.message.messageId) return '';
    if (props.message.read === true) return '已读';
    return props.message.delivered === true ? '已送达' : '已发送';
});

const recallConfirmOpen = ref(false);

async function copyText() {
    const text = props.message.text || '';
    if (!text) return;
    const platform = getPlatform();
    if (!platform.capabilities.clipboardWrite) {
        Notification.warning({ message: '当前环境不支持自动复制，请手动复制', position: 'topRight' });
        return;
    }
    try {
        await platform.clipboard.writeText(text);
    } catch {
        Notification.error({ message: '复制失败，请检查剪贴板权限', position: 'topRight' });
    }
}

const downloading = ref(false);

async function downloadAttachment() {
    if (downloading.value || !canUseMedia.value) return;
    downloading.value = true;
    try {
        // 用户明确另存的任务不跟随虚拟列表中的气泡卸载而取消。
        await chatStore.downloadMedia(props.message);
    } catch (error) {
        if (error?.name === 'AbortError') return;
        Notification.error({ message: '附件下载失败', description: '请稍后重试', position: 'topRight' });
    } finally {
        downloading.value = false;
    }
}

function forward() {
    if (props.message.type !== 'text') {
        Notification.warning({ message: '暂不支持转发附件', description: '目前仅支持转发纯文本消息', position: 'topRight' });
        return;
    }
    emit('forward', props.message);
}

function retry() {
    chatStore.retryMessage(props.message.messageId || props.message.localId);
}

async function confirmRecall() {
    recallConfirmOpen.value = false;
    try {
        await chatStore.recallMessage(props.message.messageId);
    } catch {
        // 错误提示由 request.js 统一处理（如「已超过撤回时限」）
    }
}

function pending(key) {
    const names = {
        forward: '消息转发',
        quote: '引用消息',
        remove: '消息删除',
    };
    pendingFeature(names[key] || key);
}
</script>

<template>
    <!-- 系统消息：居中灰色条 -->
    <div v-if="message.type === 'system'" class="msg-system">
        <span>{{ message.text || '系统消息' }}</span>
    </div>

    <!-- 撤回占位：居中灰色条，文案区分自己/对方 -->
    <div v-else-if="message.type === 'recall'" class="msg-system">
        <span>{{ recallText }}</span>
    </div>

    <div v-else class="msg-row" :class="{ 'msg-row--mine': isMine }">
        <AiAvatar
            class="msg-row__avatar"
            :name="message.sender ? message.sender.username : ''"
            :src="message.sender ? message.sender.avatarUrl : ''"
            :size="36"
        />

        <div class="msg-row__main">
            <div v-if="showName && !isMine" class="msg-row__name">
                {{ message.sender ? message.sender.username : '' }}
            </div>

            <div class="msg-row__line">
                <div class="msg-actions" role="group" aria-label="消息快捷操作">
                    <Tooltip v-if="message.text" title="复制" placement="top">
                        <button type="button" class="msg-actions__btn" aria-label="复制" @click="copyText">
                            <svg class="msg-actions__icon" viewBox="0 0 24 24" aria-hidden="true">
                                <rect x="8" y="8" width="12" height="12" rx="2" />
                                <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                            </svg>
                        </button>
                    </Tooltip>
                    <Tooltip v-if="canUseMedia" title="下载附件" placement="top">
                        <button type="button" class="msg-actions__btn" aria-label="下载附件" :disabled="downloading" @click="downloadAttachment">
                            <svg class="msg-actions__icon" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M12 4v11m-4-4 4 4 4-4M5 16v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
                            </svg>
                        </button>
                    </Tooltip>
                    <Tooltip v-if="canRecall" title="撤回" placement="top">
                        <button type="button" class="msg-actions__btn" aria-label="撤回" @click="recallConfirmOpen = true">
                            <svg class="msg-actions__icon" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="m9 6-5 5 5 5M4 11h11a5 5 0 0 1 5 5v2" />
                            </svg>
                        </button>
                    </Tooltip>
                    <Tooltip v-if="canReference" title="转发" placement="top">
                        <button type="button" class="msg-actions__btn" aria-label="转发" @click="forward">
                            <svg class="msg-actions__icon" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="m15 6 5 5-5 5m5-5H9a5 5 0 0 0-5 5v2" />
                            </svg>
                        </button>
                    </Tooltip>
                    <Tooltip v-if="canReference" title="引用" placement="top">
                        <button type="button" class="msg-actions__btn" aria-label="引用" @click="emit('quote', message)">
                            <svg class="msg-actions__icon" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M20 5H4v11h4v4l5-4h7zM8 9h8m-8 3h5" />
                            </svg>
                        </button>
                    </Tooltip>
                    <Tooltip title="删除" placement="top">
                        <button type="button" class="msg-actions__btn msg-actions__btn--danger" aria-label="删除" @click="pending('remove')">
                            <svg class="msg-actions__icon" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v6m4-6v6" />
                            </svg>
                        </button>
                    </Tooltip>
                </div>

                <div class="bubble" :class="{ 'bubble--mine': isMine, 'bubble--image-only': imageOnly, 'bubble--image-with-content': message.imageUrl && !imageOnly }">
                    <div v-if="message.forwardMessageId" class="bubble__reference">转发消息</div>
                    <div v-if="message.replyMessageId" class="bubble__reference">{{ replySummary }}</div>
                    <!-- 文本 / 图文 -->
                    <div v-if="message.text" class="bubble__text"><span v-for="(part, index) in textParts" :key="index" :class="{ 'bubble__mention': part.mention }">{{ part.text }}</span></div>

                    <div v-if="mediaLabel && !canUseMedia" class="bubble__unsupported">[{{ mediaLabel }}暂不可用]</div>
                    <div
                        v-else-if="mediaLabel && message.type !== 'file' && !mediaSrc"
                        ref="placeholder"
                        class="bubble__media"
                        :class="{ 'bubble__image': isImage, 'bubble__video': message.type === 'video' }"
                    >
                        <template v-if="mediaState === 'loading'">
                            <Progress v-if="percent !== null" class="bubble__progress" size="small" :percent="percent" />
                            <span v-else>{{ loadedBytes ? formatBytes(loadedBytes) : '加载中…' }}</span>
                            <Button type="text" size="small" @click="cancelMedia">取消</Button>
                        </template>
                        <Button v-else type="text" size="small" @click="loadMedia">
                            {{ mediaState === 'retry' ? '重新加载' : isImage ? '加载' : '播放' }}{{ mediaLabel }}
                        </Button>
                    </div>

                    <!-- 图片 / 图文 -->
                    <button
                        v-else-if="isImage"
                        type="button"
                        class="bubble__image"
                        aria-label="预览图片"
                        @click="canUseMedia && emit('previewImage')"
                    >
                        <Image
                            :src="mediaSrc"
                            :alt="message.imageDescription || '图片'"
                            :preview="false"
                            @error="onMediaError"
                        />
                    </button>

                    <!-- 视频消息 -->
                    <video
                        v-else-if="message.type === 'video'"
                        ref="player"
                        class="bubble__video"
                        :src="mediaSrc"
                        controls
                        controlslist="nodownload"
                        autoplay
                        playsinline
                        @error="onMediaError"
                    />

                    <!-- 语音消息 -->
                    <div v-else-if="message.type === 'audio'" class="bubble__audio">
                        <audio ref="player" :src="mediaSrc" controls controlslist="nodownload" autoplay @error="onMediaError" />
                        <span v-if="message.duration > 0" class="bubble__audio-duration">
                            {{ message.duration }}″
                        </span>
                    </div>

                    <!-- 文件消息 -->
                    <div v-else-if="message.type === 'file'" class="bubble__file">
                        <div class="bubble__file-icon">📄</div>
                        <div class="bubble__file-info">
                            <div class="bubble__file-name">{{ message.fileName || '文件' }}</div>
                            <div class="bubble__file-size">{{ formatBytes(message.fileSize) }}</div>
                        </div>
                        <button
                            class="bubble__file-download"
                            type="button"
                            :disabled="downloading || !canUseMedia"
                            @click="downloadAttachment"
                        >
                            {{ downloading ? '下载中…' : '下载' }}
                        </button>
                    </div>

                    <!-- 未知消息类型 -->
                    <div v-if="unsupported" class="bubble__unsupported">
                        [{{ message.type }} 消息] 该类型暂不支持展示
                    </div>
                </div>

                <div v-if="isMine" class="msg-row__meta">
                    <span
                        v-if="statusText"
                        class="msg-row__status"
                        :class="{
                            'msg-row__status--failed': ['failed', 'unknown'].includes(message.status),
                            'msg-row__status--read': message.read === true,
                        }"
                    >
                        {{ statusText }}
                    </span>
                    <!-- 发送失败重试：按原内容重新组帧发送 -->
                    <button
                        v-if="message.status === 'failed'"
                        class="msg-row__retry"
                        @click="retry"
                    >
                        ↻ 重试
                    </button>
                </div>
            </div>
        </div>
    </div>

    <!-- 撤回确认：撤回后消息与关联文件均不可恢复 -->
    <AppDialog
        :open="recallConfirmOpen"
        title="撤回消息"
        :width="360"
        message="确定撤回这条消息吗？撤回后不可恢复，消息中的文件也会被删除。"
        confirm-text="撤回"
        cancel-text="取消"
        danger
        @close="recallConfirmOpen = false"
        @confirm="confirmRecall"
    />
</template>

<style lang="less" scoped>
.bubble__reference {
    max-width: 320px;
    margin-bottom: 6px;
    padding: 5px 8px;
    border-left: 3px solid var(--border-strong);
    color: var(--text-secondary);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.msg-system {
    display: flex;
    justify-content: center;
    padding: 6px 0;

    span {
        padding: 3px 12px;
        border-radius: 999px;
        background: var(--bg-hover);
        color: var(--text-muted);
        font-size: 12px;
    }
}

.msg-row {
    container-type: inline-size;
    display: flex;
    gap: 12px;
    padding: 7px 0;

    &__avatar {
        margin-top: 2px;
    }

    &__main {
        max-width: 62%;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    &__name {
        margin-inline: 4px;
        font-size: 12px;
        line-height: 1.4;
        color: var(--text-body);
        .ellipsis();
    }

    &__line {
        position: relative;
        display: flex;
        align-items: flex-end;
        gap: 6px;
    }

    &__meta {
        align-self: flex-end;
        margin-bottom: 4px;
    }

    &__status {
        font-size: 11px;
        color: var(--text-secondary);
        white-space: nowrap;

        &--read {
            color: var(--primary-active);
        }

        &--failed {
            color: var(--error);
        }
    }

    &__retry {
        border: none;
        background: transparent;
        font-size: 12px;
        font-weight: 700;
        color: var(--error);
        cursor: pointer;
        padding: 0;
        margin-left: 6px;

        &:hover {
            text-decoration: underline;
        }
    }

    &--mine {
        flex-direction: row-reverse;

        .msg-row__main {
            align-items: flex-end;
        }

        .msg-row__line {
            flex-direction: row-reverse;
        }

        .msg-actions {
            left: auto;
            right: calc(100% + 8px);

            &::before {
                left: 100%;
                right: auto;
            }
        }
    }
}

.msg-actions {
    // 绝对定位不占消息宽度；伪元素连接工具条与气泡，跨过间隔时不闪退。
    position: absolute;
    z-index: 2;
    left: calc(100% + 8px);
    bottom: 0;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    width: max-content;
    border: 1px solid var(--border);
    border-radius: var(--r-pill);
    background: var(--bg-content);
    box-shadow: var(--shadow-chat-actions);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--d-fast) var(--ease);

    &::before {
        position: absolute;
        inset-block: 0;
        right: 100%;
        width: 9px;
        content: '';
    }

    &__btn {
        display: grid;
        width: 26px;
        height: 26px;
        padding: 0;
        place-items: center;
        border: 0;
        border-radius: var(--r-pill);
        background: transparent;
        color: var(--chat-action-ink);
        cursor: pointer;
        transition: background var(--d-fast) var(--ease), color var(--d-fast) var(--ease);

        &:not(:disabled):hover,
        &:focus-visible {
            background: var(--primary-bg);
            color: var(--action-hover-ink, var(--primary));
        }

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
        }

        &:disabled {
            cursor: progress;
            opacity: 0.55;
        }

        &--danger {
            --action-hover-ink: var(--chat-action-danger);
        }
    }

    &__icon {
        width: 16px;
        height: 16px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
        stroke-linejoin: round;
    }
}

// 整行（含头像和气泡两侧留白）均可唤出快捷操作，键盘聚焦时同样保留。
.msg-row:hover .msg-actions,
.msg-row:focus-within .msg-actions {
    opacity: 1;
    pointer-events: auto;
}

// 窄聊天栏优先把操作条放在气泡上沿，避免被滚动容器横向裁切。
@container (max-width: 640px) {
    .msg-row .msg-actions {
        left: 0;
        bottom: calc(100% - 3px);

        &::before {
            display: none;
        }
    }

    .msg-row--mine .msg-actions {
        right: 0;
        left: auto;
    }
}

.bubble {
    --message-edge: var(--bubble-peer-border);
    min-width: 36px;
    padding: 8px 14px;
    border: 1px solid var(--message-edge);
    border-radius: var(--r-bubble-tip) var(--r-bubble) var(--r-bubble) var(--r-bubble);
    background: var(--bubble-peer-bg);
    color: var(--text);
    font-size: 14px;
    line-height: 1.55;
    word-break: break-word;
    overflow-wrap: anywhere;

    &--mine {
        --message-edge: var(--bubble-mine-border);
        border-radius: var(--r-bubble) var(--r-bubble-tip) var(--r-bubble) var(--r-bubble);
        background: var(--bubble-mine-bg);
        color: var(--bubble-mine-text);
    }

    &--image-only {
        // 在外层也限制宽度，避免原图的固有宽度撑开透明气泡。
        min-width: 0;
        max-width: 222px;
        padding: 0;
        border: 0;
        background: transparent;
    }

    &--image-with-content {
        // 222px 缩略图 + 两侧各 14px 内边距与 1px 边框。
        max-width: 252px;
    }

    &--mine&--image-only &__image {
        margin-inline-start: auto;
    }

    &__text {
        white-space: pre-wrap;
    }

    &__mention {
        color: var(--text);
        color: color-mix(in srgb, var(--primary-active) 45%, var(--text) 55%);
        font-weight: 700;
    }

    &__image {
        display: block;
        width: fit-content;
        max-width: min(222px, 100%);
        padding: 0;
        border: 1px solid var(--message-edge);
        border-radius: var(--r-sm);
        overflow: hidden;
        background: transparent;
        box-shadow: var(--shadow-chat-image);
        cursor: zoom-in;

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
            outline-offset: 2px;
        }

        :deep(.animal-image) {
            display: block;
            max-width: 100%;
            padding: 0;
            border-radius: 0;
            box-shadow: none;
        }

        :deep(.animal-image__img) {
            width: auto;
            height: auto;
            max-width: min(220px, 100%);
            max-height: 220px;
            object-fit: contain;
        }
    }

    &__reference + &__image,
    &__text + &__image {
        margin-top: 6px;
    }

    &__unsupported {
        color: var(--text-secondary);
        font-size: 13px;
    }

    &__video {
        display: block;
        max-width: min(260px, 100%);
        max-height: 220px;
        border-radius: var(--r-sm);
        background: #000;
    }

    &__media {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 220px;
        max-width: 100%;
        min-height: 32px;
        color: var(--text-secondary);
        font-size: 12px;
        cursor: default;

        &.bubble__image, &.bubble__video {
            min-height: 148px;
            background: var(--bg-content);
        }

        &.bubble__video {
            width: 260px;
        }
    }

    &__progress {
        flex: 1;
        min-width: 0;
        max-width: 120px;
    }

    &__audio {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 220px;
        max-width: 100%;
        flex-wrap: wrap;

        audio {
            flex: 1;
            min-width: min(145px, 100%);
            max-width: 100%;
            height: 32px;
        }
    }

    &__audio-duration {
        font-size: 12px;
        color: var(--text-secondary);
        white-space: nowrap;
    }

    &__file {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 280px;
        max-width: 100%;
    }

    &__file-icon {
        font-size: 26px;
        line-height: 1;
    }

    &__file-info {
        flex: 1;
        min-width: 0;
    }

    &__file-name {
        font-size: 13px;
        font-weight: 600;
        color: var(--text);
        .ellipsis();
    }

    &__file-size {
        font-size: 12px;
        color: var(--text-secondary);
        margin-top: 2px;
    }

    &__file-download {
        flex-shrink: 0;
        background: transparent;
        cursor: pointer;
        font-size: 12px;
        font-weight: 700;
        color: var(--accent-ink);
        text-decoration: none;
        padding: 4px 10px;
        border-radius: var(--r-sm);
        border: 2px solid var(--primary);
        transition: all var(--d-fast) var(--ease);

        &:hover {
            background: var(--primary-bg);
        }
    }
}
</style>
