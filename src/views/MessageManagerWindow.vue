<script setup>
// 独立桌面窗口入口：只挂载消息管理，不启动主聊天路由或 WebSocket。
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { Notification, NotificationContainer } from 'animal-island-vue';
import MessageManager from '@/components/chat/MessageManager.vue';
import WindowTitleBar from '@/components/common/WindowTitleBar.vue';
import { getPlatform } from '@/platform/index.js';

const { messageWindow } = getPlatform();
const ready = ref(false);
const connected = ref(true);
const connectionFailed = ref(false);
const recalledIds = ref([]);
const liveRecords = ref([]);
let unsubscribe;
let disposed = false;

onMounted(async () => {
    try {
        // 必须先订阅再挂载列表，避免首个分页请求的回复丢失。
        unsubscribe = await messageWindow.subscribe({
            onConnection: (online) => { connected.value = online; },
            onRecalls: (ids) => { recalledIds.value = ids; },
            onMessages: (records) => { liveRecords.value = [...liveRecords.value, ...records]; },
        });
        if (disposed) unsubscribe();
        else ready.value = true;
    } catch {
        if (!disposed) connectionFailed.value = true;
    }
});

onBeforeUnmount(() => {
    disposed = true;
    unsubscribe?.();
});

async function close() {
    try {
        await messageWindow.close();
    } catch {
        Notification.error({ message: '无法关闭消息管理窗口', position: 'topRight' });
    }
}
</script>

<template>
    <Teleport to="body">
        <NotificationContainer />
    </Teleport>
    <div class="message-manager-window">
        <WindowTitleBar title="NovaRTC · 消息管理器" :close-action="close" />
        <div class="message-manager-window__body">
            <MessageManager
                v-if="ready"
                open
                standalone
                :load-snapshot="messageWindow.loadPage"
                :load-image="messageWindow.loadImage"
                :download-media="messageWindow.download"
                :connected="connected"
                :locate-message="messageWindow.locateMessage"
                :recalled-ids="recalledIds"
                :live-records="liveRecords"
                @close="close"
            />
            <p v-else class="message-manager-window__status" role="status">
                {{ connectionFailed ? '无法连接主窗口，请关闭后重试。' : '正在加载消息管理器…' }}
            </p>
        </div>
    </div>
</template>

<style lang="less" scoped>
.message-manager-window {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--bg);

    &__status {
        margin: 0;
        padding: 24px 16px;
        color: var(--text-muted);
        font-size: 14px;
        text-align: center;
    }

    &__body {
        flex: 1;
        min-height: 0;
    }
}
</style>
