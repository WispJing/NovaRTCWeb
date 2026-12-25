<script setup>
// 消息列表：按当前内存页分组和预览，虚拟窗口预渲染的气泡不算已读。

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import MessageBubble from './MessageBubble.vue';
import { useVirtualMessages } from './useVirtualMessages.js';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import { formatMessageTime } from '@/utils/time.js';
import { useChatStore } from '@/stores/chat.js';
import { getPlatform } from '@/platform/index.js';

const chatStore = useChatStore();

const props = defineProps({
    messages: { type: Array, default: () => [] },
    chat: { type: Object, default: null },
    myId: { type: String, default: '' },
    hasMore: { type: Boolean, default: false },
    loading: { type: Boolean, default: false },
    locating: { type: Boolean, default: false },
});

const emit = defineEmits(['loadOlder', 'loadNewer', 'latest', 'forward', 'quote', 'previewImage']);
let readFrame;

const {
    scrollRef, listRef, rows, padding, vMeasure, onScroll, atBottom, centerMessage, stopFollowing,
    showBottomButton, scrollToBottom,
} = useVirtualMessages(() => props.messages, {
    // 会话列表刷新会替换 chat 对象；只有会话 ID 或显式回到底部的指令变化才重置窗口。
    resetKey: () => `${props.chat?.chatId}:${chatStore.latestRevision}`,
    detached: () => chatStore.browsingHistory,
    followTail: (nearBottom) => !props.locating && nearBottom,
    onTop: loadOlder,
    onPosition: (bottom) => {
        chatStore.readingHistory = !bottom;
        if (bottom) chatStore.unreadBelow.clear();
        scheduleVisibleRead();
    },
    onBottom: loadNewer,
});
const highlightedId = ref('');
let highlightTimer;

function jumpToLatest() {
    // 分离的历史窗口需先换回实时尾页，latestRevision 会让虚拟列表重新挂载尾屏。
    if (chatStore.browsingHistory) emit('latest');
    else scrollToBottom();
}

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

// 相邻消息间隔超过 5 分钟显示时间标签
function showTimeDivider(index) {
    if (index === 0) return true;
    const prev = props.messages[index - 1];
    const cur = props.messages[index];
    return cur.timestamp - prev.timestamp > 5 * 60 * 1000;
}

// 等虚拟窗口挂载、锚点补偿完成后，只检查当前挂载的未读正文，不把时间标签或缓冲区算作曝光。
function scheduleVisibleRead() {
    if (readFrame != null || !props.chat?.unreadCount) return;
    readFrame = requestAnimationFrame(() => {
        readFrame = null;
        const el = scrollRef.value;
        const chatId = props.chat?.chatId;
        if (!el?.clientHeight || !listRef.value || !props.chat?.unreadCount || !chatId
            || chatId !== chatStore.currentChatId || props.locating
            || chatStore.mainHiddenToTray || document.visibilityState !== 'visible'
            || (!document.hasFocus() && getPlatform().moments?.connected?.())
            || chatStore.cursors[chatId]?.offline || chatStore.historyPreviews[chatId]) return;
        const viewport = el.getBoundingClientRect();
        const top = Math.max(0, viewport.top + el.clientTop);
        const bottom = Math.min(window.innerHeight, viewport.top + el.clientTop + el.clientHeight);
        const ids = [];
        rows.value.forEach(({ message }, index) => {
            if (!message.messageId || message.read === true || !message.sender?.userId
                || message.sender.userId === props.myId) return;
            const body = listRef.value.children[index]?.querySelector('[data-msg-id]');
            if (body?.dataset.msgId !== String(message.messageId)) return;
            // 群昵称、头像或行间留白刚露出时，正文仍可能在屏幕外。
            const rect = (body.querySelector('.bubble, .msg-system span') || body).getBoundingClientRect();
            if (rect.height && rect.width && rect.bottom > top && rect.top < bottom
                && rect.right > 0 && rect.left < window.innerWidth) ids.push(message.messageId);
        });
        if (ids.length) chatStore.markRead(chatId, ids);
    });
}

function onVisibilityChange() {
    if (document.visibilityState === 'visible') scheduleVisibleRead();
}

watch([rows, () => props.locating, () => props.chat?.unreadCount, () => chatStore.mainHiddenToTray,
    () => chatStore.cursors[props.chat?.chatId]?.offline], scheduleVisibleRead, { flush: 'post' });

onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onVisibilityChange);
});

onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focus', onVisibilityChange);
    cancelAnimationFrame(readFrame);
    clearTimeout(highlightTimer);
});

watch(() => props.chat?.chatId, () => {
    highlightedId.value = '';
    clearTimeout(highlightTimer);
});
</script>

<template>
    <div class="msg-list-shell">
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
                            @preview-image="emit('previewImage', messages, index)"
                            @forward="emit('forward', $event)"
                            @quote="emit('quote', $event)"
                        />
                    </div>
                </div>
            </div>
            <div v-if="chatStore.browsingHistory" class="msg-list__more">
                <button class="msg-list__more-btn" :disabled="loading || locating" @click="loadNewer">
                    {{ loading ? '加载中…' : '加载较新的消息' }}
                </button>
            </div>
        </div>
        <Transition name="msg-jump">
            <button v-if="showBottomButton && messages.length && !locating" type="button"
                class="msg-list__latest" title="滚动到底部" @click="jumpToLatest"
                :aria-label="chatStore.unreadBelow.size ? `滚动到底部，${chatStore.unreadBelow.size} 条新消息` : '滚动到底部'">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 4v15m-7-7 7 7 7-7" />
                </svg>
                <AiBadge class="msg-list__badge" :count="chatStore.unreadBelow.size" />
            </button>
        </Transition>
    </div>
</template>

<style lang="less" scoped>
.msg-list-shell {
    position: relative;
    flex: 1;
    min-height: 0;
}

.msg-list {
    position: absolute;
    inset: 0;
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
        position: absolute;
        right: 20px;
        bottom: 16px;
        z-index: 5;
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: var(--r-pill);
        color: var(--accent-ink);
        background: var(--bg-content);
        box-shadow: var(--shadow-surface);
        cursor: pointer;
        transition: opacity var(--d-fast) var(--ease), transform var(--d-fast) var(--ease),
            background var(--d-fast) var(--ease);

        &:hover, &:focus-visible {
            background: var(--primary-bg);
            border-color: var(--primary);
        }
    }

    &__badge {
        position: absolute;
        top: -5px;
        right: -6px;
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

.msg-jump-enter-from, .msg-jump-leave-to {
    opacity: 0;
    transform: translateY(6px);
    pointer-events: none;
}
</style>
