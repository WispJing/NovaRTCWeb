<script setup>
// 多图缩略图条：当前项高亮并自动滚动到可视区域中央，纵向滚轮转换为横向滚动。
// 缩略图使用原生懒加载，避免打开预览时一次性请求整段历史图片；加载失败时保留占位。

import { nextTick, onMounted, ref, watch } from 'vue';
import ImageViewerIcon from './ImageViewerIcon.vue';

const props = defineProps({
    images: { type: Array, required: true },
    activeIndex: { type: Number, default: 0 },
});

const emit = defineEmits(['select']);

const stripRef = ref(null);
const failedKeys = ref(new Set());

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

function onThumbnailError(key) {
    failedKeys.value.add(key);
}

function onThumbnailLoad(key) {
    failedKeys.value.delete(key);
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
});

watch(() => props.activeIndex, () => {
    void centerActive('smooth');
});

watch(() => props.images, () => {
    failedKeys.value = new Set();
    void centerActive('auto');
});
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
                :aria-label="`查看第 ${index + 1} 张${image.imageDescription ? `：${image.imageDescription}` : ''}`"
                :aria-current="index === activeIndex ? 'true' : undefined"
                @click="emit('select', index)"
            >
                <span class="image-viewer-thumbnails__placeholder" aria-hidden="true">
                    <ImageViewerIcon v-if="failedKeys.has(image.key)" name="image" :size="18" />
                </span>
                <img
                    v-if="!failedKeys.has(image.key)"
                    class="image-viewer-thumbnails__img"
                    :src="image.imageUrl"
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                    @load="onThumbnailLoad(image.key)"
                    @error="onThumbnailError(image.key)"
                />
            </button>
        </div>
    </div>
</template>

<style lang="less" scoped>
.image-viewer-thumbnails {
    max-width: min(720px, calc(100vw - 40px));
    padding: 5px;
    border: 1px solid var(--viewer-hairline);
    border-radius: var(--viewer-radius-lg);
    background: var(--viewer-glass);
    box-shadow: var(--viewer-shadow-dock);
    -webkit-backdrop-filter: blur(20px) saturate(120%);
    backdrop-filter: blur(20px) saturate(120%);

    &__strip {
        display: flex;
        align-items: center;
        gap: 8px;
        overflow-x: auto;
        overflow-y: hidden;
        padding: 3px;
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
        flex: 0 0 52px;
        width: 52px;
        height: 52px;
        padding: 0;
        border: 2px solid transparent;
        border-radius: var(--viewer-radius-md);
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
        transform: translateY(-1px);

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
    .image-viewer-thumbnails {
        max-width: calc(100vw - 24px);
        padding: 4px;
        border-radius: var(--viewer-radius-md);

        &__strip {
            gap: 6px;
            padding: 2px;
        }

        &__item {
            flex-basis: 46px;
            width: 46px;
            height: 46px;
            border-radius: var(--viewer-radius-sm);
        }
    }
}

@media (prefers-reduced-motion: reduce) {
    .image-viewer-thumbnails__item {
        transition: none;
    }
}
</style>
