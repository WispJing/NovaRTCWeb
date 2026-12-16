<script setup>
// 预览器顶部信息栏：展示描述、尺寸/大小/时间等元数据和多图序号；右上角关闭随悬停提示 Esc。

import { computed } from 'vue';
import ImageViewerIcon from './ImageViewerIcon.vue';
import WindowTitleBar from '@/components/common/WindowTitleBar.vue';
import { getPlatform } from '@/platform/index.js';
import { formatDate, formatTime } from '@/utils/time.js';
import { formatBytes } from '@/utils/upload.js';

const props = defineProps({
    standalone: Boolean,
    image: { type: Object, required: true },
    activeIndex: { type: Number, required: true },
    total: { type: Number, required: true },
    naturalSize: { type: Object, default: null },
});

const emit = defineEmits(['close']);
const dragRegion = props.standalone ? getPlatform().window.dragRegion : {};

const title = computed(() => props.image.imageDescription || '图片预览');

const metadata = computed(() => {
    const items = [];
    const loaded = props.naturalSize;
    const width = loaded?.width || props.image.width;
    const height = loaded?.height || props.image.height;
    if (width > 0 && height > 0) {
        items.push(`${Math.round(width)} × ${Math.round(height)}`);
    }
    if (props.image.fileSize > 0) {
        items.push(formatBytes(props.image.fileSize));
    }
    const date = formatDate(props.image.timestamp);
    const time = formatTime(props.image.timestamp);
    if (date && time) {
        items.push(`${date} ${time}`);
    }
    return items;
});
</script>

<template>
    <header
        class="image-viewer-topbar"
        :class="{ 'image-viewer-topbar--standalone': standalone }"
        v-bind="dragRegion"
        data-viewer-interactive
        @click.stop
    >
        <div class="image-viewer-topbar__identity">
            <span class="image-viewer-topbar__icon">
                <ImageViewerIcon name="image" :size="18" />
            </span>
            <div class="image-viewer-topbar__copy">
                <span class="image-viewer-topbar__title" :title="title">{{ title }}</span>
                <span v-if="metadata.length" class="image-viewer-topbar__meta" :title="metadata.join(' · ')">
                    <template v-for="(item, index) in metadata" :key="item">
                        <span v-if="index" class="image-viewer-topbar__dot" aria-hidden="true">·</span>
                        <span>{{ item }}</span>
                    </template>
                </span>
            </div>
        </div>

        <div
            v-if="total > 1"
            class="image-viewer-topbar__counter"
            role="status"
            aria-live="polite"
            :aria-label="`第 ${activeIndex + 1} 张，共 ${total} 张`"
        >
            <span class="image-viewer-topbar__counter-current">{{ activeIndex + 1 }}</span>
            <span class="image-viewer-topbar__counter-slash" aria-hidden="true">/</span>
            <span>{{ total }}</span>
        </div>

        <div class="image-viewer-topbar__actions">
            <WindowTitleBar v-if="standalone" actions-only :close-action="() => emit('close')" />
            <div v-else class="image-viewer-topbar__close-wrap">
                <button
                    type="button"
                    class="image-viewer-topbar__close"
                    aria-label="关闭图片预览，快捷键 Esc"
                    @click="emit('close')"
                >
                    <ImageViewerIcon name="close" :size="21" />
                </button>
                <span class="image-viewer-topbar__close-tip" aria-hidden="true">
                    <span>关闭</span>
                    <kbd>Esc</kbd>
                </span>
            </div>
        </div>
    </header>
</template>

