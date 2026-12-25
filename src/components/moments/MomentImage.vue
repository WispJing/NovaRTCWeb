<script setup>
// 媒体只在进入可视区后鉴权读取。隐藏、切图或撤权时释放 Blob，晚到的请求不能复活旧图。
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { request } from './social.js';
import { socialConfig } from '@/config/social.js';

const { api, media, labels } = socialConfig();

const props = defineProps({ id: String, alt: String, original: Boolean });
const holder = ref(null);
const src = ref('');
const failed = ref(false);
const visible = ref(false);
let observer;

watch(() => [props.id, props.original, visible.value], async ([id, original, active], _, cleanup) => {
    failed.value = false;
    if (!id || !active) return;
    let disposed = false;
    cleanup(() => {
        disposed = true;
        if (src.value) URL.revokeObjectURL(src.value);
        src.value = '';
    });
    try {
        const data = await request(api.media, { id, variant: original ? media.original : media.thumb });
        if (!disposed) src.value = URL.createObjectURL(data);
    } catch {
        if (!disposed) failed.value = true;
    }
});

onMounted(() => {
    observer = new IntersectionObserver(([entry]) => { visible.value = entry.isIntersecting; });
    observer.observe(holder.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
    <span ref="holder" class="image">
        <img v-if="src && !failed" :src="src" :alt="alt" @error="failed = true" />
        <span v-else>{{ failed ? labels.unavailable : '…' }}</span>
    </span>
</template>

<style scoped lang="less">
.image { width: 100%; height: 100%; display: grid; place-items: center; overflow: hidden; font-size: 12px; }
img { width: 100%; height: 100%; min-height: 0; min-width: 0; object-fit: cover; }
</style>
