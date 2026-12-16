<script setup>
// 聊天图片预览器入口：保留父组件 ref.open(images, index) / ref.close() 的调用契约。
// 打开时只快照有效图片，负责当前索引、键盘快捷键、背景滚动锁、相邻图预加载与焦点恢复；
// 变换、画布、顶部信息栏、缩略图与工具栏拆分在 ./image-viewer/ 下。

import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import ImageViewerTopBar from './image-viewer/ImageViewerTopBar.vue';
import ImageViewerStage from './image-viewer/ImageViewerStage.vue';
import ImageViewerThumbnails from './image-viewer/ImageViewerThumbnails.vue';
import ImageViewerToolbar from './image-viewer/ImageViewerToolbar.vue';
import { normalizeViewerImages } from './image-viewer/imageViewerModel.js';
import { useImageViewerTransform } from './image-viewer/useImageViewerTransform.js';

const props = defineProps({ standalone: Boolean });
const emit = defineEmits(['close']);
const visible = ref(false);
/** @type {import('vue').Ref<Array<import('./image-viewer/imageViewerModel.js').ViewerImage>>} */
const images = ref([]);
const activeIndex = ref(0);
const stageSession = ref(0);
const direction = ref(1);
const imageState = ref('loading');
const naturalSize = ref(null);
const snapTransform = ref(false);
const rootRef = ref(null);

const transform = useImageViewerTransform();
const { scale, minScale, maxScale, fitting, offsetX, offsetY, rotation, canPan, canReset } = transform;

const activeImage = computed(() => images.value[activeIndex.value] || null);
const isReady = computed(() => imageState.value === 'loaded' && !!activeImage.value);

let previousFocus = null;
let savedBodyStyle = null;
let preloaders = [];
let snapFrame = 0;
let keyListenerAttached = false;
let disposed = false;

function lockPageScroll() {
    if (savedBodyStyle) return;
    const { body } = document;
    const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    savedBodyStyle = {
        overflow: body.style.overflow,
        paddingRight: body.style.paddingRight,
    };
    if (scrollbarWidth > 0) {
        const currentPadding = Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
        body.style.paddingRight = `${currentPadding + scrollbarWidth}px`;
    }
    body.style.overflow = 'hidden';
}

function unlockPageScroll() {
    if (!savedBodyStyle) return;
    document.body.style.overflow = savedBodyStyle.overflow;
    document.body.style.paddingRight = savedBodyStyle.paddingRight;
    savedBodyStyle = null;
}

function cancelSnapFrame() {
    if (snapFrame) {
        cancelAnimationFrame(snapFrame);
        snapFrame = 0;
    }
    snapTransform.value = false;
}

function flashSnap() {
    if (disposed) return;
    if (snapFrame) cancelAnimationFrame(snapFrame);
    snapTransform.value = true;
    snapFrame = requestAnimationFrame(() => {
        snapFrame = requestAnimationFrame(() => {
            snapFrame = 0;
            if (!disposed) snapTransform.value = false;
        });
    });
}

function resetForImageChange() {
    // 切图时缩放、旋转与位移必须一起复位；清空原图尺寸同时让旧的平移边界失效。
    transform.setNaturalSize(0, 0);
    naturalSize.value = null;
    imageState.value = 'loading';
    flashSnap();
}

function refreshPreloads() {
    preloaders = [];
    if (!visible.value) return;
    const currentUrl = activeImage.value?.imageUrl;
    const urls = new Set();
    [-1, 1].forEach((offset) => {
        const neighbor = images.value[activeIndex.value + offset];
        if (neighbor?.imageUrl && neighbor.imageUrl !== currentUrl) {
            urls.add(neighbor.imageUrl);
        }
    });
    urls.forEach((url) => {
        const preloader = new Image();
        preloader.decoding = 'async';
        preloader.src = url;
        preloaders.push(preloader);
    });
}

function selectImage(index) {
    if (!visible.value || !Number.isInteger(index)) return false;
    if (index < 0 || index >= images.value.length || index === activeIndex.value) return false;
    direction.value = index > activeIndex.value ? 1 : -1;
    activeIndex.value = index;
    resetForImageChange();
    refreshPreloads();
    return true;
}

function navigate(delta) {
    return selectImage(activeIndex.value + delta);
}

