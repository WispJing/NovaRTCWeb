<script setup>
// 独立桌面窗口入口：只挂载消息管理，不启动主聊天路由或 WebSocket。
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { Notification, NotificationContainer } from 'animal-island-vue';
import { invoke } from '@tauri-apps/api/core';
import MessageManager from '@/components/chat/MessageManager.vue';
import WindowTitleBar from '@/components/common/WindowTitleBar.vue';
import { connectMessageManagerWindow } from '@/utils/messageManagerWindow.js';

const props = defineProps({ sessionId: { type: String, required: true } });
const ready = ref(false);
const recalledIds = ref([]);
let bridge;
let disposed = false;

onMounted(async () => {
    try {
        bridge = await connectMessageManagerWindow(props.sessionId, (ids) => { recalledIds.value = ids; });
        if (disposed) bridge.dispose();
        else ready.value = true;
    } catch {
        if (!disposed) Notification.error({ message: '无法连接主窗口', position: 'topRight' });
    }
});

onBeforeUnmount(() => {
    disposed = true;
    bridge?.dispose();
});

function loadSnapshot(beforeChatSeq) {
    return bridge.loadPage(beforeChatSeq);
}

async function locateMessage(messageId) {
    return bridge ? bridge.locateMessage(messageId) : false;
}

async function close() {
    try {
        await invoke('close_message_manager', { sessionId: props.sessionId });
    } catch {
        Notification.error({ message: '无法关闭消息管理窗口', position: 'topRight' });
    }
}
</script>

<template>
    <NotificationContainer />
    <div class="message-manager-window">
        <WindowTitleBar title="NovaRTC · 消息管理器" :close-action="close" />
        <div class="message-manager-window__body">
            <MessageManager
                v-if="ready"
                open
                :load-snapshot="loadSnapshot"
                :locate-message="locateMessage"
                :recalled-ids="recalledIds"
                @close="close"
            />
        </div>
    </div>
</template>

<style lang="less" scoped>
.message-manager-window {
    display: flex;
    flex-direction: column;
    height: 100%;

    &__body {
        flex: 1;
        min-height: 0;
    }
}
</style>
