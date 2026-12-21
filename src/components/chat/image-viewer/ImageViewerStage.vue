<script setup>
// 预览画布：承载图片加载/失败/重试状态、滚轮缩放、放大后左键拖拽平移和双击切换倍率。
// 画布尺寸通过 ResizeObserver 上报给变换控制器；空白处不拦截点击，以便冒泡到遮罩关闭。

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ImageViewerIcon from './ImageViewerIcon.vue';

const props = defineProps({
    image: { type: Object, required: true },
    direction: { type: Number, default: 1 },
    scale: { type: Number, default: 1 },
    offsetX: { type: Number, default: 0 },
    offsetY: { type: Number, default: 0 },
    rotation: { type: Number, default: 0 },
    pannable: { type: Boolean, default: false },
    snapTransform: { type: Boolean, default: false },
});

const emit = defineEmits([
    'viewport-change',
    'image-load',
    'image-state',
    'retry',
    'wheel-zoom',
    'pan',
    'toggle-zoom',
]);

const canvasRef = ref(null);
const status = ref('loading');
const showLoading = ref(false);
const attempt = ref(0);
const dragging = ref(false);

let resizeObserver = null;
let viewportListener = null;
let loadingTimer = 0;
let drag = null;
let didDrag = false;
let lastViewport = { width: 0, height: 0 };

const imageStyle = computed(() => ({
    transform: `translate3d(${props.offsetX}px, ${props.offsetY}px, 0) rotate(${props.rotation}deg) scale(${props.scale})`,
}));

const assetClass = computed(() => [
    `image-viewer-stage__asset--${props.direction < 0 ? 'prev' : 'next'}`,
    { 'image-viewer-stage__asset--ready': status.value === 'loaded' },
]);

const canvasClass = computed(() => ({
    'image-viewer-stage--pannable': props.pannable && status.value === 'loaded',
    'image-viewer-stage--dragging': dragging.value,
}));

const imageClass = computed(() => ({
    'image-viewer-stage__image--snap': props.snapTransform,
    'image-viewer-stage__image--dragging': dragging.value,
}));

function clearLoadingTimer() {
    if (loadingTimer) {
        clearTimeout(loadingTimer);
        loadingTimer = 0;
    }
    showLoading.value = false;
}

function armLoadingIndicator() {
    clearLoadingTimer();
    // 缓存命中的切图通常在百毫秒内完成，延迟显示加载卡片可避免每张图都闪过一次加载态。
    loadingTimer = window.setTimeout(() => {
        loadingTimer = 0;
        if (status.value === 'loading') showLoading.value = true;
    }, 160);
}

function setStatus(nextStatus) {
    if (status.value === nextStatus) return;
    status.value = nextStatus;
    if (nextStatus === 'loading') {
        armLoadingIndicator();
    } else {
        clearLoadingTimer();
    }
    emit('image-state', { key: props.image.key, state: nextStatus });
}

function resetGesture() {
    detachGestureListeners();
    drag = null;
    didDrag = false;
    dragging.value = false;
}

function attachGestureListeners() {
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', onWindowBlur);
}

function detachGestureListeners() {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('blur', onWindowBlur);
}

function onWindowBlur() {
    didDrag = false;
    resetGesture();
}

watch([() => props.image.key, () => props.image.failed], () => {
    attempt.value = 0;
    resetGesture();
    setStatus(props.image.failed ? 'error' : 'loading');
}, { immediate: true });

function isCurrentLoad(key, loadAttempt) {
    return key === props.image.key && loadAttempt === attempt.value;
}

function handleLoad(event, key, loadAttempt) {
    if (!isCurrentLoad(key, loadAttempt) || event.currentTarget.src !== props.image.imageUrl) return;
    const image = event.currentTarget;
    if (!(image instanceof HTMLImageElement) || !image.naturalWidth || !image.naturalHeight) {
        setStatus('error');
        return;
    }
    emit('image-load', {
        key,
        width: image.naturalWidth,
        height: image.naturalHeight,
    });
    setStatus('loaded');
}

function handleError(event, key, loadAttempt) {
    if (!isCurrentLoad(key, loadAttempt) || event.currentTarget.src !== props.image.imageUrl) return;
    resetGesture();
    setStatus('error');
}

function retry() {
    if (status.value !== 'error') return;
    resetGesture();
    attempt.value += 1;
    setStatus('loading');
    emit('retry');
}

function reportViewport(width, height) {
    const safeWidth = Math.max(0, Number(width) || 0);
    const safeHeight = Math.max(0, Number(height) || 0);
    if (Math.abs(safeWidth - lastViewport.width) < 0.5
        && Math.abs(safeHeight - lastViewport.height) < 0.5) return;
    lastViewport = { width: safeWidth, height: safeHeight };
    emit('viewport-change', lastViewport);
}

function measureViewport() {
    if (canvasRef.value) {
        reportViewport(canvasRef.value.clientWidth, canvasRef.value.clientHeight);
    }
}

