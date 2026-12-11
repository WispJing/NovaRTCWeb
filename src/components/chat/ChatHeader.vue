<script setup>
// 聊天区头部：标题/在线状态/音视频通话/群管理入口

import { computed } from 'vue';
import { Button, Tooltip } from 'animal-island-vue';
import { useContactStore } from '@/stores/contact.js';
import { pendingFeature } from '@/utils/pending.js';

const props = defineProps({
    chat: { type: Object, default: null },
    panelOpen: { type: Boolean, default: false },
});

const emit = defineEmits(['togglePanel', 'openProfile']);
const contacts = useContactStore();
const userNum = computed(() => props.chat?.targetUserNum
    || contacts.contacts.find((contact) => contact.userId === props.chat?.targetUserId)?.userNum
    || '');

function call(type) {
    pendingFeature(type === 'voice' ? '语音通话' : '视频通话');
}

</script>

<template>
    <div v-if="chat" class="chat-header">
        <div class="chat-header__info">
            <div class="chat-header__title">
                {{ chat.title }}
                <span v-if="chat.chatType === 'group' && chat.memberCount" class="chat-header__count">
                    ({{ chat.onlineCount || 0 }}/{{ chat.memberCount }})
                </span>
            </div>
            <div class="chat-header__status">
                <template v-if="chat.chatType === 'single'">
                    <span v-if="chat.online" class="chat-header__online">● 在线</span>
                    <span v-else class="chat-header__offline">○ 离线</span>
                    <span v-if="userNum"> · {{ userNum }}</span>
                </template>
                <template v-else>群聊 · {{ chat.groupNum }}</template>
            </div>
        </div>

        <div class="chat-header__actions">
            <div class="chat-header__calls" role="group" aria-label="通话">
                <Tooltip title="语音通话" placement="bottom">
                    <Button type="text" size="small" class="chat-header__action ai-pending-btn" aria-label="语音通话" @click="call('voice')">
                        <svg class="chat-header__icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M8 3H5a2 2 0 0 0-2 2c0 8.8 7.2 16 16 16a2 2 0 0 0 2-2v-3l-5-2-2 2a12 12 0 0 1-6-6l2-2-2-5Z" />
                        </svg>
                    </Button>
                </Tooltip>
                <Tooltip title="视频通话" placement="bottom">
                    <Button type="text" size="small" class="chat-header__action ai-pending-btn" aria-label="视频通话" @click="call('video')">
                        <svg class="chat-header__icon" viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="3" y="6" width="13" height="12" rx="2" />
                            <path d="m16 10 5-3v10l-5-3" />
                        </svg>
                    </Button>
                </Tooltip>
            </div>
            <Tooltip v-if="chat.chatType === 'group'" :title="panelOpen ? '关闭群设置' : '群设置'" placement="bottom">
                <Button
                    type="text"
                    size="small"
                    class="chat-header__action"
                    :aria-label="panelOpen ? '关闭群设置' : '群设置'"
                    :aria-expanded="panelOpen"
                    @click="emit('togglePanel')"
                >
                    <svg class="chat-header__icon" viewBox="0 0 24 24" aria-hidden="true">
                        <path v-if="panelOpen" d="m6 6 12 12M18 6 6 18" />
                        <template v-else>
                            <circle cx="9" cy="8" r="3" />
                            <path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 5a3 3 0 0 1 0 6m5 9v-2a4 4 0 0 0-3-3.9" />
                        </template>
                    </svg>
                </Button>
            </Tooltip>
            <Tooltip v-else title="用户资料" placement="bottom">
                <Button type="text" size="small" class="chat-header__action" aria-label="用户资料" @click="emit('openProfile')">
                    <svg class="chat-header__icon" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="8" r="3" />
                        <path d="M5 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2" />
                    </svg>
                </Button>
            </Tooltip>
        </div>
    </div>
</template>

<style lang="less" scoped>
.chat-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 20px;
    background: var(--bg-content);
    border-bottom: 1px solid var(--border-subtle);

    &__info {
        min-width: 0;
    }

    &__title {
        font-size: 16px;
        font-weight: 800;
        color: var(--text);
        letter-spacing: 0.02em;
    }

    &__count {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-secondary);
    }

    &__status {
        margin-top: 2px;
        font-size: 12px;
        color: var(--text-secondary);
    }

    &__online {
        color: var(--accent-ink);
    }

    &__offline {
        color: var(--text-secondary);
    }

    &__actions {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        gap: 8px;
        margin-left: 8px;
    }

    &__calls {
        display: flex;
        align-items: center;
        gap: 2px;
        padding: 2px;
        border: 1px solid var(--border-subtle);
        border-radius: var(--r-sm);
        background: var(--bg-hover);
    }

    &__actions &__action {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        padding: 0;
        border-radius: var(--r-sm);
        color: var(--icon-header);

        &:hover,
        &[aria-expanded='true'] {
            background: var(--primary-bg);
            color: var(--accent-ink);
        }

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
            outline-offset: 1px;
        }
    }

    &__icon {
        display: block;
        width: 18px;
        height: 18px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.7;
        stroke-linecap: round;
        stroke-linejoin: round;
    }
}
</style>
