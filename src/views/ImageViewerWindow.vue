<script setup>
// 图片子窗只消费主窗的展示快照。首屏提交后即可显示，不等待远程图片或隐藏窗口的动画帧。
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { Notification, NotificationContainer } from 'animal-island-vue';
import ChatImageViewer from '@/components/chat/ChatImageViewer.vue';
import { getPlatform } from '@/platform/index.js';

const { imageWindow } = getPlatform();
const viewer = ref(null);
const closing = ref(false);
let revision = 0;
let unsubscribe;
let disposed = false;

async function close(failed = false) {
    // 即使原生销毁被延迟，先卸载画布并停止接收新快照。
    closing.value = true;
    disposed = true;
    unsubscribe?.();
    try {
        await imageWindow.close(failed);
    } catch {
        Notification.error({ message: '无法关闭图片预览窗口', position: 'topRight' });
    }
}

async function onUpdate(snapshot) {
    if (disposed || snapshot.revision <= revision) return;
    revision = snapshot.revision;
    try {
        if (!viewer.value.applySnapshot(snapshot)) return close(true);
        await nextTick();
        if (disposed || revision !== snapshot.revision) return;
        await imageWindow.applied(revision);
        if (!disposed && revision === snapshot.revision) {
            viewer.value.loadImages((key, signal) => imageWindow.getBlob(snapshot.revision, key, signal));
        }
    } catch {
        if (!disposed && revision === snapshot.revision) await close(true);
    }
}

onMounted(async () => {
    try {
        unsubscribe = await imageWindow.subscribe(onUpdate);
        if (disposed) return unsubscribe();
        await imageWindow.ready();
    } catch {
        if (!disposed) await close(true);
    }
});

onBeforeUnmount(() => {
    disposed = true;
    unsubscribe?.();
});
</script>

<template>
    <Teleport to="body">
        <NotificationContainer />
    </Teleport>
    <ChatImageViewer v-if="!closing" ref="viewer" standalone @close="close" />
</template>
