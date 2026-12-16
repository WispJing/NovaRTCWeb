// @ts-check
// 原图像素与 CSS 像素一一对应时为 100%。只有适应模式跟随窗口和旋转角度改变倍率。
import { computed, ref } from 'vue';

/** @typedef {{ width: number, height: number }} ViewerSize */
/** @typedef {{ x: number, y: number }} ViewerPoint */

/** @param {number} value @param {number} minimum @param {number} maximum */
function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
}

export function useImageViewerTransform() {
    const viewport = ref({ width: 0, height: 0 });
    const naturalSize = ref({ width: 0, height: 0 });
    const rotation = ref(0);
    const offsetX = ref(0);
    const offsetY = ref(0);
    /** @type {import('vue').Ref<number | null>} */
    const manualScale = ref(null);
    const fitting = computed(() => manualScale.value === null);
    // 工具栏仅支持 90° 步进，横竖翻转后适配和拖拽必须共用同一个外接矩形。
    const extent = computed(() => {
        const { width, height } = naturalSize.value;
        return rotation.value % 180 ? { width: height, height: width } : { width, height };
    });
    const fitScale = computed(() => {
        const { width, height } = extent.value;
        if (!width || !height || !viewport.value.width || !viewport.value.height) return 1;
        return Math.min(1, viewport.value.width / width, viewport.value.height / height);
    });
    const scale = computed(() => manualScale.value ?? fitScale.value);
    const minScale = computed(() => Math.min(0.05, fitScale.value / 2));
    const maxScale = 5;
    const maxX = computed(() => Math.max(0, (extent.value.width * scale.value - viewport.value.width) / 2));
    const maxY = computed(() => Math.max(0, (extent.value.height * scale.value - viewport.value.height) / 2));
    const canPan = computed(() => maxX.value > 0.5 || maxY.value > 0.5);
    const canReset = computed(() => !fitting.value || rotation.value % 360 !== 0);

    /** @param {number} x @param {number} y */
    function applyOffset(x, y) {
        offsetX.value = clamp(x, -maxX.value, maxX.value);
        offsetY.value = clamp(y, -maxY.value, maxY.value);
    }

    /** @param {ViewerSize} size */
    function setViewport(size) {
        viewport.value = size;
        applyOffset(offsetX.value, offsetY.value);
    }

    function fit() {
        manualScale.value = null;
        applyOffset(0, 0);
    }

    function reset() {
        rotation.value = 0;
        fit();
    }

    /** @param {number} width @param {number} height */
    function setNaturalSize(width, height) {
        naturalSize.value = { width, height };
        reset();
    }

    /** @param {number} factor @param {ViewerPoint} [anchor] 相对画布中心的鼠标位置 */
    function zoomByFactor(factor, anchor = { x: 0, y: 0 }) {
        const previous = scale.value;
        const next = clamp(previous * factor, Math.min(previous, minScale.value), maxScale);
        if (next === previous) return;
        const ratio = next / previous;
        manualScale.value = next;
        applyOffset(
            anchor.x - (anchor.x - offsetX.value) * ratio,
            anchor.y - (anchor.y - offsetY.value) * ratio,
        );
    }

    function original() {
        manualScale.value = 1;
        applyOffset(0, 0);
    }

    function toggleZoom() {
        if (fitting.value) original();
        else fit();
    }

    /** @param {number} degrees */
    function rotateBy(degrees) {
        rotation.value += degrees;
        const sign = Math.sign(degrees);
        applyOffset(-sign * offsetY.value, sign * offsetX.value);
    }

    /** @param {number} deltaX @param {number} deltaY */
    function panBy(deltaX, deltaY) {
        if (canPan.value) applyOffset(offsetX.value + deltaX, offsetY.value + deltaY);
    }

    return {
        scale, minScale, maxScale, fitting, offsetX, offsetY, rotation, canPan, canReset,
        setViewport, setNaturalSize, zoomByFactor, toggleZoom, original, fit, rotateBy, panBy, reset,
        zoomIn: () => zoomByFactor(1.25),
        zoomOut: () => zoomByFactor(1 / 1.25),
    };
}
