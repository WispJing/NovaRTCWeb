<script setup>
import { NotificationContainer } from 'animal-island-vue';
import WindowTitleBar from '@/components/common/WindowTitleBar.vue';

// Tauri 桌面端检测：仅在桌面窗口内渲染自定义标题栏，Web 端保持原样
const isTauri = typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;
</script>

<template>
    <!-- NotificationContainer 全局挂载一次，Notification 命令式提示依赖它 -->
    <NotificationContainer />
    <div v-if="isTauri" class="app-shell">
        <WindowTitleBar />
        <div class="app-shell__body">
            <router-view />
        </div>
    </div>
    <router-view v-else />
</template>

<style lang="less">
.app-shell {
    display: flex;
    flex-direction: column;
    height: 100%;
}

.app-shell__body {
    flex: 1;
    min-height: 0;
}
</style>
