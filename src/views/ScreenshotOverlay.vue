<script setup>
// 独立截图窗口：冻结图只读，选区及标注使用原始物理像素；仅用户确认时通过 Tauri raw body 输出 PNG。
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { Button, Input } from 'animal-island-vue';
import { invoke } from '@tauri-apps/api/core';
import 'animal-island-vue/style';
import '@/styles/animal-tokens.less';

const MAX_OUTPUT_BYTES = 20 * 1024 * 1024;
const stage = ref(null);
const screenshotCanvas = ref(null);
const overlayCanvas = ref(null);
const loaded = ref(false);
const busy = ref(false);
const dragging = ref(false);
const error = ref('');
const activeTool = ref('select');
const color = ref('');
const strokeWidth = ref(3);
const selection = ref(null);
const historyCount = ref(0);
const textDraft = ref(null);
const textValue = ref('');
const textEditor = ref(null);
const textEditorStyle = computed(() => {
    const point = textDraft.value?.mark.start;
    if (!point) return {};
    return {
        left: `clamp(12px, ${point.x / imageWidth * 100}%, max(12px, calc(100% - 352px)))`,
        top: `clamp(12px, ${point.y / imageHeight * 100}%, max(12px, calc(100% - 160px)))`,
    };
});
const tools = [
    { id: 'select', label: '选区 / 调整' },
    { id: 'rectangle', label: '矩形' },
    { id: 'ellipse', label: '椭圆' },
    { id: 'arrow', label: '箭头' },
    { id: 'pen', label: '画笔' },
    { id: 'text', label: '文字' },
];
const toolHint = computed(() => {
    if (!selection.value) return '拖动框选截图区域 · Esc 取消';
    if (activeTool.value === 'select') return '拖动选区内部移动，边缘 / 八个控制点调整 · Enter 完成';
    if (activeTool.value === 'text') return '点击选区内添加文字 · 切回“选区 / 调整”修改裁剪范围';
    return '在选区内拖动添加标注 · 切回“选区 / 调整”修改裁剪范围';
});
const selectionSize = computed(() => {
    if (!selection.value) return '';
    const rect = cropBounds(selection.value);
    return `${rect.width} × ${rect.height} px`;
});

let imageWidth = 0;
let imageHeight = 0;
let frozenImage = null;
let imageUrl = '';
let pendingImage = null;
let annotations = [];
let history = [];
let gesture = null;
let disposed = false;
let resizeObserver = null;
let previousBodyOverflow = '';

function describeError(value) {
    return value instanceof Error ? value.message : String(value || '未知错误');
}

function asArrayBuffer(value) {
    if (value instanceof ArrayBuffer) return value;
    if (ArrayBuffer.isView(value)) {
        return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
    }
    // 某些打包版 WebView2/Tauri 组合会把 Rust Response 的 bytes 暴露为 JSON 数组；
    // 开发模式下通常是 Uint8Array，因此同时兼容两种 IPC 表示。
    if (Array.isArray(value) && value.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
        return Uint8Array.from(value).buffer;
    }
    throw new Error('Tauri IPC 未返回二进制截图数据');
}