function zoomIn() {
    if (!isReady.value) return;
    transform.zoomIn();
}

function zoomOut() {
    if (!isReady.value) return;
    transform.zoomOut();
}

function rotateBy(degrees) {
    if (!isReady.value) return;
    transform.rotateBy(degrees);
}

function resetView() {
    if (!isReady.value || !canReset.value) return;
    transform.reset();
    flashSnap();
}

function handleViewportChange(size) {
    transform.setViewport(size);
    flashSnap();
}

function handleImageLoad(payload) {
    if (!activeImage.value || payload?.key !== activeImage.value.key) return;
    naturalSize.value = { width: payload.width, height: payload.height };
    transform.setNaturalSize(payload.width, payload.height);
}

function handleImageState(payload) {
    if (!activeImage.value || payload?.key !== activeImage.value.key) return;
    imageState.value = payload.state;
}

function handleWheelZoom(payload) {
    if (!isReady.value || !Number.isFinite(payload?.deltaY)) return;
    const unit = payload.deltaMode === 1 ? 16 : payload.deltaMode === 2 ? window.innerHeight || 800 : 1;
    const delta = Math.max(-240, Math.min(240, payload.deltaY * unit));
    if (!delta) return;
    // 指数倍率保留触控板细小滚动的连续性，同时给普通滚轮设置单次上限，避免跳变。
    transform.zoomByFactor(Math.exp(-delta * 0.0015), {
        x: payload.anchorX,
        y: payload.anchorY,
    });
}

function handlePan(payload) {
    if (!isReady.value) return;
    transform.panBy(payload.dx, payload.dy);
}

function handleToggleZoom() {
    if (!isReady.value) return;
    transform.toggleZoom();
}

async function focusOverlay() {
    await nextTick();
    if (disposed || !visible.value || !rootRef.value) return;
    rootRef.value.focus({ preventScroll: true });
}

