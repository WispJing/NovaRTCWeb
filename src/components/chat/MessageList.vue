<script setup>
// 消息列表：按当前内存页分组和预览，只渲染可视区域；到达真正的最新页后才允许标读。

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import MessageBubble from './MessageBubble.vue';
import ChatImageViewer from './ChatImageViewer.vue';
import { useVirtualMessages } from './useVirtualMessages.js';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import { formatMessageTime } from '@/utils/time.js';
import { useChatStore } from '@/stores/chat.js';

const chatStore = useChatStore();

const props = defineProps({
    messages: { type: Array, default: () => [] },
    chat: { type: Object, default: null },
    myId: { type: String, default: '' },
    hasMore: { type: Boolean, default: false },
    loading: { type: Boolean, default: false },
    locating: { type: Boolean, default: false },
});

const emit = defineEmits(['loadOlder', 'loadNewer', 'latest', 'forward', 'quote']);

const {
    scrollRef, listRef, rows, padding, vMeasure, onScroll, atBottom, centerMessage, stopFollowing,
} = useVirtualMessages(() => props.messages, {
    // 会话列表刷新会替换 chat 对象；只有会话 ID 或显式回到底部的指令变化才重置窗口。
    resetKey: () => `${props.chat?.chatId}:${chatStore.latestRevision}`,
    detached: () => chatStore.browsingHistory,
    // 自己发送始终跟随；对方消息仅在原本就靠近底部时跟随。前插历史不触发此策略。
    followTail: (last, nearBottom) => !props.locating && (nearBottom || !!last.localId || last.sender?.userId === props.myId),
    onTop: loadOlder,
    onPosition: (nearBottom) => { chatStore.readingHistory = chatStore.browsingHistory || !nearBottom; },
    onBottom: () => {
        if (chatStore.browsingHistory) loadNewer();
        else tryMarkRead();
    },
});
const imageViewer = ref(null);
const highlightedId = ref('');
let highlightTimer;

function loadOlder() {
    if (!props.hasMore || props.loading || props.locating) return;
    // 一屏能容纳所有消息时顶部也是底部，主动翻页应保持原消息的位置而不是继续贴底。
    stopFollowing();
    emit('loadOlder');
}

function loadNewer() {
    if (!chatStore.browsingHistory || props.loading || props.locating) return;
    stopFollowing();
    emit('loadNewer');
}

function onWheel(event) {
    // 已经到顶、到底或内容不足一屏时不会再产生 scroll 事件。
    if (event.ctrlKey) return;
    if (event.deltaY < 0 && scrollRef.value?.scrollTop <= 1) loadOlder();
    if (event.deltaY > 0 && atBottom()) loadNewer();
}

async function focusMessage(messageId, isCurrent = () => true) {
    const target = await centerMessage(messageId, isCurrent);
    if (!target || !isCurrent()) return false;

    clearTimeout(highlightTimer);
    highlightedId.value = messageId;
    target.focus({ preventScroll: true });
    highlightTimer = setTimeout(() => { highlightedId.value = ''; }, 2500);
    return true;
}

defineExpose({ focusMessage });

// 使用消息位置而不是 URL 定位，避免相同图片地址的消息互相混淆。
function previewImage(index) {
    const messages = props.messages.map((message) =>
        ['recall', 'system'].includes(message.type) ? null : message
    );
    imageViewer.value?.open(messages, index);
}

// 相邻消息间隔超过 5 分钟显示时间标签
function showTimeDivider(index) {
    if (index === 0) return true;
    const prev = props.messages[index - 1];
    const cur = props.messages[index];
    return cur.timestamp - prev.timestamp > 5 * 60 * 1000;
}

// 已读判定（对齐 QQ/微信）：新消息真正被看到才算已读，即窗口可见且视图停留在底部
function tryMarkRead() {
    const chat = props.chat;
    if (props.locating || chatStore.browsingHistory || !chat || !chat.unreadCount) return;
    if (chatStore.mainHiddenToTray || document.visibilityState !== 'visible') return;
    if (!atBottom()) return;
    chatStore.markRead(chat.chatId);
}

// 回到前台：视图已在底部（新消息可见）才补标已读，否则等用户滚动到底部
function onVisibilityChange() {
    if (document.visibilityState === 'visible') {
        tryMarkRead();
    }
}

