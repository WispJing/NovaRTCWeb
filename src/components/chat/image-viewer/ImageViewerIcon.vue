<script>
// 预览器线性图标集；仅作为界面图形资源，不参与业务判断。
const ICON_PATHS = Object.freeze({
    image: [
        'M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4Z',
        'm4.5 16.5 4.5-4.5 3.4 3.4 2.2-2.2 4.9 4.9',
        'M15.5 8.5h.01',
    ],
    close: ['M6 6l12 12', 'M18 6 6 18'],
    previous: ['m14.5 5.5-6.5 6.5 6.5 6.5'],
    next: ['m9.5 5.5 6.5 6.5-6.5 6.5'],
    zoomIn: [
        'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z',
        'm16.2 16.2 4.3 4.3',
        'M8 11h6',
        'M11 8v6',
    ],
    zoomOut: [
        'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z',
        'm16.2 16.2 4.3 4.3',
        'M8 11h6',
    ],
    rotateLeft: [
        'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8',
        'M3 3v5h5',
    ],
    rotateRight: [
        'M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8',
        'M21 3v5h-5',
    ],
    reset: ['M4 10a8 8 0 1 1 1 7', 'M4 4v6h6', 'M12 8v4l3 2'],
    fit: [
        'M4 9V5a1 1 0 0 1 1-1h4',
        'M20 9V5a1 1 0 0 0-1-1h-4',
        'M4 15v4a1 1 0 0 0 1 1h4',
        'M20 15v4a1 1 0 0 1-1 1h-4',
    ],
    alert: [
        'M12 8v5',
        'M12 16.5h.01',
        'M10.3 4.4 3.1 17a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 4.4a2 2 0 0 0-3.4 0Z',
    ],
});
</script>

<script setup>
import { computed } from 'vue';

const props = defineProps({
    name: { type: String, required: true },
    size: { type: [Number, String], default: 20 },
    strokeWidth: { type: [Number, String], default: 1.8 },
});

const paths = computed(() => ICON_PATHS[props.name] || []);
</script>

<template>
    <svg
        class="image-viewer-icon"
        :width="size"
        :height="size"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        :stroke-width="strokeWidth"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        focusable="false"
    >
        <path v-for="(path, index) in paths" :key="index" :d="path" />
    </svg>
</template>

<style lang="less" scoped>
.image-viewer-icon {
    display: block;
    flex: none;
}
</style>