function canvasContext(canvas) {
    const context = canvas?.getContext('2d');
    if (!context) throw new Error('当前窗口无法使用 Canvas 2D');
    return context;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function pointFromEvent(event) {
    const bounds = stage.value.getBoundingClientRect();
    return {
        x: clamp((event.clientX - bounds.left) * imageWidth / bounds.width, 0, imageWidth),
        y: clamp((event.clientY - bounds.top) * imageHeight / bounds.height, 0, imageHeight),
    };
}

function unitsPerCssPixel() {
    const bounds = stage.value.getBoundingClientRect();
    return { x: imageWidth / Math.max(1, bounds.width), y: imageHeight / Math.max(1, bounds.height) };
}

function rectangleBetween(start, end) {
    return {
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
    };
}

function inside(point, rect) {
    return point.x >= rect.x && point.x <= rect.x + rect.width
        && point.y >= rect.y && point.y <= rect.y + rect.height;
}

function cropBounds(rect) {
    const x = clamp(Math.floor(rect.x), 0, imageWidth - 1);
    const y = clamp(Math.floor(rect.y), 0, imageHeight - 1);
    return {
        x,
        y,
        width: Math.min(imageWidth, Math.ceil(rect.x + rect.width)) - x,
        height: Math.min(imageHeight, Math.ceil(rect.y + rect.height)) - y,
    };
}

function snapshot() {
    return {
        selection: selection.value ? { ...selection.value } : null,
        annotations: annotations.slice(),
    };
}

function saveHistory(state) {
    history.push(state);
    // 防止长时间编辑导致撤销历史无界增长，画笔点不在每次快照中复制。
    if (history.length > 100) history.shift();
    historyCount.value = history.length;
}

function restore(state) {
    selection.value = state.selection ? { ...state.selection } : null;
    annotations = state.annotations.slice();
}

function undo() {
    if (busy.value || gesture || textDraft.value || !history.length) return;
    restore(history.pop());
    historyCount.value = history.length;
    // 撤销到无选区时回到框选模式，否则隐藏工具栏后无法重新框选。
    if (!selection.value) activeTool.value = 'select';
    overlayCanvas.value.style.cursor = activeTool.value === 'text' ? 'text' : 'crosshair';
    renderOverlay();
}

function themeColor(name) {
    return getComputedStyle(stage.value).getPropertyValue(name).trim();
}

function drawAnnotation(context, mark) {
    context.save();
    context.strokeStyle = mark.color;
    context.fillStyle = mark.color;
    context.lineWidth = mark.width;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    const end = mark.end || mark.start;
    const rect = rectangleBetween(mark.start, end);
    if (mark.type === 'rectangle') {
        context.strokeRect(rect.x, rect.y, rect.width, rect.height);
    } else if (mark.type === 'ellipse') {
        context.ellipse(rect.x + rect.width / 2, rect.y + rect.height / 2,
            rect.width / 2, rect.height / 2, 0, 0, Math.PI * 2);
        context.stroke();
    } else if (mark.type === 'arrow') {
        const angle = Math.atan2(end.y - mark.start.y, end.x - mark.start.x);
        const head = Math.max(mark.width * 4, mark.arrowHead);
        context.moveTo(mark.start.x, mark.start.y);
        context.lineTo(end.x, end.y);
        context.stroke();
        context.beginPath();
        context.moveTo(end.x, end.y);
        context.lineTo(end.x - head * Math.cos(angle - Math.PI / 6), end.y - head * Math.sin(angle - Math.PI / 6));
        context.lineTo(end.x - head * Math.cos(angle + Math.PI / 6), end.y - head * Math.sin(angle + Math.PI / 6));
        context.closePath();
        context.fill();
    } else if (mark.type === 'pen') {
        context.moveTo(mark.points[0].x, mark.points[0].y);
        mark.points.slice(1).forEach(point => context.lineTo(point.x, point.y));
        if (mark.points.length === 1) {
            context.arc(mark.start.x, mark.start.y, mark.width / 2, 0, Math.PI * 2);
            context.fill();
        } else {
            context.stroke();
        }
    } else if (mark.type === 'text') {
        context.font = `${mark.fontSize}px sans-serif`;
        context.textBaseline = 'top';
        mark.text.split(/\r?\n/).forEach((line, index) => {
            context.fillText(line, mark.start.x, mark.start.y + index * mark.fontSize * 1.25);
        });
    }
    context.restore();
}

function drawAnnotations(context, rect, draft = null) {
    context.save();
    context.beginPath();
    context.rect(rect.x, rect.y, rect.width, rect.height);
    context.clip();
    annotations.forEach(mark => drawAnnotation(context, mark));
    if (draft) drawAnnotation(context, draft);
    context.restore();
}

function handles(rect) {
    const left = rect.x;
    const right = rect.x + rect.width;
    const top = rect.y;
    const bottom = rect.y + rect.height;
    const middleX = (left + right) / 2;
    const middleY = (top + bottom) / 2;
    return [
        ['nw', left, top], ['n', middleX, top], ['ne', right, top],
        ['e', right, middleY], ['se', right, bottom], ['s', middleX, bottom],
        ['sw', left, bottom], ['w', left, middleY],
    ];
}

function renderOverlay() {
    if (!loaded.value || disposed || !overlayCanvas.value) return;
    const context = canvasContext(overlayCanvas.value);
    context.clearRect(0, 0, imageWidth, imageHeight);
    const rect = selection.value;
    if (rect) drawAnnotations(context, rect, gesture?.mark);
    // 遮罩与边框只存在编辑层；导出永远不读取此 Canvas。
    context.fillStyle = themeColor('--text');
    context.globalAlpha = 0.48;
    if (!rect) {
        context.fillRect(0, 0, imageWidth, imageHeight);
    } else {
        context.fillRect(0, 0, imageWidth, rect.y);
        context.fillRect(0, rect.y + rect.height, imageWidth, imageHeight - rect.y - rect.height);
        context.fillRect(0, rect.y, rect.x, rect.height);
        context.fillRect(rect.x + rect.width, rect.y, imageWidth - rect.x - rect.width, rect.height);
    }
    context.globalAlpha = 1;
    if (!rect) return;
    const unit = unitsPerCssPixel();
    context.strokeStyle = themeColor('--primary');
    context.lineWidth = 1.5 * unit.x;
    context.strokeRect(rect.x, rect.y, rect.width, rect.height);
    if (activeTool.value !== 'select') return;
    context.fillStyle = themeColor('--bg-content');
    handles(rect).forEach(([, x, y]) => {
        context.fillRect(x - 4 * unit.x, y - 4 * unit.y, 8 * unit.x, 8 * unit.y);
        context.strokeRect(x - 4 * unit.x, y - 4 * unit.y, 8 * unit.x, 8 * unit.y);
    });
}

function selectionHit(point) {
    const rect = selection.value;
    if (!rect) return '';
    const unit = unitsPerCssPixel();
    for (const [name, x, y] of handles(rect)) {
        if (Math.abs(point.x - x) <= 9 * unit.x && Math.abs(point.y - y) <= 9 * unit.y) return name;
    }
    const verticalRange = point.y >= rect.y && point.y <= rect.y + rect.height;
    const horizontalRange = point.x >= rect.x && point.x <= rect.x + rect.width;
    if (verticalRange && Math.abs(point.x - rect.x) <= 6 * unit.x) return 'w';
    if (verticalRange && Math.abs(point.x - rect.x - rect.width) <= 6 * unit.x) return 'e';
    if (horizontalRange && Math.abs(point.y - rect.y) <= 6 * unit.y) return 'n';
    if (horizontalRange && Math.abs(point.y - rect.y - rect.height) <= 6 * unit.y) return 's';
    return inside(point, rect) ? 'move' : '';
}

function setTool(tool) {
    if (gesture || textDraft.value || busy.value) return;
    activeTool.value = tool;
    overlayCanvas.value.style.cursor = tool === 'text' ? 'text' : 'crosshair';
    renderOverlay();
}

function onPointerDown(event) {
    if (!loaded.value || busy.value || gesture || textDraft.value || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const point = pointFromEvent(event);
    const before = snapshot();
    if (activeTool.value !== 'select') {
        if (!selection.value || !inside(point, selection.value)) return;
        const unit = unitsPerCssPixel();
        const mark = {
            type: activeTool.value,
            start: point,
            end: point,
            color: color.value,
            width: Number(strokeWidth.value) * unit.x,
            arrowHead: 12 * unit.x,
        };
        if (activeTool.value === 'text') {
            mark.fontSize = (18 + Number(strokeWidth.value) * 2) * unit.y;
            textDraft.value = { mark, before };
            textValue.value = '';
            nextTick(() => textEditor.value?.querySelector('input')?.focus());
            return;
        }
        if (mark.type === 'pen') mark.points = [point];
        gesture = { pointerId: event.pointerId, mode: 'annotation', start: point, before, mark };
    } else {
        const hit = selectionHit(point);
        gesture = { pointerId: event.pointerId, mode: hit || 'new', start: point, before };
        if (!hit) selection.value = { x: point.x, y: point.y, width: 0, height: 0 };
    }
    dragging.value = true;
    overlayCanvas.value.setPointerCapture(event.pointerId);
    renderOverlay();
}

function confirmText(event) {
    if (event?.isComposing || !textDraft.value || busy.value || disposed || !textValue.value.trim()) return;
    const { mark, before } = textDraft.value;
    mark.text = textValue.value.slice(0, 2000);
    saveHistory(before);
    annotations.push(mark);
    cancelText();
    renderOverlay();
}

function cancelText() {
    textDraft.value = null;
    textValue.value = '';
}

function onTextEditorKeyDown(event) {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    confirmText(event);
}

function updateGesture(point) {
    const current = gesture;
    if (current.mode === 'annotation') {
        const rect = selection.value;
        point = {
            x: clamp(point.x, rect.x, rect.x + rect.width),
            y: clamp(point.y, rect.y, rect.y + rect.height),
        };
        current.mark.end = point;
        if (current.mark.type === 'pen') current.mark.points.push(point);
    } else if (current.mode === 'new') {
        selection.value = rectangleBetween(current.start, point);
    } else {
        const original = current.before.selection;
        const dx = point.x - current.start.x;
        const dy = point.y - current.start.y;
        if (current.mode === 'move') {
            selection.value = {
                ...original,
                x: clamp(original.x + dx, 0, imageWidth - original.width),
                y: clamp(original.y + dy, 0, imageHeight - original.height),
            };
        } else {
            let left = original.x;
            let right = original.x + original.width;
            let top = original.y;
            let bottom = original.y + original.height;
            if (current.mode.includes('w')) left = clamp(original.x + dx, 0, right - 1);
            if (current.mode.includes('e')) right = clamp(original.x + original.width + dx, left + 1, imageWidth);
            if (current.mode.includes('n')) top = clamp(original.y + dy, 0, bottom - 1);
            if (current.mode.includes('s')) bottom = clamp(original.y + original.height + dy, top + 1, imageHeight);
            selection.value = { x: left, y: top, width: right - left, height: bottom - top };
        }
    }
    renderOverlay();
}

function onPointerMove(event) {
    if (!loaded.value || busy.value) return;
    if (gesture) {
        if (gesture.pointerId === event.pointerId) updateGesture(pointFromEvent(event));
        return;
    }
    if (activeTool.value !== 'select') return;
    const hit = selectionHit(pointFromEvent(event));
    overlayCanvas.value.style.cursor = hit === 'move' ? 'move' : hit ? `${hit}-resize` : 'crosshair';
}

function releasePointer(pointerId) {
    if (overlayCanvas.value?.hasPointerCapture(pointerId)) overlayCanvas.value.releasePointerCapture(pointerId);
}

function onPointerUp(event) {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    updateGesture(pointFromEvent(event));
    const current = gesture;
    gesture = null;
    dragging.value = false;
    releasePointer(event.pointerId);
    if (selection.value.width < 1 || selection.value.height < 1) {
        restore(current.before);
    } else if (current.mode === 'annotation') {
        const mark = current.mark;
        if (mark.type === 'pen' || Math.hypot(mark.end.x - mark.start.x, mark.end.y - mark.start.y) >= 1) {
            saveHistory(current.before);
            annotations.push(mark);
        }
    } else if (JSON.stringify(current.before.selection) !== JSON.stringify(selection.value)) {
        saveHistory(current.before);
    }
    renderOverlay();
}

function abortGesture() {
    if (!gesture) return;
    const current = gesture;
    gesture = null;
    dragging.value = false;
    restore(current.before);
    releasePointer(current.pointerId);
    renderOverlay();
}

function onPointerCancel(event) {
    if (gesture?.pointerId === event.pointerId) abortGesture();
}

function onResize() {
    // 原始坐标不变；缩放时取消未完成的拖动，避免混用 resize 前后的指针映射。
    abortGesture();
    renderOverlay();
}

function onKeyDown(event) {
    if (event.isComposing) return;
    const target = event.target;
    const isTextInput = target instanceof Element
        && target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]');
    if (event.key === 'Escape') {
        if (textDraft.value) {
            event.preventDefault();
            event.stopPropagation();
            cancelText();
            return;
        }
        if (isTextInput) return;
        event.preventDefault();
        cancelScreenshot();
        return;
    }
    if (isTextInput) return;
    if (event.key === 'Enter') {
        event.preventDefault();
        completeScreenshot();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo();
    }
}

function preventContextMenu(event) {
    event.preventDefault();
}

async function cancelScreenshot(reason = null) {
    if (busy.value || disposed) return;
    busy.value = true;
    abortGesture();
    let accepted = false;
    try {
        const failureReason = typeof reason === 'string' ? reason : null;
        await invoke('cancel_screenshot', { reason: failureReason });
        accepted = true;
    } catch (cause) {
        if (!disposed) error.value = `取消失败：${describeError(cause)}，请重试取消。`;
    } finally {
        // 原生侧接收后等待窗口销毁，防止重复确认或取消。
        if (!disposed) busy.value = accepted;
    }
}

async function completeScreenshot() {
    if (!loaded.value || !selection.value || busy.value || gesture || textDraft.value || disposed) return;
    busy.value = true;
    error.value = '';
    let output = null;
    let accepted = false;
    try {
        const rect = cropBounds(selection.value);
        if (rect.width < 1 || rect.height < 1) throw new Error('请选择有效截图区域');
        output = document.createElement('canvas');
        output.width = rect.width;
        output.height = rect.height;
        const context = canvasContext(output);
        context.drawImage(frozenImage, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
        context.save();
        context.translate(-rect.x, -rect.y);
        drawAnnotations(context, selection.value);
        context.restore();
        const blob = await new Promise((resolve, reject) => {
            output.toBlob(value => value ? resolve(value) : reject(new Error('PNG 编码失败')), 'image/png');
        });
        if (disposed) return;
        if (blob.size > MAX_OUTPUT_BYTES) throw new Error('截图 PNG 超过 20MB，请缩小选区后重试');
        const buffer = await blob.arrayBuffer();
        if (disposed) return;
        if (!buffer.byteLength || buffer.byteLength > MAX_OUTPUT_BYTES) throw new Error('截图大小无效或超过 20MB');
        // ArrayBuffer 必须作为第二参数直接传入，而非 JSON 对象或数字数组。
        await invoke('complete_screenshot', buffer);
        accepted = true;
    } catch (cause) {
        if (!disposed) error.value = `完成失败：${describeError(cause)}`;
    } finally {
        if (output) {
            output.width = 0;
            output.height = 0;
        }
        if (!disposed) busy.value = accepted;
    }
}

async function decodeImage(blob) {
    if (typeof createImageBitmap === 'function') {
        try {
            return await createImageBitmap(blob);
        } catch {
            // 部分 WebView 不支持 PNG ImageBitmap，降级为 Blob URL，不生成 base64。
        }
    }
    if (disposed) throw new Error('截图窗口已关闭');
    imageUrl = URL.createObjectURL(blob);
    return new Promise((resolve, reject) => {
        const image = new Image();
        pendingImage = image;
        image.onload = () => {
            image.onload = null;
            image.onerror = null;
            pendingImage = null;
            resolve(image);
        };
        image.onerror = () => {
            image.onload = null;
            image.onerror = null;
            pendingImage = null;
            reject(new Error('无法解码截图图像'));
        };
        image.src = imageUrl;
    });
}

onMounted(async () => {
    color.value = themeColor('--error');
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('contextmenu', preventContextMenu);
    if (typeof ResizeObserver === 'function') {
        resizeObserver = new ResizeObserver(onResize);
        resizeObserver.observe(stage.value);
    }
    try {
        const info = await invoke('screenshot_info');
        if (disposed) return;
        imageWidth = Number(info.width);
        imageHeight = Number(info.height);
        if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) || imageWidth < 1 || imageHeight < 1) {
            throw new Error('截图物理尺寸无效');
        }
        const response = await invoke('screenshot_image');
        if (disposed) return;
        const buffer = asArrayBuffer(response);
        if (!buffer.byteLength) throw new Error('截图未返回有效的原始二进制数据');
        const image = await decodeImage(new Blob([buffer], { type: 'image/png' }));
        if (disposed) {
            image.close?.();
            return;
        }
        frozenImage = image;
        const width = image.naturalWidth || image.width;
        const height = image.naturalHeight || image.height;
        if (width !== imageWidth || height !== imageHeight) throw new Error('截图图像与物理尺寸不一致');
        for (const canvas of [screenshotCanvas.value, overlayCanvas.value]) {
            canvas.width = imageWidth;
            canvas.height = imageHeight;
        }
        canvasContext(screenshotCanvas.value).drawImage(frozenImage, 0, 0);
        loaded.value = true;
        renderOverlay();
        await nextTick();
        // 隐藏 WebView 可能暂停 rAF；同步绘制成功并提交 Vue 更新后立即通知原生侧显示。
        if (!disposed) await invoke('screenshot_ready');
    } catch (cause) {
        if (!disposed) {
            error.value = `截图加载失败：${describeError(cause)}`;
            // 初始化失败时窗口可能仍隐藏，主动取消并通知主窗口，不依赖用户看到错误面板。
            await cancelScreenshot(describeError(cause));
        }
    } finally {
        if (imageUrl) {
            URL.revokeObjectURL(imageUrl);
            imageUrl = '';
        }
    }
});

