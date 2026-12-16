<script setup>
// 预览器底部操作栏：图标按钮分组成导航、缩放、旋转与还原，悬停由 animal-island-vue Tooltip 提示快捷键。

import { computed } from 'vue';
import { Tooltip } from 'animal-island-vue';
import ImageViewerIcon from './ImageViewerIcon.vue';

const props = defineProps({
    total: { type: Number, default: 0 },
    index: { type: Number, default: 0 },
    scale: { type: Number, default: 1 },
    minScale: { type: Number, default: 0.25 },
    maxScale: { type: Number, default: 5 },
    ready: { type: Boolean, default: false },
    fitting: Boolean,
    canReset: { type: Boolean, default: false },
});

const emit = defineEmits([
    'prev',
    'next',
    'zoom-in',
    'zoom-out',
    'rotate-left',
    'rotate-right',
    'original',
    'fit',
    'reset',
]);

const multiple = computed(() => props.total > 1);
const canPrevious = computed(() => props.index > 0);
const canNext = computed(() => props.index < props.total - 1);
const canZoomOut = computed(() => props.ready && props.scale > props.minScale);
const canZoomIn = computed(() => props.ready && props.scale < props.maxScale);
const zoomPercent = computed(() => props.scale < 0.01 ? '<1%' : `${Math.round(props.scale * 100)}%`);
</script>

<template>
    <div class="image-viewer-toolbar" role="toolbar" aria-label="图片预览操作" aria-orientation="horizontal">
        <template v-if="multiple">
            <div class="image-viewer-toolbar__group">
                <Tooltip title="上一张  ←" placement="top" :bordered="false">
                    <button
                        type="button"
                        class="image-viewer-toolbar__button"
                        aria-label="上一张"
                        :disabled="!canPrevious"
                        @click="emit('prev')"
                    >
                        <ImageViewerIcon name="previous" :size="20" />
                    </button>
                </Tooltip>
                <Tooltip title="下一张  →" placement="top" :bordered="false">
                    <button
                        type="button"
                        class="image-viewer-toolbar__button"
                        aria-label="下一张"
                        :disabled="!canNext"
                        @click="emit('next')"
                    >
                        <ImageViewerIcon name="next" :size="20" />
                    </button>
                </Tooltip>
            </div>
            <span class="image-viewer-toolbar__divider" aria-hidden="true" />
        </template>

        <div class="image-viewer-toolbar__group">
            <Tooltip title="缩小  −" placement="top" :bordered="false">
                <button
                    type="button"
                    class="image-viewer-toolbar__button"
                    aria-label="缩小"
                    :disabled="!canZoomOut"
                    @click="emit('zoom-out')"
                >
                    <ImageViewerIcon name="zoomOut" :size="20" />
                </button>
            </Tooltip>
            <Tooltip title="原图 100%  ·  1" placement="top" :bordered="false">
                <button
                    type="button"
                    class="image-viewer-toolbar__button image-viewer-toolbar__zoom"
                    :aria-label="`当前缩放 ${zoomPercent}，查看原图`"
                    :disabled="!ready"
                    @click="emit('original')"
                >
                    {{ ready ? zoomPercent : '—' }}
                </button>
            </Tooltip>
            <Tooltip title="放大  +" placement="top" :bordered="false">
                <button
                    type="button"
                    class="image-viewer-toolbar__button"
                    aria-label="放大"
                    :disabled="!canZoomIn"
                    @click="emit('zoom-in')"
                >
                    <ImageViewerIcon name="zoomIn" :size="20" />
                </button>
            </Tooltip>
        </div>

        <span class="image-viewer-toolbar__divider" aria-hidden="true" />

        <div class="image-viewer-toolbar__group">
            <Tooltip title="向左旋转 90°  [" placement="top" :bordered="false">
                <button
                    type="button"
                    class="image-viewer-toolbar__button"
                    aria-label="向左旋转"
                    :disabled="!ready"
                    @click="emit('rotate-left')"
                >
                    <ImageViewerIcon name="rotateLeft" :size="20" />
                </button>
            </Tooltip>
            <Tooltip title="向右旋转 90°  ]" placement="top" :bordered="false">
                <button
                    type="button"
                    class="image-viewer-toolbar__button"
                    aria-label="向右旋转"
                    :disabled="!ready"
                    @click="emit('rotate-right')"
                >
                    <ImageViewerIcon name="rotateRight" :size="20" />
                </button>
            </Tooltip>
        </div>

        <span class="image-viewer-toolbar__divider" aria-hidden="true" />

        <Tooltip title="适应窗口  F" placement="top" :bordered="false">
            <button
                type="button"
                class="image-viewer-toolbar__button"
                aria-label="适应窗口"
                :aria-pressed="fitting"
                :disabled="!ready"
                @click="emit('fit')"
            >
                <ImageViewerIcon name="fit" />
            </button>
        </Tooltip>
        <Tooltip title="还原视图  0" placement="top" :bordered="false">
            <button
                type="button"
                class="image-viewer-toolbar__button"
                aria-label="还原视图"
                :disabled="!ready || !canReset"
                @click="emit('reset')"
            >
                <ImageViewerIcon name="reset" :size="20" />
            </button>
        </Tooltip>
    </div>
