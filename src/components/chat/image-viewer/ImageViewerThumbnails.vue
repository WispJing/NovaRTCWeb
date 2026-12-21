<script setup>
// 多图缩略图条：当前项高亮并自动滚动到可视区域中央，纵向滚轮转换为横向滚动。
// 按实际进入横向视口的按钮上报 key，不能提前解析整段历史图片。

import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ImageViewerIcon from './ImageViewerIcon.vue';

const props = defineProps({
    images: { type: Array, required: true },
    activeIndex: { type: Number, default: 0 },
});

const emit = defineEmits(['select', 'visible']);

const stripRef = ref(null);
let resizeObserver;
let intersectionObserver;
const failedUrls = ref(new Map());

function prefersReducedMotion() {
    return typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

async function centerActive(behavior = 'smooth') {
    await nextTick();
    const strip = stripRef.value;
    if (!strip) return;
    const active = strip.querySelector(`[data-viewer-thumbnail="${props.activeIndex}"]`);
    if (!(active instanceof HTMLElement)) return;
    const left = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    strip.scrollTo({
        left: Math.max(0, left),
        behavior: behavior === 'auto' || prefersReducedMotion() ? 'auto' : 'smooth',
    });
}

function observeThumbnails() {
    intersectionObserver?.disconnect();
    const strip = stripRef.value;
    if (!strip || typeof IntersectionObserver !== 'function') return;
    const visible = new Set();
    intersectionObserver = new IntersectionObserver((entries, observer) => {
        if (observer !== intersectionObserver) return;
        for (const entry of entries) {
            const key = entry.target.dataset.viewerKey;
            if (entry.isIntersecting) visible.add(key);
            else visible.delete(key);
        }
        emit('visible', [...visible]);
    }, { root: strip });
    for (const button of strip.children) intersectionObserver.observe(button);
}

function onStripWheel(event) {
    const strip = stripRef.value;
    if (!strip) return;
    const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? strip.clientHeight : 1;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    event.preventDefault();
    strip.scrollLeft += delta * unit;
}

onMounted(() => {
    void centerActive('auto');
    observeThumbnails();
    if (typeof ResizeObserver === 'function') {
        resizeObserver = new ResizeObserver(() => centerActive('auto'));
        resizeObserver.observe(stripRef.value);
    }
});

onBeforeUnmount(() => {
    resizeObserver?.disconnect();
    intersectionObserver?.disconnect();
    intersectionObserver = null;
});

watch(() => props.activeIndex, () => {
    void centerActive('smooth');
});

watch(() => props.images, () => {
    failedUrls.value.clear();
    void centerActive('auto');
    observeThumbnails();
}, { flush: 'post' });
</script>

<template>
    <div class="image-viewer-thumbnails" role="group" aria-label="图片缩略图">
        <div
            ref="stripRef"
            class="image-viewer-thumbnails__strip"
            @wheel="onStripWheel"
        >
            <button
                v-for="(image, index) in images"
                :key="image.key"
                type="button"
                class="image-viewer-thumbnails__item"
                :class="{ 'image-viewer-thumbnails__item--active': index === activeIndex }"
                :data-viewer-thumbnail="index"
                :data-viewer-key="image.key"
                :aria-label="`查看第 ${index + 1} 张${image.imageDescription ? `：${image.imageDescription}` : ''}`"
                :aria-current="index === activeIndex ? 'true' : undefined"
                @click="emit('select', index)"
            >
                <span class="image-viewer-thumbnails__placeholder" aria-hidden="true">
                    <ImageViewerIcon v-if="image.failed || failedUrls.get(image.key) === image.imageUrl" name="image" :size="18" />
                </span>
                <img
                    v-if="image.imageUrl && failedUrls.get(image.key) !== image.imageUrl"
                    class="image-viewer-thumbnails__img"
                    :src="image.imageUrl"
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                    @load="failedUrls.delete(image.key)"
                    @error="failedUrls.set(image.key, $event.currentTarget.src)"
                />
            </button>
        </div>
    </div>
</template>

<style lang="less" scoped>
.image-viewer-thumbnails {
    --thumb-size: clamp(36px, 7vh, 56px);
    max-width: min(820px, 100%);
    min-width: 0;
    border-radius: var(--viewer-radius-md);
    background: var(--viewer-surface);

    &__strip {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        overflow-x: auto;
        overflow-y: hidden;
        padding: 8px 9px 6px;
        overscroll-behavior: contain;
        scrollbar-width: none;
        -ms-overflow-style: none;

        &::-webkit-scrollbar {
            display: none;
        }
    }

    &__item {
        position: relative;
        display: block;
        flex: 0 0 var(--thumb-size);
        width: var(--thumb-size);
        height: var(--thumb-size);
        padding: 0;
        border: 2px solid transparent;
        border-radius: var(--viewer-radius-sm);
        background: var(--viewer-surface);
        opacity: 0.56;
        cursor: pointer;
        overflow: hidden;
        transition:
            opacity var(--d-fast) var(--ease),
            border-color var(--d-fast) var(--ease),
            box-shadow var(--d-fast) var(--ease),
            transform var(--d-fast) var(--ease);

        &:hover {
            opacity: 0.88;
        }

        &:active {
            transform: scale(0.96);
        }

        &:focus-visible {
            outline: 2px solid var(--viewer-accent);
            outline-offset: 2px;
        }
    }

    &__item--active {
        border-color: var(--viewer-accent);
        box-shadow: 0 0 0 2px var(--viewer-accent-soft);
        opacity: 1;
        transform: translateY(-2px) scale(1.05);

        &:hover {
            opacity: 1;
        }
    }

    &__placeholder,
    &__img {
        position: absolute;
        inset: 0;
        display: flex;
        width: 100%;
        height: 100%;
        align-items: center;
        justify-content: center;
    }

    &__placeholder {
        background: linear-gradient(135deg, var(--viewer-surface), var(--viewer-glass-strong));
        color: var(--viewer-text-muted);
    }

    &__img {
        object-fit: cover;
        pointer-events: none;
        -webkit-user-drag: none;
    }
}

@media (max-width: 520px) {
    .image-viewer-thumbnails__strip {
        gap: 6px;
    }
}

@media (prefers-reduced-motion: reduce) {
    .image-viewer-thumbnails__item {
        transition: none;
    }
}
</style>
