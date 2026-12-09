<script setup>
// 消息列表：时间分组、自动滚动到底、上拉加载更早消息、可见且到底时标记已读

import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import MessageBubble from './MessageBubble.vue';
import ChatImageViewer from './ChatImageViewer.vue';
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
});

const emit = defineEmits(['loadOlder', 'forward', 'quote']);

const scrollRef = ref(null);
const stickBottom = ref(true);
const imageViewer = ref(null);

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

function scrollToBottom() {
    nextTick(() => {
        const el = scrollRef.value;
        if (el) {
            el.scrollTop = el.scrollHeight;
        }
    });
}

// 已读判定（对齐 QQ/微信）：新消息真正被看到才算已读，即窗口可见且视图停留在底部
function tryMarkRead() {
    const chat = props.chat;
    if (!chat || !chat.unreadCount) return;
    if (document.visibilityState !== 'visible') return;
    if (!stickBottom.value) return;
    chatStore.markRead(chat.chatId);
}

function onScroll() {
    const el = scrollRef.value;
    if (!el) return;
    // 距离底部 80px 内视为跟随
    stickBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    // 滚动到底部 = 新消息被看到，补标已读
    tryMarkRead();
}

// 新消息到达：自己发送的消息始终滚动到底；收到的消息仅在用户停留底部时跟随
watch(
    () => props.messages.length,
    (len) => {
        if (!len) return;
        const last = props.messages[len - 1];
        const mine = !!(last && last.sender && last.sender.userId === props.myId);
        if (mine || stickBottom.value) {
            // 滚动到底后视图即处于底部，同步跟随状态供已读判定使用
            stickBottom.value = true;
            scrollToBottom();
            tryMarkRead();
        }
    },
    { flush: 'post' }
);

// 回到前台：视图已在底部（新消息可见）才补标已读，否则等用户滚动到底部
function onVisibilityChange() {
    if (document.visibilityState === 'visible') {
        tryMarkRead();
    }
}

onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange);
});

onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
});

// 切换会话：直接到底部
watch(
    () => props.chat && props.chat.chatId,
    () => {
        imageViewer.value?.close();
        stickBottom.value = true;
        scrollToBottom();
    }
);

// 加载更早消息后保持可视位置（简单处理：加载完回到原顶部消息）
async function loadOlder() {
    const el = scrollRef.value;
    const firstId = props.messages.length ? props.messages[0].messageId : '';
    emit('loadOlder');
    await nextTick();
    // 等待父级更新后定位
    setTimeout(() => {
        if (!el || !firstId) return;
        const target = el.querySelector(`[data-msg-id="${firstId}"]`);
        if (target) {
            target.scrollIntoView();
        }
    }, 50);
}
</script>

<template>
    <div ref="scrollRef" class="msg-list" @scroll.passive="onScroll">
        <div v-if="hasMore" class="msg-list__more">
            <button class="msg-list__more-btn" :disabled="loading" @click="loadOlder">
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

        <template v-for="(message, index) in messages" :key="message.messageId || message.localId || index">
            <div v-if="showTimeDivider(index)" class="msg-list__time">
                {{ formatMessageTime(message.timestamp) }}
            </div>
            <div :data-msg-id="message.messageId">
                <MessageBubble
                    :message="message"
                    :my-id="myId"
                    :show-name="chat && chat.chatType === 'group'"
                    @preview-image="previewImage(index)"
                    @forward="emit('forward', $event)"
                    @quote="emit('quote', $event)"
                />
            </div>
        </template>
        <ChatImageViewer ref="imageViewer" />
    </div>
</template>

<style lang="less" scoped>
.msg-list {
    flex: 1;
    overflow-y: auto;
    padding: 16px 20px;
    scroll-behavior: smooth;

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