onMounted(() => {
    if (status.value === 'loading') armLoadingIndicator();
    measureViewport();
    if (typeof ResizeObserver === 'function' && canvasRef.value) {
        resizeObserver = new ResizeObserver((entries) => {
            const rect = entries[0]?.contentRect;
            if (rect) reportViewport(rect.width, rect.height);
        });
        resizeObserver.observe(canvasRef.value);
        return;
    }
    viewportListener = () => measureViewport();
    window.addEventListener('resize', viewportListener);
});

onBeforeUnmount(() => {
    clearLoadingTimer();
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (viewportListener) {
        window.removeEventListener('resize', viewportListener);
        viewportListener = null;
    }
    resetGesture();
});

function onPointerDown(event) {
    if (event.button !== 0 || event.isPrimary === false) return;
    if (status.value !== 'loaded' || !props.pannable) {
        didDrag = false;
        return;
    }

    didDrag = false;
    dragging.value = true;
    drag = {
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
        totalX: 0,
        totalY: 0,
        moved: false,
        captured: false,
    };
    // 在跨过拖拽阈值后才捕获指针，普通点击与双击仍命中图片本体，不会被重定向到画布。
    attachGestureListeners();
}

function onPointerMove(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.lastX;
    const deltaY = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.totalX += deltaX;
    drag.totalY += deltaY;

    if (!drag.moved) {
        // 超过阈值才进入拖拽，避免按住左键或双击时轻微抖动造成位移与误关闭。
        if (Math.hypot(drag.totalX, drag.totalY) < 4) return;
        drag.moved = true;
        didDrag = true;
        if (!drag.captured) {
            drag.captured = true;
            try {
                canvasRef.value?.setPointerCapture(drag.pointerId);
            } catch {
                // 某些 WebView 在指针已释放时会拒绝捕获，窗口级监听仍可完成本次拖拽。
            }
        }
        emit('pan', { dx: drag.totalX, dy: drag.totalY });
        return;
    }
    if (deltaX || deltaY) emit('pan', { dx: deltaX, dy: deltaY });
}

function releasePointer(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const pointerId = drag.pointerId;
    detachGestureListeners();
    drag = null;
    dragging.value = false;
    try {
        if (canvasRef.value?.hasPointerCapture(pointerId)) {
            canvasRef.value.releasePointerCapture(pointerId);
        }
    } catch {
        // 指针已结束时无需再释放捕获。
    }
}

function onPointerUp(event) {
    releasePointer(event);
}

function onPointerCancel(event) {
    didDrag = false;
    releasePointer(event);
}

function onLostPointerCapture(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    detachGestureListeners();
    drag = null;
    dragging.value = false;
}

function onCanvasClick(event) {
    if (!didDrag) return;
    didDrag = false;
    event.stopPropagation();
}

function onWheel(event) {
    if (status.value !== 'loaded' || !canvasRef.value) return;
    event.preventDefault();
    const rect = canvasRef.value.getBoundingClientRect();
    emit('wheel-zoom', {
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        anchorX: event.clientX - (rect.left + rect.width / 2),
        anchorY: event.clientY - (rect.top + rect.height / 2),
    });
}

function onDoubleClick(event) {
    if (status.value !== 'loaded') return;
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('[data-viewer-image]')) return;
    event.preventDefault();
    emit('toggle-zoom');
}
</script>

<template>
    <div
        ref="canvasRef"
        class="image-viewer-stage"
        :class="canvasClass"
        :aria-busy="status === 'loading'"
        @pointerdown="onPointerDown"
        @lostpointercapture="onLostPointerCapture"
        @wheel="onWheel"
        @dblclick="onDoubleClick"
        @click="onCanvasClick"
        @dragstart.prevent
        @contextmenu.prevent
    >
        <div class="image-viewer-stage__frame">
            <div class="image-viewer-stage__asset" :class="assetClass">
                <img
                    v-if="image.imageUrl"
                    :key="`${image.key}:${attempt}`"
                    class="image-viewer-stage__image"
                    :class="imageClass"
                    :src="image.imageUrl"
                    :alt="image.imageDescription || '聊天图片'"
                    :style="imageStyle"
                    draggable="false"
                    decoding="async"
                    data-viewer-image
                    data-viewer-interactive
                    @load="handleLoad($event, image.key, attempt)"
                    @error="handleError($event, image.key, attempt)"
                    @click.stop
                />
            </div>
        </div>

        <div
            v-if="status === 'loading' && showLoading"
            key="loading"
            class="image-viewer-stage__state"
            role="status"
            aria-live="polite"
            data-viewer-interactive
            @click.stop
        >
            <span class="image-viewer-stage__spinner" aria-hidden="true" />
            <span class="image-viewer-stage__state-title">正在加载图片</span>
        </div>

        <div
            v-else-if="status === 'error'"
            key="error"
            class="image-viewer-stage__state image-viewer-stage__state--error"
            role="alert"
            data-viewer-interactive
            @click.stop
        >
            <span class="image-viewer-stage__error-icon" aria-hidden="true">
                <ImageViewerIcon name="alert" :size="22" />
            </span>
            <span class="image-viewer-stage__state-title">图片加载失败</span>
            <span class="image-viewer-stage__state-desc">请检查网络连接，或稍后重试</span>
            <button type="button" class="image-viewer-stage__retry" @click="retry">重试</button>
        </div>
    </div>