onBeforeUnmount(() => {
    disposed = true;
    abortGesture();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('contextmenu', preventContextMenu);
    resizeObserver?.disconnect();
    document.body.style.overflow = previousBodyOverflow;
    cancelText();
    if (pendingImage) {
        pendingImage.onload = null;
        pendingImage.onerror = null;
        pendingImage.src = '';
        pendingImage = null;
    }
    frozenImage?.close?.();
    frozenImage = null;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    annotations = [];
    history = [];
    for (const canvas of [screenshotCanvas.value, overlayCanvas.value]) {
        if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
        }
    }
});
</script>

<template>
    <main ref="stage" class="screenshot-overlay" aria-label="截图选区与标注" @contextmenu.prevent>
        <canvas ref="screenshotCanvas" class="screenshot-overlay__canvas" aria-hidden="true" />
        <canvas
            ref="overlayCanvas"
            class="screenshot-overlay__canvas screenshot-overlay__interaction"
            aria-label="拖动框选；选区工具可移动和调整区域"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerCancel"
            @lostpointercapture="onPointerCancel"
        />
        <div class="screenshot-overlay__cancel">
            <Button size="small" :disabled="busy" @click="cancelScreenshot">取消 Esc</Button>
        </div>
        <div v-if="error" class="screenshot-overlay__error" role="alert">
            <span>{{ error }}</span>
            <Button size="small" :disabled="busy" @click="cancelScreenshot">取消截图</Button>
        </div>
        <div v-else-if="!loaded" class="screenshot-overlay__loading" role="status">正在加载冻结截图…</div>
        <div v-if="loaded" class="screenshot-overlay__hint" :class="{ 'screenshot-overlay__hint--selected': selection }">
            {{ toolHint }}<template v-if="selection"> · {{ selectionSize }}</template>
        </div>
        <div
            v-if="textDraft"
            ref="textEditor"
            class="screenshot-overlay__text-editor"
            :style="textEditorStyle"
            role="group"
            aria-label="添加文字标注"
            @keydown="onTextEditorKeyDown"
        >
            <span>添加文字标注 · Enter 确认文字，不完成截图</span>
            <Input v-model="textValue" size="small" :maxlength="2000" placeholder="输入标注文字" aria-label="标注文字" />
            <div class="screenshot-overlay__text-actions">
                <Button size="small" @click="cancelText">取消文字</Button>
                <Button type="primary" size="small" :disabled="!textValue.trim()" @click="confirmText">添加文字</Button>
            </div>
        </div>
        <div v-if="loaded && selection && !dragging && !textDraft" class="screenshot-overlay__toolbar" role="toolbar" aria-label="截图标注工具">
            <Button
                v-for="tool in tools"
                :key="tool.id"
                size="small"
                :type="activeTool === tool.id ? 'primary' : 'default'"
                :aria-pressed="activeTool === tool.id"
                :disabled="busy"
                @click="setTool(tool.id)"
            >{{ tool.label }}</Button>
            <label class="screenshot-overlay__control">
                颜色
                <input v-model="color" type="color" aria-label="标注颜色" :disabled="busy" />
            </label>
            <label class="screenshot-overlay__control">
                粗细
                <select v-model="strokeWidth" aria-label="标注粗细" :disabled="busy">
                    <option :value="2">细</option>
                    <option :value="3">中</option>
                    <option :value="6">粗</option>
                    <option :value="10">特粗</option>
                </select>
            </label>
            <Button size="small" :disabled="busy || historyCount === 0" @click="undo">撤销</Button>
            <Button type="primary" size="small" :loading="busy" :disabled="busy" @click="completeScreenshot">完成 Enter</Button>
        </div>
    </main>
