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
            <Tooltip title="语音通话" placement="bottom">
                <Button type="text" class="ai-pending-btn" @click="call('voice')">📞</Button>
            </Tooltip>
            <Tooltip title="视频通话" placement="bottom">
                <Button type="text" class="ai-pending-btn" @click="call('video')">🎥</Button>
            </Tooltip>
            <Tooltip v-if="chat.chatType === 'group'" title="群设置" placement="bottom">
                <Button type="text" @click="emit('togglePanel')">
                    {{ panelOpen ? '✕' : '👥' }}
                </Button>
            </Tooltip>
            <Tooltip v-else title="用户资料" placement="bottom">
                <Button type="text" @click="emit('openProfile')">👤</Button>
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
    border-bottom: 2px solid var(--border);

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
        color: var(--success);
    }

    &__offline {
        color: var(--text-secondary);
    }

    &__actions {
        display: flex;
        align-items: center;
        gap: 4px;

        :deep(.animal-button),
        :deep(button) {
            font-size: 17px;
        }
    }
}
</style>