</template>

<style lang="less" scoped>
.image-viewer-stage {
    position: relative;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    color: var(--viewer-text);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;

    &--pannable {
        cursor: grab;
    }

    &--dragging {
        cursor: grabbing;
    }

    &__frame {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
    }

    &__asset {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        opacity: 0;
        pointer-events: none;

        &--ready {
            opacity: 1;
        }

        &--next.image-viewer-stage__asset--ready {
            animation: viewer-image-enter-next 0.24s var(--ease) both;
        }

        &--prev.image-viewer-stage__asset--ready {
            animation: viewer-image-enter-prev 0.24s var(--ease) both;
        }
    }

    &__image {
        display: block;
        width: auto;
        height: auto;
        // 适应倍率由变换控制器统一计算，避免 flex 或 max-width 二次缩小原图。
        flex: none;
        max-width: none;
        max-height: none;
        border-radius: var(--viewer-radius-xs);
        box-shadow: var(--viewer-shadow-image);
        cursor: inherit;
        pointer-events: auto;
        transition: transform 0.2s var(--ease);
        will-change: transform;
        -webkit-user-drag: none;

        &--dragging,
        &--snap {
            transition: none;
        }
    }

    &__asset:not(&__asset--ready) &__image {
        pointer-events: none;
    }

    &__state {
        position: absolute;
        top: 50%;
        left: 50%;
        display: flex;
        min-width: 184px;
        max-width: min(340px, calc(100% - 32px));
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 20px 24px;
        border: 1px solid var(--viewer-hairline);
        border-radius: var(--viewer-radius-lg);
        background: var(--viewer-glass);
        box-shadow: var(--viewer-shadow-dock);
        text-align: center;
        transform: translate(-50%, -50%);
        animation: viewer-state-enter 0.18s var(--ease) both;
        pointer-events: auto;
        -webkit-backdrop-filter: blur(18px);
        backdrop-filter: blur(18px);

        &--error {
            min-width: 232px;
            padding: 24px 26px 22px;
        }
    }

    &__spinner {
        display: block;
        width: 26px;
        height: 26px;
        margin-bottom: 11px;
        border: 2px solid var(--viewer-hairline-strong);
        border-top-color: var(--viewer-accent);
        border-radius: 50%;
        animation: viewer-spin 0.8s linear infinite;
    }

    &__error-icon {
        display: flex;
        width: 42px;
        height: 42px;
        align-items: center;
        justify-content: center;
        margin-bottom: 12px;
        border-radius: var(--viewer-radius-md);
        background: var(--viewer-accent-soft);
        color: var(--viewer-accent);
    }

    &__state-title {
        color: var(--viewer-text);
        font-size: 13px;
        font-weight: 700;
        line-height: 1.5;
        letter-spacing: 0.02em;
    }

    &__state-desc {
        margin-top: 4px;
        color: var(--viewer-text-secondary);
        font-size: 12px;
        line-height: 1.6;
    }

    &__retry {
        height: 34px;
        margin-top: 16px;
        padding: 0 20px;
        border: 0;
        border-radius: var(--viewer-radius-md);
        background: var(--viewer-accent);
        color: var(--viewer-accent-ink);
        font: inherit;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        transition:
            transform var(--d-fast) var(--ease),
            filter var(--d-fast) var(--ease);

        &:hover {
            filter: brightness(1.08);
        }

        &:active {
            transform: scale(0.96);
        }

        &:focus-visible {
            outline: 2px solid var(--viewer-text);
            outline-offset: 3px;
        }
    }
}

@keyframes viewer-image-enter-next {
    from {
        opacity: 0;
        transform: translate3d(22px, 0, 0) scale(0.985);
    }

    to {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
    }
}

@keyframes viewer-image-enter-prev {
    from {
        opacity: 0;
        transform: translate3d(-22px, 0, 0) scale(0.985);
    }

    to {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
    }
}

@keyframes viewer-state-enter {
    from {
        opacity: 0;
    }

    to {
        opacity: 1;
    }
}

@keyframes viewer-spin {
    to {
        transform: rotate(360deg);
    }
}

@media (max-height: 420px) {
    .image-viewer-stage__state--error {
        padding: 12px 16px;
    }

    .image-viewer-stage__error-icon {
        display: none;
    }
}

@media (prefers-reduced-motion: reduce) {
    .image-viewer-stage {
        &__asset--next.image-viewer-stage__asset--ready,
        &__asset--prev.image-viewer-stage__asset--ready,
        &__state {
            animation: none;
        }

        &__image,
        &__retry {
            transition: none;
        }
    }
}
</style>
