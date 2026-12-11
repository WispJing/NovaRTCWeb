<script setup>
// 自定义标题栏（仅 Tauri 桌面端渲染）：拖拽区 + 最小化/最大化/关闭
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { getCurrentWindow } from '@tauri-apps/api/window';

const props = defineProps({
    title: { type: String, default: 'NovaRTC' },
    closeAction: { type: Function, default: null },
});

const win = getCurrentWindow();
const maximized = ref(false);
let unlistenResized = null;

async function refreshMaximized() {
    maximized.value = await win.isMaximized();
}

onMounted(async () => {
    await refreshMaximized();
    unlistenResized = await win.onResized(refreshMaximized);
});

onBeforeUnmount(() => {
    if (unlistenResized) unlistenResized();
});

function handleMinimize() {
    win.minimize();
}
function handleToggleMaximize() {
    win.toggleMaximize();
}
function handleClose() {
    if (props.closeAction) props.closeAction();
    else win.close();
}
</script>

<template>
    <div class="win-titlebar" data-tauri-drag-region>
        <div class="win-titlebar__title" data-tauri-drag-region>
            <span class="win-titlebar__logo" />
            {{ title }}
        </div>
        <div class="win-titlebar__actions">
            <button class="win-titlebar__btn" title="最小化" @click="handleMinimize">─</button>
            <button
                class="win-titlebar__btn"
                :title="maximized ? '窗口化' : '最大化'"
                @click="handleToggleMaximize"
            >
                {{ maximized ? '🗔' : '🗖' }}
            </button>
            <button class="win-titlebar__btn win-titlebar__btn--close" title="关闭" @click="handleClose">
                ✕
            </button>
        </div>
    </div>
</template>

<style scoped lang="less">
.win-titlebar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 36px;
    padding-left: 12px;
    background: var(--bg);
    border-bottom: 1px solid var(--border-subtle);
    user-select: none;
    flex-shrink: 0;
}

.win-titlebar__title {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--text);
    font-weight: 700;
    font-size: 13px;
}

.win-titlebar__logo {
    width: 14px;
    height: 14px;
    pointer-events: none;
    border-radius: 4px;
    background: linear-gradient(180deg, var(--primary-hover), var(--primary-active));
}

.win-titlebar__actions {
    display: flex;
    height: 100%;
}

.win-titlebar__btn {
    width: 44px;
    height: 100%;
    border: none;
    background: transparent;
    color: var(--text-body);
    font-size: 12px;
    cursor: pointer;
    transition: background var(--d-fast) var(--ease);

    &:hover {
        background: var(--primary-bg);
    }

    &:focus-visible {
        outline: 2px solid var(--text);
        outline-offset: -3px;
    }

    &--close:hover {
        background: var(--error);
        color: #fff;
    }
}
</style>
