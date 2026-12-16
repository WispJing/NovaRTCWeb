<script setup>
// 自定义标题栏：各窗口提供自己的关闭操作；预览窗已有信息栏，只嵌入窗口按钮。
import { Notification } from 'animal-island-vue';
import { useWindowState } from '@/composables/useWindowState.js';
import { getPlatform } from '@/platform/index.js';

const props = defineProps({
    title: { type: String, default: 'NovaRTC' },
    actionsOnly: Boolean,
    closeAction: { type: Function, required: true },
});

const controls = getPlatform().window;
const maximized = useWindowState();

async function run(action) {
    try {
        await action();
    } catch (error) {
        console.warn('[Window] 窗口操作失败', error);
        Notification.error({ message: '窗口操作失败', position: 'topRight' });
    }
}
</script>

<template>
    <div class="win-titlebar" :class="{ 'win-titlebar--actions': actionsOnly }" v-bind="actionsOnly ? {} : controls.dragRegion">
        <div v-if="!actionsOnly" class="win-titlebar__title" v-bind="controls.dragRegion">
            <span class="win-titlebar__logo" />
            {{ title }}
        </div>
        <div class="win-titlebar__actions">
            <button class="win-titlebar__btn" title="最小化" @click="run(controls.minimize)">─</button>
            <button
                class="win-titlebar__btn"
                :title="maximized ? '窗口化' : '最大化'"
                @click="run(controls.toggleMaximize)"
            >
                {{ maximized ? '🗔' : '🗖' }}
            </button>
            <button class="win-titlebar__btn win-titlebar__btn--close" title="关闭" @click="run(props.closeAction)">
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

    &--actions {
        padding-left: 0;
        background: transparent;
        border-bottom: none;
        --text-body: var(--viewer-text-secondary);
        --text: var(--viewer-text);
        --primary-bg: var(--viewer-surface-hover);
    }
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
