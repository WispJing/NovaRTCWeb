<script setup>
import { invoke } from '@tauri-apps/api/core';
import { onBeforeUnmount, watch } from 'vue';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Notification, NotificationContainer } from 'animal-island-vue';
import WindowTitleBar from '@/components/common/WindowTitleBar.vue';
import { useChatStore } from '@/stores/chat.js';
import { useSettingStore } from '@/stores/setting.js';
import { useUserStore } from '@/stores/user.js';
import { isTauri, isWindowsTauri } from '@/utils/platform.js';

const isDesktop = isTauri();
const isWindowsDesktop = isWindowsTauri();
const settingStore = useSettingStore();
const chatStore = isWindowsDesktop ? useChatStore() : null;
const trayRestoreListener = isWindowsDesktop ? getCurrentWindow().listen('tray-main-shown', () => {
    chatStore.mainHiddenToTray = false;
}).catch((error) => {
    console.warn('[Tray] 无法监听主窗口恢复', error);
    return null;
}) : null;

onBeforeUnmount(() => {
    trayRestoreListener?.then((unlisten) => unlisten?.());
});

async function closeToTray() {
    if (!chatStore || chatStore.mainHiddenToTray) return;
    chatStore.mainHiddenToTray = true;
    try {
        if (!await trayRestoreListener) throw new Error('Tray restore listener unavailable');
        // 托盘初始化失败时没有恢复入口，沿用普通关闭。
        if (!await invoke('hide_main_to_tray')) {
            chatStore.mainHiddenToTray = false;
            await getCurrentWindow().close();
        }
    } catch (error) {
        chatStore.mainHiddenToTray = false;
        console.warn('[Tray] 隐藏主窗口失败', error);
        const reason = error instanceof Error ? error.message : String(error);
        const description = /not allowed|acl|command .*not found/i.test(reason)
            ? '当前客户端未授权或不支持托盘命令，请安装最新 Windows 客户端。'
            : '窗口已保留，可关闭「关闭到托盘」后重试。';
        Notification.error({ message: '无法隐藏到托盘', description, position: 'topRight' });
    }
}

// 主窗口根组件在登录、聊天页面切换时不卸载，退出登录也能清除系统角标。
if (chatStore) {
    const userStore = useUserStore();
    const hasTaskbarUnread = () => userStore.isLoggedIn && chatStore.unreadBadgeTotal > 0;
    let badgeUpdate = Promise.resolve();

    watch(hasTaskbarUnread, (hasUnread) => {
        // 串行调用并跳过已经过时的状态，避免快速读消息或登出后残留红点。
        badgeUpdate = badgeUpdate.then(() => {
            if (hasTaskbarUnread() === hasUnread) {
                return invoke('set_taskbar_unread', { hasUnread });
            }
        }).catch((error) => {
            console.warn('[Taskbar] 更新未读红点失败', error);
        });
    }, { immediate: true });

    let trayUpdate = Promise.resolve();
    watch([hasTaskbarUnread, () => chatStore.realtimeUnreadRevision], ([hasUnread, revision], previous) => {
        const flash = previous?.length === 2 && revision > previous[1];
        trayUpdate = trayUpdate.then(() => {
            if (hasTaskbarUnread() === hasUnread) {
                return invoke('set_tray_unread', { hasUnread, flash });
            }
        }).catch((error) => {
            console.warn('[Tray] 更新未读状态失败', error);
        });
    }, { immediate: true });
}
</script>

<template>
    <!-- NotificationContainer 全局挂载一次，Notification 命令式提示依赖它 -->
    <NotificationContainer />
    <div v-if="isDesktop" class="app-shell">
        <WindowTitleBar :close-action="isWindowsDesktop && settingStore.closeToTray ? closeToTray : null" />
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