</template>

<style lang="less" scoped>
.image-viewer-toolbar {
    display: inline-flex;
    max-width: 100%;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 6px 8px;
    border: 1px solid var(--viewer-hairline);
    border-radius: var(--viewer-radius-lg);
    background: var(--viewer-glass);
    box-shadow: var(--viewer-shadow-dock);
    color: var(--viewer-text-secondary);
    -webkit-backdrop-filter: blur(20px) saturate(120%);
    backdrop-filter: blur(20px) saturate(120%);

    &__group {
        display: flex;
        align-items: center;
        gap: 2px;
    }

    &__divider {
        flex: none;
        width: 1px;
        height: 20px;
        margin: 0 4px;
        background: var(--viewer-hairline);
    }

    &__button {
        display: flex;
        flex: none;
        width: 38px;
        height: 38px;
        align-items: center;
        justify-content: center;
        padding: 0;
        border: 0;
        border-radius: var(--viewer-radius-sm);
        background: transparent;
        color: var(--viewer-text-secondary);
        cursor: pointer;
        transition:
            color var(--d-fast) var(--ease),
            background var(--d-fast) var(--ease),
            transform var(--d-fast) var(--ease);

        &:hover:not(:disabled) {
            background: var(--viewer-surface-hover);
            color: var(--viewer-text);
        }

        &:active:not(:disabled) {
            transform: scale(0.94);
        }

        &:focus-visible {
            outline: 2px solid var(--viewer-accent);
            outline-offset: -2px;
        }

        &:disabled {
            cursor: default;
            opacity: 0.3;
        }
    }

    &__zoom {
        display: inline-flex;
        width: 52px;
        align-items: center;
        justify-content: center;
        color: var(--viewer-text-secondary);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        line-height: 1;
        transition: color var(--d-fast) var(--ease);
    }

    &__button[aria-pressed='true'],
    &__zoom {
        background: var(--viewer-accent-soft);
        color: var(--viewer-accent);
    }

    :deep(.animal-tooltip) {
        display: inline-flex;
    }

    :deep(.animal-tooltip__bubble) {
        z-index: 30;
        padding: 6px 10px;
        border: 1px solid var(--viewer-hairline);
        border-radius: var(--viewer-radius-sm);
        background: var(--viewer-tooltip-bg);
        box-shadow: var(--viewer-shadow-tip);
        color: var(--viewer-text);
        font-size: 12px;
        font-weight: 500;
        line-height: 1.35;
        letter-spacing: 0.02em;
        white-space: nowrap;
        transition:
            opacity var(--d-fast) var(--ease),
            transform var(--d-fast) var(--ease);

        &::after {
            display: none;
        }
    }
}

@media (max-width: 520px) {
    .image-viewer-toolbar {
        gap: 2px;
        padding: 5px 6px;
        border-radius: var(--viewer-radius-md);

        &__divider {
            margin: 0 2px;
        }

        &__button {
            width: clamp(24px, calc((100vw - 120px) / 8), 34px);
            height: 34px;
            border-radius: var(--viewer-radius-sm);
        }

        &__zoom {
            width: 42px;
            font-size: 11px;
        }
    }
}

@media (prefers-reduced-motion: reduce) {
    .image-viewer-toolbar {
        &__button,
        &__zoom,
        :deep(.animal-tooltip__bubble) {
            transition: none;
        }
    }
}
</style>
