<script setup>
// 左侧主菜单栏：消息/联系人/文件/设置/后台/退出

import { Tooltip } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import { useUserStore } from '@/stores/user.js';

defineProps({
    activeMenu: { type: String, default: 'message' },
    unreadTotal: { type: Number, default: 0 },
    unreadDot: { type: Boolean, default: false },
    pendingCount: { type: Number, default: 0 },
    fullscreen: { type: Boolean, default: true },
});

const emit = defineEmits(['select']);

const userStore = useUserStore();

const MENUS = [
    { key: 'message', icon: '💬', label: '消息' },
    { key: 'contact', icon: '👥', label: '联系人' },
    { key: 'file', icon: '📁', label: '文件' },
];

function select(key) {
    emit('select', key);
}
</script>

<template>
    <div class="side-menu">
        <div class="side-menu__logo">
            <Tooltip title="NovaRTC IM" placement="right">
                <span class="side-menu__logo-text">N</span>
            </Tooltip>
        </div>

        <div class="side-menu__list">
            <Tooltip
                v-for="menu in MENUS"
                :key="menu.key"
                :title="menu.label"
                placement="right"
            >
                <button
                    class="side-menu__item"
                    :class="{ 'side-menu__item--active': activeMenu === menu.key }"
                    @click="select(menu.key)"
                >
                    <span class="side-menu__icon">{{ menu.icon }}</span>
                    <AiBadge
                        v-if="menu.key === 'message'"
                        class="side-menu__badge"
                        :count="unreadTotal"
                        :dot="unreadDot"
                    />
                    <AiBadge
                        v-if="menu.key === 'contact'"
                        class="side-menu__badge"
                        :count="pendingCount"
                    />
                </button>
            </Tooltip>
        </div>

        <div class="side-menu__bottom">
            <Tooltip :title="fullscreen ? '窗口化' : '最大化'" placement="right">
                <button class="side-menu__item" @click="select('toggleFullscreen')">
                    <span class="side-menu__icon">{{ fullscreen ? '🗔' : '🗖' }}</span>
                </button>
            </Tooltip>
            <Tooltip title="设置" placement="right">
                <button
                    class="side-menu__item"
                    :class="{ 'side-menu__item--active': activeMenu === 'setting' }"
                    @click="select('setting')"
                >
                    <span class="side-menu__icon">⚙️</span>
                </button>
            </Tooltip>
            <Tooltip title="后台管理" placement="right">
                <button class="side-menu__item" @click="select('manage')">
                    <span class="side-menu__icon">🛠️</span>
                </button>
            </Tooltip>
            <Tooltip title="退出登录" placement="right">
                <button class="side-menu__item" @click="select('logout')">
                    <span class="side-menu__icon">🚪</span>
                </button>
            </Tooltip>
            <Tooltip
                :title="userStore.userInfo ? userStore.userInfo.username : ''"
                placement="right"
            >
                <div class="side-menu__avatar" @click="select('setting')">
                    <AiAvatar
                        :name="userStore.userInfo ? userStore.userInfo.username : ''"
                        :src="userStore.userInfo ? userStore.userInfo.avatarUrl : ''"
                        :size="36"
                    />
                </div>
            </Tooltip>
        </div>
    </div>
</template>

<style lang="less" scoped>
.side-menu {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 64px;
    padding: 14px 0;
    background: var(--bg-content);
    border-right: 2px solid var(--border);

    &__logo {
        margin-bottom: 18px;
    }

    &__logo-text {
        display: flex;
        width: 40px;
        height: 40px;
        align-items: center;
        justify-content: center;
        border-radius: var(--r-base);
        background: var(--primary);
        color: #fff;
        font-size: 20px;
        font-weight: 900;
        box-shadow: 0 3px 0 0 var(--primary-active);
        user-select: none;
    }

    &__list {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    &__bottom {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
    }

    &__item {
        position: relative;
        display: flex;
        width: 44px;
        height: 44px;
        align-items: center;
        justify-content: center;
        border: 2px solid transparent;
        border-radius: var(--r-base);
        background: transparent;
        cursor: pointer;
        transition: all var(--d-fast) var(--ease);

        &:hover {
            background: #efe9d2;
            transform: translateY(-1px);
        }

        &--active {
            background: var(--primary-bg);
            border-color: var(--primary);
        }
    }

    &__icon {
        font-size: 21px;
        line-height: 1;
    }

    &__badge {
        position: absolute;
        top: -3px;
        right: -3px;
    }

    &__avatar {
        margin-top: 4px;
        cursor: pointer;
        line-height: 0;
    }
}
</style>
