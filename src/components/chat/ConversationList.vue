<script setup>
// 会话列表：搜索、会话偏好和未读状态

import { computed, ref } from 'vue';
import { Input } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import AiContextMenu from '@/components/animal/AiContextMenu.vue';
import { formatChatTime } from '@/utils/time.js';
import { useConversationPreferencesStore } from '@/stores/conversationPreferences.js';

const props = defineProps({
    conversations: { type: Array, default: () => [] },
    currentChatId: { type: String, default: '' },
});

const emit = defineEmits(['select']);
const preferencesStore = useConversationPreferencesStore();

const keyword = ref('');
const MIN_WIDTH = 180;
const MAX_WIDTH = 400;
const panelWidth = ref(220);
const resizeStart = ref(null);

function resizeTo(width) {
    panelWidth.value = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(width)));
}
function startResize(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    resizeStart.value = { pointerId: event.pointerId, x: event.clientX, width: panelWidth.value };
    event.currentTarget.setPointerCapture(event.pointerId);
}
function moveResize(event) {
    if (resizeStart.value?.pointerId !== event.pointerId) return;
    resizeTo(resizeStart.value.width + event.clientX - resizeStart.value.x);
}
function stopResize(event) {
    if (resizeStart.value?.pointerId === event.pointerId) resizeStart.value = null;
}
function resizeWithKeyboard(event) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        resizeTo(panelWidth.value + (event.key === 'ArrowRight' ? 10 : -10));
    } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        resizeTo(event.key === 'Home' ? MIN_WIDTH : MAX_WIDTH);
    }
}

const visibleConversations = computed(() => {
    const word = keyword.value.trim().toLowerCase();
    const pinned = [];
    const unpinned = [];
    // 保留上游会话列表的消息时间顺序，只把搜索结果按置顶状态分组。
    for (const chat of props.conversations) {
        if (word && !(chat.title || '').toLowerCase().includes(word)) continue;
        const group = preferencesStore.isPinned(chat.chatId) ? pinned : unpinned;
        group.push(chat);
    }
    return pinned.concat(unpinned);
});

// 右键菜单：已读仍以本端最后一条消息为边界。
const menuRef = ref(null);
const menuChat = ref(null);
const menuItems = computed(() => {
    const chatId = menuChat.value?.chatId;
    return [
        { key: 'top', label: chatId && preferencesStore.isPinned(chatId) ? '取消置顶' : '置顶会话' },
        { key: 'notice', label: chatId && preferencesStore.isMuted(chatId) ? '取消免打扰' : '消息免打扰' },
        { key: 'read', label: '标记至当前消息为已读' },
    ];
});

function openMenu(event, chat) {
    menuChat.value = chat;
    menuRef.value && menuRef.value.openAt(event);
}

function mutedGroup(chat) {
    return chat.chatType === 'group' && chat.muted;
}

function unreadBadgeCount(chat) {
    return mutedGroup(chat) ? (chat.unreadMentionMessageIds?.length || 0) : chat.unreadCount;
}

function handleMenu(key) {
    const chat = menuChat.value;
    if (!chat) return;
    if (key === 'top') return preferencesStore.togglePinned(chat.chatId);
    if (key === 'notice') return preferencesStore.toggleMuted(chat.chatId);
    if (key === 'read') emit('select', { ...chat, _markReadOnly: true });
}
</script>

<template>
    <div class="conv-list" :style="{ width: `${panelWidth}px` }">
        <div class="conv-list__header">
            <Input v-model="keyword" placeholder="搜索会话" allow-clear size="small">
                <template #prefix>
                    <svg class="conv-list__search-icon" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="10.5" cy="10.5" r="5.5" />
                        <path d="m15 15 4 4" />
                    </svg>
                </template>
            </Input>
        </div>

        <div class="conv-list__scroll">
            <AiEmpty
                v-if="!visibleConversations.length"
                icon="🌴"
                title="暂无会话"
                description="从联系人选择一位好友开始聊天吧"
            />
            <div
                v-for="chat in visibleConversations"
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
                        <span class="conv-item__name" :title="chat.title">{{ chat.title }}</span>
                        <span class="conv-item__time">{{ formatChatTime(chat.lastMessageTime) }}</span>
                    </div>
                    <div class="conv-item__row">
                        <span class="conv-item__preview" :title="chat.lastMessage">{{ chat.lastMessage }}</span>
                        <span class="conv-item__status-group">
                            <span v-if="preferencesStore.isPinned(chat.chatId)" role="img" aria-label="已置顶" title="已置顶">
                                <svg class="conv-item__status" viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="m16 3 5 5-3 1-3 4v3l-2 2-3.5-3.5L4 20m5.5-5.5L6 11l2-2h3l4-3Z" />
                                </svg>
                            </span>
                            <span v-if="preferencesStore.isMuted(chat.chatId)" role="img" aria-label="消息免打扰" title="消息免打扰">
                                <svg class="conv-item__status" viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="m3 3 18 18M18 14v-3a6 6 0 0 0-8-5.7M6.5 9A6 6 0 0 0 6 11v3l-2 3h13m-7 3a2 2 0 0 0 4 0" />
                                </svg>
                            </span>
                            <AiBadge
                                :count="unreadBadgeCount(chat)"
                                :dot="mutedGroup(chat) && chat.unreadCount > 0 && unreadBadgeCount(chat) === 0"
                            />
                        </span>
                    </div>
                </div>
                <span v-if="chat.chatType === 'group'" class="conv-item__group-tag">群</span>
            </div>
        </div>

        <AiContextMenu ref="menuRef" :items="menuItems" @select="handleMenu" />
        <div
            class="conv-list__resize"
            role="separator"
            tabindex="0"
            aria-label="调整会话列表宽度"
            aria-orientation="vertical"
            :aria-valuemin="MIN_WIDTH"
            :aria-valuemax="MAX_WIDTH"
            :aria-valuenow="panelWidth"
            @pointerdown="startResize"
            @pointermove="moveResize"
            @pointerup="stopResize"
            @pointercancel="stopResize"
            @lostpointercapture="stopResize"
            @keydown="resizeWithKeyboard"
        />
    </div>
</template>

<style lang="less" scoped>
.conv-list {
    position: relative;
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    min-width: 180px;
    height: 100%;
    background: var(--bg-content);
    border-right: 1px solid var(--border-subtle);

    &__resize {
        position: absolute;
        z-index: 2;
        top: 0;
        right: -5px;
        width: 10px;
        height: 100%;
        cursor: col-resize;
        touch-action: none;

        &:hover, &:focus-visible {
            background: var(--primary);
            opacity: 0.45;
            outline: none;
        }
    }

    &__header {
        padding: 14px 14px 6px;

        :deep(input::placeholder) {
            color: var(--text-body);
            opacity: 1;
        }
    }

    &__search-icon {
        display: block;
        width: 16px;
        height: 16px;
        color: var(--text-body);
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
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
        background: var(--bg-disabled);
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
        min-width: 0;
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
        min-width: 0;
        font-size: 12px;
        color: var(--text-body);
    }

    &__status-group {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        gap: 4px;

        &:empty {
            display: none;
        }
    }

    &__status {
        display: block;
        width: 14px;
        height: 14px;
        color: var(--text-body);
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    &__group-tag {
        position: absolute;
        top: 8px;
        right: 8px;
        display: none;
    }
}
</style>
