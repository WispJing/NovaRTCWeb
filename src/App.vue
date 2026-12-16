<script setup>
// 主窗口外壳：按平台能力选择关闭行为，并在登录页与聊天页之间保持未读提示同步。
import { onBeforeUnmount, provide, watch } from 'vue';
import { Notification, NotificationContainer } from 'animal-island-vue';
import WindowTitleBar from '@/components/common/WindowTitleBar.vue';
import WebUpdateDialog from '@/components/common/WebUpdateDialog.vue';
import { useWebUpdate } from '@/composables/useWebUpdate.js';
import { getPlatform } from '@/platform/index.js';
import { useChatStore } from '@/stores/chat.js';
import { useSettingStore } from '@/stores/setting.js';
import { useUserStore } from '@/stores/user.js';

const platform = getPlatform();
const { capabilities } = platform;
const webUpdate = capabilities.webUpdate ? useWebUpdate(platform.webUpdate) : null;
if (webUpdate) provide('webUpdate', webUpdate);
const settingStore = useSettingStore();
const chatStore = capabilities.tray || capabilities.taskbar ? useChatStore() : null;
let disposed = false;
const trayRestoreListener = capabilities.tray ? platform.tray.onRestore(() => {
    if (!disposed) chatStore.mainHiddenToTray = false;
}).catch((error) => {
    console.warn('[Tray] 无法监听主窗口恢复', error);
    return null;
}) : null;

onBeforeUnmount(() => {
    disposed = true;
    trayRestoreListener?.then((stop) => stop?.()).catch((error) => console.warn('[Tray] 释放恢复监听失败', error));
});

async function closeMain() {
    if (!capabilities.tray || !settingStore.closeToTray) return platform.window.close();
    try {
        const restore = await trayRestoreListener;
        if (disposed || chatStore.mainHiddenToTray || !settingStore.closeToTray) return;
        if (!restore) throw new Error('无法监听主窗口恢复');
        // 先暂停标读；只有明确未初始化托盘时才改为普通关闭。
        chatStore.mainHiddenToTray = true;
        if (await platform.tray.hideMain() === false) {
            chatStore.mainHiddenToTray = false;
            if (!disposed) return platform.window.close();
        }
    } catch (error) {
        chatStore.mainHiddenToTray = false;
        if (disposed) return;
        console.warn('[Tray] 隐藏主窗口失败', error);
        const description = ['PERMISSION_DENIED', 'UNSUPPORTED'].includes(error.code)
            ? '当前客户端未授权或不支持托盘命令，请安装最新客户端。'
            : '窗口已保留，可关闭「关闭到托盘」后重试。';
        Notification.error({ message: '无法隐藏到托盘', description, position: 'topRight' });
    }
}

// 主窗口根组件在登录、聊天页面切换时不卸载，退出登录也能清除系统角标。
if (chatStore) {
    const userStore = useUserStore();
    const hasUnreadBadge = () => userStore.isLoggedIn && chatStore.unreadBadgeTotal > 0;

    // 各自串行调用并跳过过时状态，避免快速读消息或登出后残留红点。
    if (capabilities.taskbar) {
        let badgeUpdate = Promise.resolve();
        watch(hasUnreadBadge, (hasUnread) => {
            badgeUpdate = badgeUpdate.then(() => {
                if (!disposed && hasUnreadBadge() === hasUnread) return platform.taskbar.setUnread(hasUnread);
            }).catch((error) => console.warn('[Taskbar] 更新未读红点失败', error));
        }, { immediate: true });
    }

    if (capabilities.tray) {
        let trayUpdate = Promise.resolve();
        watch([hasUnreadBadge, () => chatStore.realtimeUnreadRevision], ([hasUnread, revision], previous) => {
            const flash = previous?.length === 2 && revision > previous[1];
            trayUpdate = trayUpdate.then(() => {
                if (!disposed && hasUnreadBadge() === hasUnread && revision === chatStore.realtimeUnreadRevision) {
                    return platform.tray.setUnread({ hasUnread, flash });
                }
            }).catch((error) => console.warn('[Tray] 更新未读状态失败', error));
        }, { immediate: true });
    }
}
</script>

<template>
    <!-- NotificationContainer 全局挂载一次，Notification 命令式提示依赖它；
         传送到 body：Drawer 打开时会把 #app 缩放/模糊（生成新的层叠上下文），留在 #app 内会被遮住 -->
    <Teleport to="body">
        <NotificationContainer />
    </Teleport>
    <div v-if="capabilities.nativeWindow" class="app-shell">
        <WindowTitleBar :close-action="closeMain" />
        <div class="app-shell__body">
            <router-view />
        </div>
    </div>
    <router-view v-else />
    <WebUpdateDialog v-if="webUpdate" />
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
