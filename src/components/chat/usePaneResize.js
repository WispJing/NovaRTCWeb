// 聊天面板拖动时只更新显示尺寸，松手或键盘调整时才保存偏好。
import { computed, ref, toValue } from 'vue';

export function usePaneResize({ value, min, max, fallback, axis, save }) {
    const vertical = axis === 'y';
    const preview = ref(null);
    let drag = null;

    function clamp(size) {
        return Math.max(min, Math.min(toValue(max), Math.round(size)));
    }

    const size = computed(() => {
        const saved = toValue(value);
        return clamp(preview.value ?? (Number.isFinite(saved) ? saved : fallback));
    });
    const position = (event) => vertical ? -event.clientY : event.clientX;

    function startResize(event) {
        if (event.button !== 0 || drag) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, position: position(event), size: size.value };
    }

    function moveResize(event) {
        if (drag?.id !== event.pointerId) return;
        preview.value = clamp(drag.size + position(event) - drag.position);
    }

    function stopResize(event) {
        if (drag?.id !== event.pointerId) return;
        if (event.type === 'pointerup') moveResize(event);
        const next = size.value;
        const changed = next !== drag.size;
        drag = null;
        preview.value = null;
        if (changed) save(next);
    }

    function resizeWithKeyboard(event) {
        if (drag) return;
        const increase = vertical ? 'ArrowUp' : 'ArrowRight';
        const decrease = vertical ? 'ArrowDown' : 'ArrowLeft';
        let next;
        if (event.key === increase) next = clamp(size.value + 10);
        else if (event.key === decrease) next = clamp(size.value - 10);
        else if (event.key === 'Home') next = min;
        else if (event.key === 'End') next = toValue(max);
        else return;
        event.preventDefault();
        if (next !== size.value) save(next);
    }

    return { size, startResize, moveResize, stopResize, resizeWithKeyboard };
}