function isEditableTarget(target) {
    if (!(target instanceof Element)) return false;
    if (target.closest('input, textarea, select, [role="textbox"], [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) {
        return true;
    }
    const editable = target.closest('[contenteditable]');
    return !!editable && editable.getAttribute('contenteditable') !== 'false';
}

function getFocusableElements() {
    const root = rootRef.value;
    if (!root) return [];
    return Array.from(root.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter((element) => (
        element instanceof HTMLElement
        && element.getClientRects().length > 0
        && element.getAttribute('aria-hidden') !== 'true'
    ));
}

function trapFocus(event) {
    const root = rootRef.value;
    if (!root) return;
    const focusable = getFocusableElements();
    if (!focusable.length) {
        event.preventDefault();
        root.focus({ preventScroll: true });
        return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (!root.contains(active) || active === root) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
    }
    if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
    }
}

function handleKeydown(event) {
    if (!visible.value || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (isEditableTarget(event.target)) return;
    if (event.key === 'Tab') {
        if (!props.standalone) trapFocus(event);
        return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    let handled = true;
    switch (event.key) {
        case 'Escape':
        case 'Esc':
            close();
            break;
        case 'ArrowLeft':
            navigate(-1);
            break;
        case 'ArrowRight':
            navigate(1);
            break;
        case '=':
        case '+':
            zoomIn();
            break;
        case '-':
        case '_':
            zoomOut();
            break;
        case '1':
            if (isReady.value) transform.original();
            break;
        case 'f':
        case 'F':
            if (isReady.value) transform.fit();
            break;
        case '[':
            rotateBy(-90);
            break;
        case ']':
            rotateBy(90);
            break;
        case '0':
        case 'r':
        case 'R':
            resetView();
            break;
        default:
            handled = false;
            break;
    }
    if (handled) {
        event.preventDefault();
        event.stopPropagation();
    }
}

function attachKeyListener() {
    if (keyListenerAttached) return;
    window.addEventListener('keydown', handleKeydown, true);
    keyListenerAttached = true;
}

function releaseOverlayResources() {
    if (keyListenerAttached) {
        window.removeEventListener('keydown', handleKeydown, true);
        keyListenerAttached = false;
    }
    unlockPageScroll();
    cancelSnapFrame();
}

/**
 * 打开预览。index 是传入集合中的原始位置；被过滤的空项不会改变选中目标。
 * @param {unknown} source
 * @param {number} [index]
 */
function open(source, index = 0) {
    const normalized = normalizeViewerImages(source);
    if (!normalized.length) {
        close();
        return;
    }

    const requestedIndex = Number.isInteger(index) ? index : 0;
    const matchedIndex = normalized.findIndex((image) => image.sourceIndex === requestedIndex);
    showImages(normalized, matchedIndex < 0 ? 0 : matchedIndex);
}

function showImages(normalized, index) {
    const wasVisible = visible.value;
    images.value = normalized;
    activeIndex.value = index;
    direction.value = 1;
    // 连续 open 时强制重建画布，确保重开同一张图片也会重新触发加载状态与尺寸上报。
    stageSession.value += 1;
    resetForImageChange();

    if (!wasVisible) {
        if (!props.standalone) {
            previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            lockPageScroll();
        }
        visible.value = true;
        attachKeyListener();
        void focusOverlay();
    } else if (!rootRef.value?.contains(document.activeElement)) {
        void focusOverlay();
    }
    refreshPreloads();
}

function close() {
    if (!visible.value) return;
    if (props.standalone) return emit('close');
    visible.value = false;
    images.value = [];
    activeIndex.value = 0;
    direction.value = 1;
    imageState.value = 'loading';
    naturalSize.value = null;
    transform.setNaturalSize(0, 0);
    preloaders = [];
    releaseOverlayResources();

    const focusTarget = previousFocus;
    previousFocus = null;
    if (focusTarget instanceof HTMLElement && focusTarget.isConnected) {
        focusTarget.focus({ preventScroll: true });
    }
}

/**
 * 动态更新已打开预览的图片列表：优先保持当前图片，缺失时钳制到最近的有效索引；
 * 当前图片被替换或列表清空时安全复位或关闭。
 * @param {unknown} source
 */
function updateImages(source) {
    if (!visible.value) return false;
    return replaceImages(normalizeViewerImages(source));
}

// 独立窗快照已经过滤且带稳定 key，不能再次按 URL 出现顺序生成 key。
function applySnapshot({ images, selectedKey }) {
    if (selectedKey == null) return visible.value && replaceImages(images);
    const index = images.findIndex((image) => image.key === selectedKey);
    if (index < 0) return false;
    showImages(images, index);
    return true;
}

function replaceImages(normalized) {
    if (!normalized.length) {
        close();
        return true;
    }

    const current = activeImage.value;
    const previousIndex = activeIndex.value;
    let nextIndex = -1;
    if (current) {
        nextIndex = normalized.findIndex((image) => image.key === current.key);
        if (nextIndex < 0 && props.standalone) {
            // 同批撤回多张时，原下标可能已经越过下一张仍有效的图。
            const following = new Set(images.value.slice(previousIndex + 1).map((image) => image.key));
            nextIndex = normalized.findIndex((image) => following.has(image.key));
            if (nextIndex < 0) nextIndex = normalized.length - 1;
        } else if (nextIndex < 0) {
            nextIndex = normalized.findIndex((image) => image.imageUrl === current.imageUrl);
        }
    }
    if (nextIndex < 0) nextIndex = Math.min(previousIndex, normalized.length - 1);
    nextIndex = Math.max(0, nextIndex);

    const sameImage = !!current && normalized[nextIndex].key === current.key;
    images.value = normalized;
    activeIndex.value = nextIndex;
    if (!sameImage) {
        if (props.standalone) stageSession.value += 1;
        direction.value = nextIndex >= previousIndex ? 1 : -1;
        resetForImageChange();
    }
    refreshPreloads();
    return true;
}

function handleBackdropClick(event) {
    if (!visible.value || props.standalone) return;
    const target = event.target;
    if (target instanceof Element && target.closest('[data-viewer-interactive]')) return;
    close();
}

onBeforeUnmount(() => {
    disposed = true;
    visible.value = false;
    images.value = [];
    preloaders = [];
    previousFocus = null;
    releaseOverlayResources();
});

defineExpose({ open, close, updateImages, applySnapshot });
</script>

<template>
    <Teleport to="body" :disabled="standalone">
        <Transition name="chat-image-viewer" :css="!standalone">
            <div
                v-if="visible && activeImage"
                ref="rootRef"
                class="chat-image-viewer"
                :class="{ 'chat-image-viewer--standalone': standalone }"
                :role="standalone ? 'main' : 'dialog'"
                :aria-modal="standalone ? undefined : 'true'"
                aria-label="图片预览"
                tabindex="-1"
                @click="handleBackdropClick"
                @wheel.prevent
            >
                <ImageViewerTopBar
                    :standalone="standalone"
                    :image="activeImage"
                    :active-index="activeIndex"
                    :total="images.length"
                    :natural-size="naturalSize"
                    @close="close"
                />

                <div class="chat-image-viewer__stage">
                    <ImageViewerStage
                        :key="stageSession"
                        :image="activeImage"
                        :direction="direction"
                        :scale="scale"
                        :offset-x="offsetX"
                        :offset-y="offsetY"
                        :rotation="rotation"
                        :pannable="canPan"
                        :snap-transform="snapTransform"
                        @viewport-change="handleViewportChange"
                        @image-load="handleImageLoad"
                        @image-state="handleImageState"
                        @wheel-zoom="handleWheelZoom"
                        @pan="handlePan"
                        @toggle-zoom="handleToggleZoom"
                    />
                </div>

                <footer class="chat-image-viewer__dock" data-viewer-interactive @click.stop>
                    <ImageViewerThumbnails
                        v-if="images.length > 1"
                        :images="images"
                        :active-index="activeIndex"
                        @select="selectImage"
                    />
                    <ImageViewerToolbar
                        :total="images.length"
                        :index="activeIndex"
                        :scale="scale"
                        :min-scale="minScale"
                        :max-scale="maxScale"
                        :fitting="fitting"
                        :ready="isReady"
                        :can-reset="canReset"
                        @prev="navigate(-1)"
                        @next="navigate(1)"
                        @zoom-in="zoomIn"
                        @zoom-out="zoomOut"
                        @rotate-left="rotateBy(-90)"
                        @rotate-right="rotateBy(90)"
                        @original="transform.original()"
                        @fit="transform.fit()"
                        @reset="resetView"
                    />
                </footer>
            </div>
        </Transition>
    </Teleport>
</template>

<style lang="less" scoped>
// 仅让独立窗透出系统毛玻璃，主聊天页仍使用原有底色。
:global(body:has(.chat-image-viewer--standalone)) {
    background: transparent;
}

.chat-image-viewer {
    position: fixed;
    inset: 0;
    z-index: 3000;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    width: 100%;
    height: 100%;
    height: 100dvh;
    overflow: hidden;
    background:
        radial-gradient(110% 72% at 50% 0%, var(--viewer-backdrop-glow), transparent 56%),
        var(--viewer-backdrop);
    color: var(--viewer-text);
    isolation: isolate;
    outline: none;
    -webkit-tap-highlight-color: transparent;
    -webkit-backdrop-filter: blur(4px) saturate(0.9);
    backdrop-filter: blur(4px) saturate(0.9);

    &--standalone {
        background: radial-gradient(ellipse at 50% 38%, var(--viewer-window-light), var(--viewer-window-bg) 80%);
        --viewer-dock-fade: transparent;
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
    }

    &__stage {
        position: relative;
        min-width: 0;
        min-height: 0;
        margin: clamp(6px, 2.5vh, 24px) clamp(12px, 2.4vw, 32px) 0;
    }

    &__dock {
        position: relative;
        z-index: 4;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        padding: clamp(8px, 2vh, 20px) 20px calc(16px + env(safe-area-inset-bottom));
        background: linear-gradient(to top, var(--viewer-dock-fade), transparent);
    }
}

.chat-image-viewer-enter-active,
.chat-image-viewer-leave-active {
    transition: opacity 0.22s var(--ease);
}

.chat-image-viewer-enter-from,
.chat-image-viewer-leave-to {
    opacity: 0;
}

@media (max-height: 620px) {
    .chat-image-viewer__dock {
        gap: 8px;
        padding-top: 8px;
        padding-bottom: calc(12px + env(safe-area-inset-bottom));
    }
}

@media (max-width: 520px) {
    .chat-image-viewer__dock {
        gap: 8px;
        padding-right: 12px;
        padding-left: 12px;
    }
}

@media (prefers-reduced-motion: reduce) {
    .chat-image-viewer-enter-active,
    .chat-image-viewer-leave-active {
        transition: none;
    }
}
</style>
