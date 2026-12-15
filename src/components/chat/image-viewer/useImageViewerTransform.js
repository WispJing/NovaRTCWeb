// @ts-check
// 预览变换状态：管理相对适应屏幕倍率的缩放、旋转与平移，并按真实可见边界限制位移。
// 缩放倍率始终以「适应屏幕 = 1」为基准；切图或还原时由调用方 reset，组件卸载不保留全局状态。

import { computed, ref } from 'vue';

/**
 * @typedef {Object} ViewerPoint
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {Object} ViewerSize
 * @property {number} width
 * @property {number} height
 */

/**
 * @param {number} value
 * @param {number} minimum
 * @param {number} maximum
 */
function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
}

/**
 * @param {{ minScale?: number, maxScale?: number, zoomStep?: number, doubleClickScale?: number }} [options]
 */
export function useImageViewerTransform(options = {}) {
    const minScale = Number.isFinite(options.minScale) && options.minScale > 0 ? options.minScale : 0.25;
    const maxScale = Number.isFinite(options.maxScale) && options.maxScale > minScale ? options.maxScale : 5;
    const zoomStep = Number.isFinite(options.zoomStep) && options.zoomStep > 0 ? options.zoomStep : 0.25;
    const doubleClickScale = Number.isFinite(options.doubleClickScale) && options.doubleClickScale > 1
        ? options.doubleClickScale
        : 2;

    const scale = ref(1);
    const offsetX = ref(0);
    const offsetY = ref(0);
    const rotation = ref(0);
    /** @type {import('vue').Ref<ViewerSize>} */
    const viewport = ref({ width: 0, height: 0 });
    /** @type {import('vue').Ref<ViewerSize>} */
    const naturalSize = ref({ width: 0, height: 0 });

    const fitRect = computed(() => {
        const { width: naturalWidth, height: naturalHeight } = naturalSize.value;
        const { width: viewportWidth, height: viewportHeight } = viewport.value;
        if (naturalWidth <= 0 || naturalHeight <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
            return { width: 0, height: 0 };
        }
        // 小图不强制放大，避免低分辨率图片在 100% 时就失真。
        const fit = Math.min(1, viewportWidth / naturalWidth, viewportHeight / naturalHeight);
        return { width: naturalWidth * fit, height: naturalHeight * fit };
    });

    /**
     * @param {number} scaleValue
     * @param {number} rotationValue
     * @returns {{ maxX: number, maxY: number }}
     */
    function boundsFor(scaleValue, rotationValue) {
        const { width: viewportWidth, height: viewportHeight } = viewport.value;
        const scaledWidth = fitRect.value.width * scaleValue;
        const scaledHeight = fitRect.value.height * scaleValue;
        if (!scaledWidth || !scaledHeight || !viewportWidth || !viewportHeight) {
            return { maxX: 0, maxY: 0 };
        }
        const radians = (rotationValue * Math.PI) / 180;
        const cosine = Math.abs(Math.cos(radians));
        const sine = Math.abs(Math.sin(radians));
        // 用旋转后的外接矩形限制平移，确保四边不会整体拖出可视区。
        const visibleWidth = scaledWidth * cosine + scaledHeight * sine;
        const visibleHeight = scaledWidth * sine + scaledHeight * cosine;
        return {
            maxX: Math.max(0, (visibleWidth - viewportWidth) / 2),
            maxY: Math.max(0, (visibleHeight - viewportHeight) / 2),
        };
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} [scaleValue]
     * @param {number} [rotationValue]
     */
    function applyOffset(x, y, scaleValue = scale.value, rotationValue = rotation.value) {
        const { maxX, maxY } = boundsFor(scaleValue, rotationValue);
        offsetX.value = clamp(Number.isFinite(x) ? x : 0, -maxX, maxX);
        offsetY.value = clamp(Number.isFinite(y) ? y : 0, -maxY, maxY);
    }

    const canPan = computed(() => {
        const { maxX, maxY } = boundsFor(scale.value, rotation.value);
        return maxX > 0.5 || maxY > 0.5;
    });

    const normalizedRotation = computed(() => ((rotation.value % 360) + 360) % 360);

    const canReset = computed(() => (
        Math.abs(scale.value - 1) > 0.001
        || (normalizedRotation.value > 0.01 && normalizedRotation.value < 359.99)
        || Math.abs(offsetX.value) > 0.5
        || Math.abs(offsetY.value) > 0.5
    ));

    /**
     * @param {ViewerSize} size
     */
    function setViewport(size) {
        const width = Math.max(0, Number(size?.width) || 0);
        const height = Math.max(0, Number(size?.height) || 0);
        if (Math.abs(width - viewport.value.width) < 0.5
            && Math.abs(height - viewport.value.height) < 0.5) return;
        viewport.value = { width, height };
        applyOffset(offsetX.value, offsetY.value);
    }

    function reset() {
        scale.value = 1;
        offsetX.value = 0;
        offsetY.value = 0;
        rotation.value = 0;
    }

    /**
     * @param {number} width
     * @param {number} height
     */
    function setNaturalSize(width, height) {
        const valid = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
        naturalSize.value = valid ? { width, height } : { width: 0, height: 0 };
        if (!valid) {
            reset();
            return;
        }
        applyOffset(offsetX.value, offsetY.value);
    }

    /**
     * @param {number} nextScale
     * @param {ViewerPoint} [anchor] 相对画布中心的缩放锚点
     */
    function setScale(nextScale, anchor) {
        if (!Number.isFinite(nextScale)) return false;
        const clampedScale = clamp(nextScale, minScale, maxScale);
        const previousScale = scale.value;
        if (Math.abs(clampedScale - previousScale) < 0.0001) return false;

        const anchorX = Number.isFinite(anchor?.x) ? anchor.x : 0;
        const anchorY = Number.isFinite(anchor?.y) ? anchor.y : 0;
        const ratio = clampedScale / previousScale;
        const nextOffsetX = anchorX - (anchorX - offsetX.value) * ratio;
        const nextOffsetY = anchorY - (anchorY - offsetY.value) * ratio;

        scale.value = clampedScale;
        applyOffset(nextOffsetX, nextOffsetY, clampedScale, rotation.value);
        return true;
    }

    /**
     * @param {number} factor
     * @param {ViewerPoint} [anchor]
     */
    function zoomByFactor(factor, anchor) {
        if (!Number.isFinite(factor) || factor <= 0) return false;
        return setScale(scale.value * factor, anchor);
    }

    /**
     * @param {ViewerPoint} [anchor]
     */
    function zoomIn(anchor) {
        const nextScale = Math.round((scale.value + zoomStep) * 100) / 100;
        return setScale(nextScale, anchor);
    }

    /**
     * @param {ViewerPoint} [anchor]
     */
    function zoomOut(anchor) {
        const nextScale = Math.round((scale.value - zoomStep) * 100) / 100;
        return setScale(nextScale, anchor);
    }

    function toggleZoom() {
        if (scale.value < doubleClickScale - 0.001) {
            return setScale(doubleClickScale, { x: 0, y: 0 });
        }
        setScale(1, { x: 0, y: 0 });
        applyOffset(0, 0);
        return true;
    }

    /**
     * @param {number} degrees 正数向右旋转，负数向左旋转
     */
    function rotateBy(degrees) {
        if (!Number.isFinite(degrees) || degrees === 0) return false;
        const nextRotation = rotation.value + degrees;
        rotation.value = nextRotation;
        applyOffset(offsetX.value, offsetY.value, scale.value, nextRotation);
        return true;
    }

    /**
     * @param {number} deltaX
     * @param {number} deltaY
     */
    function panBy(deltaX, deltaY) {
        if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY) || !canPan.value) return false;
        applyOffset(offsetX.value + deltaX, offsetY.value + deltaY);
        return true;
    }

    return {
        scale,
        offsetX,
        offsetY,
        rotation,
        canPan,
        canReset,
        setViewport,
        setNaturalSize,
        setScale,
        zoomByFactor,
        zoomIn,
        zoomOut,
        toggleZoom,
        rotateBy,
        panBy,
        reset,
    };
}