</template>

<style lang="less" scoped>
.screenshot-overlay {
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    overflow: hidden;
    isolation: isolate;
    color: var(--text);
    background: var(--bg);
    font: 14px / 1.5 sans-serif;
    user-select: none;
    touch-action: none;

    &, * {
        box-sizing: border-box;
    }

    &__canvas {
        position: absolute;
        inset: 0;
        display: block;
        width: 100%;
        height: 100%;
    }

    &__interaction {
        cursor: crosshair;
        touch-action: none;
    }

    &__cancel {
        position: absolute;
        top: 10px;
        right: 10px;
    }

    &__toolbar {
        position: absolute;
        right: 12px;
        bottom: 12px;
        left: 12px;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        align-items: center;
        gap: 8px;
        width: max-content;
        max-width: calc(100% - 24px);
        max-height: 40%;
        margin: 0 auto;
        padding: 10px;
        overflow: auto;
        border: 1px solid var(--border);
        border-radius: var(--r-base);
        background: var(--bg-content);
        box-shadow: 0 2px 0 var(--shadow-btn);
        touch-action: auto;
    }

    &__text-editor {
        position: absolute;
        display: flex;
        flex-direction: column;
        gap: 10px;
        width: 340px;
        max-width: calc(100% - 24px);
        max-height: calc(100% - 24px);
        overflow: auto;
        padding: 12px;
        border: 1px solid var(--border);
        border-radius: var(--r-base);
        background: var(--bg-content);
        box-shadow: 0 2px 0 var(--shadow-btn);
        user-select: text;
        touch-action: auto;
    }

    &__text-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
    }

    &__control {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        white-space: nowrap;

        input, select {
            height: 30px;
            border: 1px solid var(--border);
            border-radius: var(--r-sm);
            color: var(--text);
            background: var(--bg);
            font: inherit;
        }

        input {
            width: 36px;
            padding: 3px;
        }

        input:focus-visible, select:focus-visible {
            outline: 2px solid var(--primary);
            outline-offset: 2px;
        }
    }

    &__hint {
        position: absolute;
        bottom: 12px;
        left: 50%;
        max-width: calc(100% - 24px);
        padding: 6px 12px;
        border: 1px solid var(--border);
        border-radius: var(--r-sm);
        background: var(--bg-content);
        text-align: center;
        pointer-events: none;
        transform: translateX(-50%);

        &--selected {
            top: 10px;
            right: 110px;
            bottom: auto;
            left: 12px;
            width: max-content;
            max-width: calc(100% - 130px);
            transform: none;
        }
    }

    &__error, &__loading {
        position: absolute;
        top: 50%;
        left: 50%;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 12px;
        max-width: calc(100% - 32px);
        padding: 16px 20px;
        border: 1px solid var(--border);
        border-radius: var(--r-base);
        background: var(--bg-content);
        overflow-wrap: anywhere;
        transform: translate(-50%, -50%);
    }

    &__error {
        color: var(--error);
    }
}
</style>
