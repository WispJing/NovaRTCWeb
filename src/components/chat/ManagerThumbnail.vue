<script setup>
// 虚拟列表会预挂载缓冲行；只为可见图片持有订阅和本窗口的 Blob 地址。
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Image } from 'animal-island-vue';

const props = defineProps({
    message: { type: Object, required: true },
    loadImage: { type: Function, required: true },
    enabled: Boolean,
    mediaEpoch: Number,
});
const target = ref(null);
const visible = ref(false);
const revision = ref(0);
const src = ref('');
let observer;

function observe() {
    observer?.disconnect();
    visible.value = false;
    if (!document.hidden) observer?.observe(target.value);
}
onMounted(() => {
    if (!window.IntersectionObserver) return;
    observer = new IntersectionObserver((entries) => {
        visible.value = !document.hidden && entries.at(-1).intersectionRatio > 0;
    }, { threshold: 0.001 });
    document.addEventListener('visibilitychange', observe);
    observe();
});
onBeforeUnmount(() => {
    observer?.disconnect();
    document.removeEventListener('visibilitychange', observe);
});

watch([visible, () => props.enabled, () => props.message, () => props.mediaEpoch, revision], async (_, __, cleanup) => {
    if (!visible.value || !props.enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 32000);
    cleanup(() => {
        clearTimeout(timer);
        controller.abort();
        if (src.value) URL.revokeObjectURL(src.value);
        src.value = '';
    });
    try {
        const blob = await props.loadImage(props.message, {
            signal,
            onInvalidate() { if (!signal.aborted) revision.value++; },
        });
        if (!signal.aborted && blob) src.value = URL.createObjectURL(blob);
    } catch {
        // 不回退到消息原地址；再次进入可见范围时重试。
    } finally {
        clearTimeout(timer);
    }
}, { flush: 'sync' });
</script>

<template>
    <div ref="target" class="manager-thumbnail">
        <Image v-if="src" :key="src" :src="src" :alt="message.imageDescription || '聊天图片'" :width="112" :height="80" color="default" :preview="false" />
        <span v-else>{{ message.imageDescription || '[图片]' }}</span>
    </div>
</template>

<style lang="less" scoped>
.manager-thumbnail {
    min-height: 80px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
}
</style>
