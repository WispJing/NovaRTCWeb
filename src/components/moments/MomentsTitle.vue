<script setup>
// 浏览器使用原生窗框；桌面版将系统操作限制在当前窗口。
import { ref, onMounted } from 'vue';
import { Notification } from 'animal-island-vue';
import WindowTitleBar from '@/components/common/WindowTitleBar.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import { getPlatform } from '@/platform/index.js';
import { socialConfig } from '@/config/social.js';

defineProps({ unread: Number });
defineEmits(['publish', 'refresh', 'menu']);
const controls = getPlatform().window;
const { labels, toastPosition } = socialConfig();
const pinned = ref(false);
const busy = ref(false);

async function syncPin(toggle = false) {
    if (!controls || busy.value) return;
    busy.value = true;
    try {
        if (toggle) await controls.pin(!pinned.value);
        pinned.value = await controls.isPinned();
    } catch {
        Notification.error({ message: labels.pinFailed, position: toastPosition });
    } finally {
        busy.value = false;
    }
}
onMounted(() => syncPin());
</script>

<template>
    <header class="bar" v-bind="controls?.dragRegion">
        <button class="brand" :title="labels.menu" @click="$emit('menu')"><i />{{ labels.title }}<AiBadge :count="unread" /></button>
        <button :title="labels.refresh" :aria-label="labels.refresh" @click="$emit('refresh')">
            <svg viewBox="0 0 24 24"><path d="M20 9a8.5 8.5 0 1 0 0 6M20 4v5h-5" /></svg>
        </button>
        <button :title="labels.publish" :aria-label="labels.publish" @click="$emit('publish')">
            <svg viewBox="0 0 24 24"><path d="M4 7h3l2-3h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>
        </button>
        <template v-if="controls">
            <button :aria-pressed="pinned" :title="pinned ? labels.unpin : labels.pin" :disabled="busy" @click="syncPin(true)">
                <svg viewBox="0 0 24 24"><path d="M14 3l7 7-3 1-4 4-1 5-9-9 5-1 4-4zM9 15l-6 6"/></svg>
            </button>
            <WindowTitleBar actions-only :close-action="controls.close" />
        </template>
    </header>
</template>

<style scoped lang="less">
.bar {
    display: flex; align-items: center; flex: none; height: 40px; min-width: 0;
    border-bottom: 1px solid var(--social-divider); background: var(--bg-social-surface); user-select: none;
    > button {
        display: inline-flex; align-items: center; justify-content: center; gap: 8px;
        flex: none; width: 38px; height: 100%; border: 0; background: none; color: var(--icon-header); cursor: pointer;
        &:hover, &[aria-pressed=true] { color: var(--accent-ink); background: var(--primary-bg); }
        &:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: -3px; }
        &:disabled { cursor: default; opacity: 0.5; }
    }
    .brand { width: auto; padding: 0 14px; font-size: 14px; font-weight: 700; margin-right: auto; color: var(--text); }
    i { width: 13px; height: 13px; border-radius: 4px; background: var(--primary); }
    svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
    :deep(.win-titlebar--actions) { --viewer-text-secondary: var(--icon-header); --viewer-text: var(--icon-header); --viewer-surface-hover: var(--bg-hover); }
}
</style>
