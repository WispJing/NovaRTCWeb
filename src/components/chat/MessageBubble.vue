<script setup>
// 消息气泡：文本/图片/图文/系统/不支持类型
// 悬停操作：复制可用，撤回/转发/引用/删除后端待补

import { computed } from 'vue';
import { Tooltip } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import { pendingFeature } from '@/utils/pending.js';

const props = defineProps({
    message: { type: Object, required: true },
    myId: { type: String, default: '' },
    // 群聊中显示发送者昵称
    showName: { type: Boolean, default: false },
});

const isMine = computed(() => props.message.sender && props.message.sender.userId === props.myId);

const unsupported = computed(() =>
    ['video', 'audio', 'file', 'unknown'].includes(props.message.type)
);

const statusText = computed(() => {
    if (!isMine.value) return '';
    if (props.message.status === 'sending') return '发送中…';
    if (props.message.status === 'failed') return '发送失败';
    // 群聊后端恒返回 read=FALSE，无已读回执语义，不展示
    if (props.message.isGroup) return '';
    if (props.message.read === true) return '已读';
    if (props.message.read === false) return '未读';
    return '';
});

function copyText() {
    const text = props.message.text || '';
    if (!text) return;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text).catch(() => {});
    }
}

function pending(key) {
    const names = {
        undo: '消息撤回',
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
                    <Tooltip title="撤回" placement="top">
                        <button class="msg-actions__btn" @click="pending('undo')">↩️</button>
                    </Tooltip>
                    <Tooltip title="转发" placement="top">
                        <button class="msg-actions__btn" @click="pending('forward')">📤</button>
                    </Tooltip>
                    <Tooltip title="引用" placement="top">
                        <button class="msg-actions__btn" @click="pending('quote')">💬</button>
                    </Tooltip>
                    <Tooltip title="删除" placement="top">
                        <button class="msg-actions__btn" @click="pending('remove')">🗑️</button>
                    </Tooltip>
                </div>

                <div class="bubble" :class="{ 'bubble--mine': isMine }">
                    <!-- 文本 / 图文 -->
                    <div v-if="message.text" class="bubble__text">{{ message.text }}</div>

                    <!-- 图片 / 图文 -->
                    <a
                        v-if="message.imageUrl"
                        class="bubble__image"
                        :href="message.imageUrl"
                        target="_blank"
                        rel="noopener"
                    >
                        <img :src="message.imageUrl" :alt="message.imageDescription || '图片'" />
                    </a>

                    <!-- 后端暂无对应内容结构的消息类型 -->
                    <div v-if="unsupported" class="bubble__unsupported">
                        [{{ message.type }} 消息] 该类型暂不支持展示
                    </div>
                </div>

                <div v-if="isMine" class="msg-row__meta">
                    <span
                        v-if="statusText"
                        class="msg-row__status"
                        :class="{
                            'msg-row__status--failed': message.status === 'failed',
                            'msg-row__status--read': message.read === true,
                        }"
                    >
                        {{ statusText }}
                    </span>
                </div>
            </div>
        </div>
    </div>
</template>

<style lang="less" scoped>
.msg-system {
    display: flex;
    justify-content: center;
    padding: 6px 0;

    span {
        padding: 3px 12px;
        border-radius: 999px;
        background: rgba(196, 184, 158, 0.25);
        color: var(--text-muted);
        font-size: 12px;
    }
}

.msg-row {
    display: flex;
    gap: 10px;
    padding: 6px 0;

    &__avatar {
        margin-top: 2px;
    }

    &__main {
        max-width: 62%;
        min-width: 0;
        display: flex;
        flex-direction: column;
    }

    &__name {
        font-size: 12px;
        color: var(--text-secondary);
        margin-bottom: 3px;
    }

    &__line {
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

    &--mine {
        flex-direction: row-reverse;

        .msg-row__main {
            align-items: flex-end;
        }

        .msg-row__line {
            flex-direction: row-reverse;
        }

        .msg-actions {
            order: 1;
        }
    }
}

.msg-actions {
    display: none;
    align-items: center;
    gap: 2px;
    order: -1;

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
            background: rgba(196, 184, 158, 0.3);
        }
    }
}

.msg-row:hover .msg-actions {
    display: flex;
}

.bubble {
    padding: 9px 13px;
    border-radius: var(--r-base);
    background: #fff;
    border: 2px solid var(--border);
    color: var(--text-body);
    font-size: 14px;
    line-height: 1.55;
    word-break: break-word;
    overflow-wrap: anywhere;

    &--mine {
        background: var(--primary-bg);
        border-color: #bfe9e2;
    }

    &__text {
        white-space: pre-wrap;
    }

    &__image {
        display: block;

        img {
            max-width: 220px;
            max-height: 220px;
            border-radius: var(--r-sm);
            display: block;
        }
    }

    &__text + &__image {
        margin-top: 6px;
    }

    &__unsupported {
        color: var(--text-secondary);
        font-size: 13px;
    }
}
</style>
