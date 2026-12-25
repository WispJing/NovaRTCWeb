<script setup>
// 左栏把核心导航、布局/设置和账号操作分开，桌面窗口操作由标题栏负责。

import { computed, inject, ref } from 'vue';
import { Tooltip } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import { useUserStore } from '@/stores/user.js';
import { socialConfig } from '@/config/social.js';

defineProps({
    activeMenu: { type: String, default: 'message' },
    unreadTotal: { type: Number, default: 0 },
    unreadDot: { type: Boolean, default: false },
    pendingCount: { type: Number, default: 0 },
    momentsDot: Boolean,
    fullscreen: { type: Boolean, default: true },
    showLayoutToggle: { type: Boolean, default: true },
});

const emit = defineEmits(['select']);
const userStore = useUserStore();
const moments = socialConfig();
const webUpdate = inject('webUpdate', null);
const updateReady = computed(() => webUpdate?.status?.enabled && !!webUpdate.status.pending);
const account = ref(null);
const accountTrigger = ref(null);

const MENUS = [
    { key: 'message', label: '会话', path: 'M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-3.2A7.5 7.5 0 1 1 20 11.5ZM9 11.5h7M9 14.5h4' },
    { key: 'contact', label: '通讯录', path: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8M13.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z' },
    { key: moments.menuKey, label: moments.labels.sideMenu, path: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM6 4l6 8M14 2l-2 10M21.5 9 12 12M18 20l-6-8M10 22l2-10M2.5 15l9.5-3' },
    { key: 'file', label: '文件中心', path: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z' },
];

function closeAccount(restoreFocus = false) {
    if (!account.value?.open) return;
    account.value.open = false;
    if (restoreFocus) accountTrigger.value?.focus();
}

function select(key) {
    closeAccount(true);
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

        <nav class="side-menu__list" aria-label="主要模块">
            <Tooltip v-for="menu in MENUS" :key="menu.key" :title="menu.label" placement="right">
                <button
                    type="button"
                    class="side-menu__item"
                    :class="{ 'side-menu__item--active': activeMenu === menu.key }"
                    :aria-label="menu.label"
                    :aria-current="activeMenu === menu.key ? 'page' : undefined"
                    @click="select(menu.key)"
                >
                    <svg class="side-menu__icon" viewBox="0 0 24 24" aria-hidden="true">
                        <path :d="menu.path" />
                    </svg>
                    <AiBadge
                        v-if="menu.key === 'message'"
                        class="side-menu__badge"
                        :count="unreadTotal"
                        :dot="unreadDot"
                    />
                    <AiBadge v-if="menu.key === 'contact'" class="side-menu__badge" :count="pendingCount" />
                    <AiBadge v-if="menu.key === moments.menuKey && momentsDot" class="side-menu__badge" dot />
                </button>
            </Tooltip>
        </nav>

        <div class="side-menu__bottom" role="group" aria-label="应用与账号">
            <Tooltip v-if="showLayoutToggle" :title="fullscreen ? '窗口布局' : '铺满页面'" placement="right">
                <button
                    type="button"
                    class="side-menu__item"
                    :aria-label="fullscreen ? '切换为窗口布局' : '铺满页面'"
                    @click="select('toggleFullscreen')"
                >
                    <svg class="side-menu__icon" viewBox="0 0 24 24" aria-hidden="true">
                        <path v-if="fullscreen" d="M9 5H5v4m10-4h4v4M5 15v4h4m10-4v4h-4M9 9h6v6H9Z" />
                        <path v-else d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
                    </svg>
                </button>
            </Tooltip>
            <Tooltip :title="updateReady ? '设置 · 界面更新已就绪' : '设置'" placement="right">
                <button type="button" class="side-menu__item" :aria-label="updateReady ? '设置，有界面更新' : '设置'" @click="select('setting')">
                    <svg class="side-menu__icon" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M4 6h16M4 12h16M4 18h16M9 3.5v5m6 1v5m-7 1v5" />
                    </svg>
                    <AiBadge v-if="updateReady" class="side-menu__badge" dot aria-hidden="true" />
                </button>
            </Tooltip>
            <details
                ref="account"
                class="side-menu__account"
                @focusout="!$event.currentTarget.contains($event.relatedTarget) && closeAccount()"
                @keydown.esc.stop="closeAccount(true)"
            >
                <summary ref="accountTrigger" class="side-menu__item" title="账号操作" aria-label="账号操作">
                    <AiAvatar :name="userStore.userInfo?.username || ''" :src="userStore.userInfo?.avatarUrl || ''" :size="32" />
                </summary>
                <div class="side-menu__account-panel">
                    <span class="side-menu__account-name" :title="userStore.userInfo?.username">
                        {{ userStore.userInfo?.username || '当前账号' }}
                    </span>
                    <button type="button" @click="select('manage')">后台管理</button>
                    <button type="button" @click="select('logout')">退出登录</button>
                </div>
            </details>
        </div>
    </div>
</template>

<style lang="less" scoped>
.side-menu {
    display: flex;
    flex: 0 0 64px;
    flex-direction: column;
    align-items: center;
    padding: 12px 0;
    background: var(--bg);
    border-right: 1px solid var(--border-subtle);

    &__logo {
        margin-bottom: 14px;
    }

    &__logo-text {
        display: flex;
        width: 36px;
        height: 36px;
        align-items: center;
        justify-content: center;
        border-radius: var(--r-sm);
        background: var(--primary-bg);
        color: var(--accent-ink);
        font-size: 20px;
        font-weight: 900;
        user-select: none;
    }

    &__list,
    &__bottom {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
    }

    &__list {
        flex: 1;
    }

    &__bottom {
        padding-top: 8px;
        border-top: 1px solid var(--border-subtle);
    }

    &__item {
        position: relative;
        display: flex;
        width: 42px;
        height: 42px;
        align-items: center;
        justify-content: center;
        border: 0;
        border-radius: var(--r-sm);
        background: transparent;
        color: var(--icon-nav);
        cursor: pointer;
        transition: background var(--d-fast) var(--ease), color var(--d-fast) var(--ease);

        &:hover {
            background: var(--bg-hover);
        }

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
            outline-offset: 2px;
        }

        &--active,
        &--active:hover {
            background: var(--primary-bg);
            color: var(--accent-ink);
        }
    }

    &__icon {
        width: 20px;
        height: 20px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.8;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    &__badge {
        position: absolute;
        top: 0;
        right: 0;
    }

    &__account {
        position: relative;

        summary::-webkit-details-marker {
            display: none;
        }

        &[open] summary {
            background: var(--primary-bg);
        }
    }

    &__account-panel {
        position: absolute;
        z-index: 10;
        bottom: 0;
        left: calc(100% + 8px);
        display: grid;
        gap: 2px;
        width: 148px;
        padding: 6px;
        border: 1px solid var(--border-subtle);
        border-radius: var(--r-sm);
        background: var(--bg-content);
        box-shadow: var(--shadow-surface);

        button {
            padding: 8px 10px;
            border: 0;
            border-radius: var(--r-sm);
            background: transparent;
            color: var(--text-body);
            font: inherit;
            font-size: 13px;
            text-align: left;
            cursor: pointer;

            &:hover {
                background: var(--bg-disabled);
            }
        }
    }

    &__account-name {
        .ellipsis();
        padding: 6px 10px;
        color: var(--text);
        font-size: 12px;
        font-weight: 700;
    }

    &__item:focus-visible,
    &__account-panel button:focus-visible {
        outline: 2px solid var(--accent-ink);
        outline-offset: -2px;
    }
}
</style>
