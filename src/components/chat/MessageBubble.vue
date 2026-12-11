<script setup>
// 消息气泡：文本/图片/图文/视频/语音/文件/撤回占位/系统/未知类型
// 悬停操作：支持转发、引用和撤回，删除仍待补。
// 失败重试：自己发送失败的消息显示「↻ 重试」，按原内容重新组帧发送

import { computed, ref } from 'vue';
import { Button, Image, Modal, Notification, Tooltip } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import { pendingFeature } from '@/utils/pending.js';
import { formatBytes } from '@/utils/upload.js';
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
const canReference = computed(() => props.message.status === 'sent' && !!props.message.messageId
    && ['text', 'image', 'textAndImage', 'video', 'audio', 'file'].includes(props.message.type));
const replyTarget = computed(() => (chatStore.messagesByChat[props.message.chatId] || [])
    .find((item) => item.messageId === props.message.replyMessageId));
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
    // 群聊后端恒返回 read=FALSE，无已读回执语义，不展示
    if (props.message.isGroup) return '';
    if (props.message.read === true) return '已读';
    if (props.message.read === false) return '未读';
    return '';
});

const recallConfirmOpen = ref(false);

function copyText() {
    const text = props.message.text || '';
    if (!text) return;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text).catch(() => {});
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
                <!-- 悬停操作（自己：撤回/转发/引用/删除；对方：复制/转发/引用/删除） -->
                <div class="msg-actions">
                    <Tooltip v-if="message.text" title="复制" placement="top">
                        <button class="msg-actions__btn" @click="copyText">📋</button>
                    </Tooltip>
                    <Tooltip v-if="canRecall" title="撤回" placement="top">
                        <button class="msg-actions__btn" @click="recallConfirmOpen = true">↩️</button>
                    </Tooltip>
                    <Tooltip v-if="canReference" title="转发" placement="top">
                        <button class="msg-actions__btn" @click="forward">📤</button>
                    </Tooltip>
                    <Tooltip v-if="canReference" title="引用" placement="top">
                        <button class="msg-actions__btn" @click="emit('quote', message)">💬</button>
                    </Tooltip>
                    <Tooltip title="删除" placement="top">
                        <button class="msg-actions__btn" @click="pending('remove')">🗑️</button>
                    </Tooltip>
                </div>

                <div class="bubble" :class="{ 'bubble--mine': isMine }">
                    <div v-if="message.forwardMessageId" class="bubble__reference">转发消息</div>
                    <div v-if="message.replyMessageId" class="bubble__reference">{{ replySummary }}</div>
                    <!-- 文本 / 图文 -->
                    <div v-if="message.text" class="bubble__text"><span v-for="(part, index) in textParts" :key="index" :class="{ 'bubble__mention': part.mention }">{{ part.text }}</span></div>

                    <!-- 图片 / 图文 -->
                    <button
                        v-if="message.imageUrl"
                        type="button"
                        class="bubble__image"
                        aria-label="预览图片"
                        @click="emit('previewImage')"
                    >
                        <Image
                            :src="message.imageUrl"
                            :alt="message.imageDescription || '图片'"
                            :preview="false"
                        />
                    </button>

                    <!-- 视频消息 -->
                    <video
                        v-if="message.type === 'video'"
                        class="bubble__video"
                        :src="message.fileUrl"
                        controls
                        preload="metadata"
                    />

                    <!-- 语音消息 -->
                    <div v-if="message.type === 'audio'" class="bubble__audio">
                        <audio :src="message.fileUrl" controls />
                        <span v-if="message.duration > 0" class="bubble__audio-duration">
                            {{ message.duration }}″
                        </span>
                    </div>

                    <!-- 文件消息 -->
                    <div v-if="message.type === 'file'" class="bubble__file">
                        <div class="bubble__file-icon">📄</div>
                        <div class="bubble__file-info">
                            <div class="bubble__file-name">{{ message.fileName || '文件' }}</div>
                            <div class="bubble__file-size">{{ formatBytes(message.fileSize) }}</div>
                        </div>
                        <a
                            class="bubble__file-download"
                            :href="message.fileUrl"
                            target="_blank"
                            rel="noopener"
                        >
                            下载
                        </a>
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
    <Modal
        :open="recallConfirmOpen"
        title="撤回消息"
        :width="340"
        @close="recallConfirmOpen = false"
    >
        <p class="recall-confirm">
            确定撤回这条消息吗？撤回后不可恢复，消息中的文件也会被删除。
        </p>
        <template #footer>
            <Button size="small" @click="recallConfirmOpen = false">取消</Button>
            <Button type="primary" size="small" @click="confirmRecall">撤回</Button>
        </template>
    </Modal>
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
.recall-confirm {
    margin: 0;
    font-size: 13px;
    color: var(--text-body);
    line-height: 1.6;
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
            right: calc(100% + 6px);
        }
    }
}

.msg-actions {
    // 悬停操作栏不参与消息布局，避免图片因可用宽度变化而缩放
    position: absolute;
    left: calc(100% + 6px);
    bottom: 0;
    display: none;
    align-items: center;
    gap: 2px;

    &__btn {
        display: flex;
        width: 24px;
        height: 24px;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: 8px;
        background: transparent;
        font-size: 13px;
        cursor: pointer;
        transition: background var(--d-fast) var(--ease);

        &:hover {
            background: var(--bg-inset);
        }
    }
}

.msg-row:hover .msg-actions {
    display: flex;
}

.bubble {
    padding: 9px 13px;
    border-radius: var(--r-base);
    background: var(--bubble-peer-bg);
    border: 1px solid var(--bubble-peer-border);
    color: var(--text);
    font-size: 14px;
    line-height: 1.55;
    word-break: break-word;
    overflow-wrap: anywhere;

    &--mine {
        background: var(--bubble-mine-bg);
        border-color: var(--bubble-mine-border);
        color: var(--bubble-mine-text);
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
        display: inline-flex;
        max-width: 220px;
        padding: 0;
        border: 0;
        border-radius: var(--r-sm);
        background: transparent;
        cursor: zoom-in;

        :deep(.animal-image) {
            max-width: 100%;
            padding: 0;
            border-radius: var(--r-sm);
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