<style lang="less" scoped>
.image-viewer-topbar {
    position: relative;
    z-index: 4;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 16px;
    min-height: 72px;
    padding: 16px 22px 10px;
    background: linear-gradient(to bottom, var(--viewer-header-fade), transparent);

    &--standalone {
        user-select: none;
    }

    // Tauri 拖动区域只认实际命中的元素，标题和计数交给 header 处理。
    &--standalone &__identity,
    &--standalone &__counter {
        pointer-events: none;
    }

    &__identity {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
    }

    &__icon {
        display: flex;
        flex: 0 0 36px;
        width: 36px;
        height: 36px;
        align-items: center;
        justify-content: center;
        border: 1px solid var(--viewer-hairline);
        border-radius: var(--viewer-radius-md);
        background: var(--viewer-surface);
        color: var(--viewer-accent);
    }

    &__copy {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
    }

    &__title {
        overflow: hidden;
        color: var(--viewer-text);
        font-size: 13px;
        font-weight: 700;
        line-height: 1.4;
        letter-spacing: 0.02em;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &__meta {
        display: block;
        overflow: hidden;
        color: var(--viewer-text-secondary);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        line-height: 1.45;
        letter-spacing: 0.02em;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &__dot {
        margin: 0 6px;
        color: var(--viewer-text-muted);
    }

    &__counter {
        display: inline-flex;
        height: 34px;
        align-items: baseline;
        justify-content: center;
        gap: 6px;
        padding: 0 14px;
        border: 1px solid var(--viewer-hairline);
        border-radius: var(--viewer-radius-pill);
        background: var(--viewer-glass);
        box-shadow: var(--viewer-shadow-tip);
        color: var(--viewer-text-secondary);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        line-height: 32px;
        white-space: nowrap;
        -webkit-backdrop-filter: blur(14px);
        backdrop-filter: blur(14px);
    }

    &__counter-current {
        color: var(--viewer-text);
        font-size: 14px;
        font-weight: 800;
    }

    &__counter-slash {
        color: var(--viewer-text-muted);
    }

    &__actions {
        grid-column: 3;
        display: flex;
        justify-self: end;
    }

    &__close-wrap {
        position: relative;
        display: flex;
    }

    &__close {
        display: flex;
        width: 42px;
        height: 42px;
        align-items: center;
        justify-content: center;
        padding: 0;
        border: 1px solid var(--viewer-hairline);
        border-radius: 50%;
        background: var(--viewer-glass);
        color: var(--viewer-text-secondary);
        cursor: pointer;
        transition:
            color var(--d-fast) var(--ease),
            background var(--d-fast) var(--ease),
            border-color var(--d-fast) var(--ease),
            transform var(--d-fast) var(--ease);
        -webkit-backdrop-filter: blur(14px);
        backdrop-filter: blur(14px);

        &:hover {
            border-color: var(--viewer-hairline-strong);
            background: var(--viewer-surface-hover);
            color: var(--viewer-text);
        }

        &:active {
            transform: scale(0.94);
        }

        &:focus-visible {
            outline: 2px solid var(--viewer-accent);
            outline-offset: 3px;
        }
    }

    &__close-tip {
        position: absolute;
        top: calc(100% + 10px);
        right: 0;
        z-index: 8;
        display: flex;
        height: 32px;
        align-items: center;
        gap: 8px;
        padding: 0 9px 0 12px;
        border: 1px solid var(--viewer-hairline);
        border-radius: var(--viewer-radius-sm);
        background: var(--viewer-tooltip-bg);
        box-shadow: var(--viewer-shadow-tip);
        color: var(--viewer-text);
        font-size: 12px;
        line-height: 1;
        opacity: 0;
        pointer-events: none;
        transform: translateY(-4px);
        transition:
            opacity var(--d-fast) var(--ease),
            transform var(--d-fast) var(--ease);
        white-space: nowrap;

        &::before {
            position: absolute;
            top: -5px;
            right: 17px;
            width: 8px;
            height: 8px;
            border-top: 1px solid var(--viewer-hairline);
            border-left: 1px solid var(--viewer-hairline);
            background: var(--viewer-tooltip-bg);
            content: '';
            transform: rotate(45deg);
        }

        kbd {
            min-width: 31px;
            padding: 3px 6px;
            border: 1px solid var(--viewer-hairline-strong);
            border-radius: var(--viewer-radius-xs);
            background: var(--viewer-surface);
            color: var(--viewer-text-secondary);
            font: inherit;
            font-size: 11px;
            line-height: 1.35;
            text-align: center;
        }
    }

    &__close-wrap:hover &__close-tip,
    &__close-wrap:focus-within &__close-tip {
        opacity: 1;
        transform: translateY(0);
    }
}

@media (max-width: 640px) {
    .image-viewer-topbar {
        min-height: 60px;
        gap: 10px;
        padding: 12px 14px 8px;

        &__icon {
            flex-basis: 32px;
            width: 32px;
            height: 32px;
            border-radius: var(--viewer-radius-sm);
        }

        &__identity {
            gap: 9px;
        }

        &__counter {
            height: 30px;
            padding: 0 11px;
            font-size: 11px;
            line-height: 28px;
        }

        &__counter-current {
            font-size: 13px;
        }

        &__close {
            width: 38px;
            height: 38px;
        }
    }
}

@media (max-width: 440px) {
    .image-viewer-topbar {
        &__icon {
            display: none;
        }

        &__title {
            font-size: 12px;
        }

        &__meta {
            font-size: 10px;
        }
    }
}

// 独立窗沿用主窗的暖色标题栏，给窗口按钮留出固定空间。
.image-viewer-topbar--standalone {
    grid-template-columns: minmax(0, 1fr) auto auto;
    min-height: 44px;
    gap: 12px;
    padding: 0 0 0 12px;
    background: var(--bg);
    border-bottom: 1px solid var(--border-subtle);
    --viewer-text: var(--text);
    --viewer-text-secondary: var(--text-secondary);
    --viewer-surface-hover: var(--primary-bg);

    .image-viewer-topbar__icon {
        flex-basis: 28px;
        width: 28px;
        height: 28px;
        background: var(--primary-bg);
        color: var(--accent-ink);
        border: none;
        border-radius: var(--viewer-radius-sm);
    }

    .image-viewer-topbar__copy {
        flex: 1;
        flex-direction: row;
        align-items: baseline;
        gap: 14px;
    }

    .image-viewer-topbar__title {
        flex: none;
        max-width: 42%;
        font-size: 14px;
    }

    .image-viewer-topbar__title:only-child { max-width: 100%; }
    .image-viewer-topbar__meta { font-size: 12px; }
    .image-viewer-topbar__dot,
    .image-viewer-topbar__counter-slash { color: var(--border-strong); }

    .image-viewer-topbar__counter {
        height: 24px;
        padding: 0 10px;
        background: var(--bg-inset);
        border: none;
        box-shadow: none;
        line-height: 24px;
    }

    .image-viewer-topbar__counter-current { color: var(--accent-ink); }
    .image-viewer-topbar__actions { align-self: start; }

    @media (max-width: 680px) {
        .image-viewer-topbar__copy {
            flex-direction: column;
            align-items: stretch;
            gap: 0;
        }
        .image-viewer-topbar__title { max-width: 100%; }
        .image-viewer-topbar__meta { font-size: 11px; }
    }
}

@media (prefers-reduced-motion: reduce) {
    .image-viewer-topbar {
        &__close,
        &__close-tip {
            transition: none;
        }
    }
}
</style>
