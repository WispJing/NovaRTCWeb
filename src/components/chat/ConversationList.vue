<script setup>
// 会话列表：搜索、会话项

import { computed, ref } from 'vue';
import { Input } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import AiContextMenu from '@/components/animal/AiContextMenu.vue';
import { formatChatTime } from '@/utils/time.js';
import { pendingFeature } from '@/utils/pending.js';

const props = defineProps({
    conversations: { type: Array, default: () => [] },
    currentChatId: { type: String, default: '' },
});

const emit = defineEmits(['select']);

const keyword = ref('');

const filtered = computed(() => {
    const word = keyword.value.trim().toLowerCase();
    if (!word) return props.conversations;
    return props.conversations.filter((item) =>
        (item.title || '').toLowerCase().includes(word)
    );
});

// 右键菜单（置顶/免打扰后端待补，已读以本端最后一条消息为边界）
const menuItems = [
    { key: 'top', label: '置顶会话' },
    { key: 'notice', label: '消息免打扰' },
    { key: 'read', label: '标记至当前消息为已读' },
];
const menuRef = ref(null);
const menuChat = ref(null);

function openMenu(event, chat) {
    menuChat.value = chat;
    menuRef.value && menuRef.value.openAt(event);
}

function handleMenu(key) {
    if (key === 'top') {
        pendingFeature('会话置顶');
    } else if (key === 'notice') {
        pendingFeature('消息免打扰');
    } else if (key === 'read' && menuChat.value) {
        emit('select', { ...menuChat.value, _markReadOnly: true });
    }
}
</script>

<template>
    <div class="conv-list">
        <div class="conv-list__header">
            <Input v-model="keyword" placeholder="搜索会话" allow-clear size="small">
                <template #prefix>🔍</template>
            </Input>
        </div>

        <div class="conv-list__scroll">
            <AiEmpty
                v-if="!filtered.length"
                icon="🌴"
                title="暂无会话"
                description="从联系人选择一位好友开始聊天吧"
            />
            <div
                v-for="chat in filtered"
                :key="chat.chatId"
                class="conv-item"
                :class="{ 'conv-item--active': chat.chatId === currentChatId }"
                @click="emit('select', chat)"
                @contextmenu.prevent="openMenu($event, chat)"
            >
                <AiAvatar
                    :name="chat.title"
                    :src="chat.avatarUrl"
                    :size="42"
                    :online="chat.chatType === 'single' ? chat.online : null"
                />
                <div class="conv-item__body">
                    <div class="conv-item__row">
                        <span class="conv-item__name">{{ chat.title }}</span>
                        <span class="conv-item__time">{{ formatChatTime(chat.lastMessageTime) }}</span>
                    </div>
                    <div class="conv-item__row">
                        <span class="conv-item__preview">{{ chat.lastMessage }}</span>
                        <AiBadge v-if="chat.unreadCount" :count="chat.unreadCount" />
                    </div>
                </div>
                <span v-if="chat.chatType === 'group'" class="conv-item__group-tag">群</span>
            </div>
        </div>

        <AiContextMenu ref="menuRef" :items="menuItems" @select="handleMenu" />
    </div>
</template>

<style lang="less" scoped>
.conv-list {
    display: flex;
    flex-direction: column;
    width: 280px;
    height: 100%;
    background: var(--bg-content);
    border-right: 2px solid var(--border);

    &__header {
        padding: 14px 14px 6px;
    }

    &__scroll {
        flex: 1;
        overflow-y: auto;
        padding: 4px 10px 14px;
    }
}

.conv-item {
    position: relative;
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px;
    border-radius: var(--r-sm);
    cursor: pointer;
    transition: background var(--d-fast) var(--ease);

    &:hover {
        background: #efe9d2;
    }

    &--active {
        background: var(--primary-bg);

        &:hover {
            background: var(--primary-bg);
        }
    }

    &__body {
        flex: 1;
        min-width: 0;
    }

    &__row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
    }

    &__row + &__row {
        margin-top: 3px;
    }

    &__name {
        .ellipsis();
        flex: 1;
        font-size: 14px;
        font-weight: 700;
        color: var(--text);
    }

    &__time {
        flex-shrink: 0;
        font-size: 11px;
        color: var(--text-secondary);
    }

    &__preview {
        .ellipsis();
        flex: 1;
        font-size: 12px;
        color: var(--text-secondary);
    }

    &__group-tag {
        position: absolute;
        top: 8px;
        right: 8px;
        display: none;
    }
}
</style>