watch(() => chatStore.mainHiddenToTray, (hidden) => {
    if (!hidden) onVisibilityChange();
}, { flush: 'post' });

// 离线页校对后条数可能没变，仍须按窗口可见性与滚动位置判断是否补标。
watch(() => chatStore.cursors[props.chat?.chatId]?.offline, (offline, wasOffline) => {
    if (wasOffline && !offline) tryMarkRead();
}, { flush: 'post' });

onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange);
});

onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    clearTimeout(highlightTimer);
});

watch(() => props.chat?.chatId, () => {
    imageViewer.value?.close();
    highlightedId.value = '';
    clearTimeout(highlightTimer);
});
</script>

<template>
    <div ref="scrollRef" class="msg-list" @scroll.passive="onScroll" @wheel.passive="onWheel">
        <div v-if="hasMore" class="msg-list__more">
            <button class="msg-list__more-btn" :disabled="loading || locating" @click="loadOlder">
                {{ loading ? '加载中…' : '加载更早的消息' }}
            </button>
        </div>
        <div v-else-if="messages.length" class="msg-list__more msg-list__more--end">
            没有更多消息了
        </div>

        <AiEmpty
            v-if="!messages.length && !loading"
            icon="🐚"
            title="还没有消息"
            description="发送第一条消息，开始聊天吧"
        />

        <div ref="listRef" :style="padding" role="list" aria-label="聊天消息">
            <div
                v-for="{ message, index, key } in rows"
                :key="key"
                v-measure="index"
                role="listitem"
                :aria-posinset="index + 1"
                :aria-setsize="messages.length"
            >
                <div v-if="showTimeDivider(index)" class="msg-list__time">
                    {{ formatMessageTime(message.timestamp) }}
                </div>
                <div
                    :data-msg-id="message.messageId"
                    :class="{ 'msg-list__target': highlightedId && highlightedId === message.messageId }"
                    tabindex="-1"
                >
                    <MessageBubble
                        :message="message"
                        :my-id="myId"
                        :show-name="chat && chat.chatType === 'group'"
                        @preview-image="previewImage(index)"
                        @forward="emit('forward', $event)"
                        @quote="emit('quote', $event)"
                    />
                </div>
            </div>
        </div>
        <template v-if="chatStore.browsingHistory">
            <div class="msg-list__more">
                <button class="msg-list__more-btn" :disabled="loading || locating" @click="loadNewer">
                    {{ loading ? '加载中…' : '加载较新的消息' }}
                </button>
            </div>
            <button class="msg-list__latest" :disabled="locating" @click="emit('latest')">
                ↓ 回到最新{{ chat?.unreadCount ? `（${chat.unreadCount}）` : '' }}
            </button>
        </template>
        <ChatImageViewer ref="imageViewer" />
    </div>
</template>

<style lang="less" scoped>
.msg-list {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    padding: 16px 20px;
    overflow-anchor: none;

    &__target {
        border-radius: var(--r-sm);
        background: var(--primary-bg);
        outline: 2px solid var(--primary);
    }

    &__more {
        display: flex;
        justify-content: center;
        padding-bottom: 10px;
        font-size: 12px;
        color: var(--text-secondary);

        &--end {
            opacity: 0.7;
        }
    }

    &__latest {
        display: block;
        position: sticky;
        bottom: 0;
        z-index: 2;
        margin-left: auto;
        padding: 6px 12px;
        border: 1px solid var(--primary);
        border-radius: var(--r-base);
        color: var(--accent-ink);
        background: var(--primary-bg);
        cursor: pointer;
    }

    &__more-btn {
        padding: 5px 16px;
        border: 2px dashed var(--border);
        border-radius: 999px;
        background: transparent;
        color: var(--text-muted);
        font-size: 12px;
        cursor: pointer;
        transition: all var(--d-fast) var(--ease);

        &:hover:not(:disabled) {
            border-color: var(--primary);
            color: var(--primary-active);
            background: var(--primary-bg);
        }

        &:disabled {
            cursor: default;
            opacity: 0.6;
        }
    }

    &__time {
        display: flex;
        justify-content: center;
        padding: 10px 0 4px;

        &::after {
            content: none;
        }

        font-size: 12px;
        color: var(--text-secondary);

        span {
            display: none;
        }
    }
}
</style>
