<script setup>
// 会话列表：搜索、全部/未读/@我、会话项
// 「@我」后端暂未支持，保留页签，内容为空

import { computed, ref } from 'vue';
import { Input, Tabs } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import AiContextMenu from '@/components/animal/AiContextMenu.vue';
import { formatChatTime } from '@/utils/time.js';
import { pendingFeature } from '@/utils/pending.js';

const props = defineProps({
    conversations: { type: Array, default: () => [] },
    currentChatId: { type: String, default: '' },
    pendingCount: { type: Number, default: 0 },
});

const emit = defineEmits(['select', 'openFriendRequests']);

const keyword = ref('');
const activeTab = ref('all');

const TAB_ITEMS = [
    { key: 'all', label: '全部' },
    { key: 'unread', label: '未读' },
    { key: 'at', label: '@我' },
];

const filtered = computed(() => {
    let list = props.conversations;
    if (activeTab.value === 'unread') {
        list = list.filter((item) => item.unreadCount > 0);
    } else if (activeTab.value === 'at') {
        list = [];
    }
    const word = keyword.value.trim().toLowerCase();
    if (word) {
        list = list.filter((item) => (item.title || '').toLowerCase().includes(word));
    }
    return list;
});

// 右键菜单（置顶/免打扰后端待补，标记已读本地生效）
const menuItems = [
    { key: 'top', label: '置顶会话' },
    { key: 'notice', label: '消息免打扰' },
    { key: 'read', label: '标记已读' },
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

        <div class="conv-list__tabs">
            <Tabs v-model="activeTab" :items="TAB_ITEMS" :leaf-animation="false" :shadow="false">
                <template #all><span /></template>
                <template #unread><span /></template>
                <template #at><span /></template>
            </Tabs>
        </div>

        <!-- 新的朋友（好友申请入口） -->
        <div
            class="conv-list__friend"
            :class="{ 'conv-list__friend--active': currentChatId === '__friend_requests__' }"
            @click="emit('openFriendRequests')"
        >
            <AiAvatar name="新朋友" :size="40" />
            <div class="conv-list__friend-info">
                <div class="conv-list__name">新的朋友</div>
                <div class="conv-list__preview">好友申请与验证消息</div>
            </div>
            <AiBadge :count="pendingCount" />
        </div>

        <div class="conv-list__scroll">
            <AiEmpty
                v-if="!filtered.length"
                icon="🌴"
                :title="activeTab === 'at' ? '暂无@我的消息' : '暂无会话'"
                :description="activeTab === 'at' ? '后端暂不支持@提醒，后续补充' : '从联系人选择一位好友开始聊天吧'"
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

    &__tabs {
        padding: 0 8px;

        :deep(.tabs),
        :deep([class*='tab']) {
            font-size: 13px;
        }
    }

    &__friend {
        display: flex;
        gap: 10px;
        align-items: center;
        margin: 6px 10px;
        padding: 10px;
        border-radius: var(--r-sm);
        border: 2px dashed var(--border);
        cursor: pointer;
        transition: all var(--d-fast) var(--ease);

        &:hover {
            background: #efe9d2;
        }

        &--active {
            background: var(--primary-bg);
            border-color: var(--primary);
        }
    }

    &__friend-info {
        flex: 1;
        min-width: 0;
    }

    &__name {
        .ellipsis();
        font-size: 14px;
        font-weight: 700;
        color: var(--text);
    }

    &__preview {
        .ellipsis();
        font-size: 12px;
        color: var(--text-secondary);
        margin-top: 2px;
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
