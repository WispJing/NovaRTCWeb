<script setup>
// 头像组件（animal-island-vue 无 Avatar，按动森风格自研）
// 图片加载失败时降级为色块 + 首字；可选在线状态点

import { computed, ref, watch } from 'vue';
import { normalizeAssetUrl } from '@/utils/assetUrl.js';

const props = defineProps({
    name: { type: String, default: '' },
    src: { type: String, default: '' },
    size: { type: Number, default: 40 },
    // null 不显示状态点；true 在线（绿色）；false 离线（灰色）
    online: { type: Boolean, default: null },
});

// 按名称取色板颜色，保证同一用户颜色稳定
const PALETTE = [
    '#f8a6b2',
    '#b77dee',
    '#889df0',
    '#f7cd67',
    '#e59266',
    '#82d5bb',
    '#8ac68a',
    '#fc736d',
    '#d1da49',
    '#9a835a',
];

// 登录缓存、联系人和群成员的头像不经过消息编解码，统一在显示时解析。
const imageSrc = computed(() => normalizeAssetUrl(props.src));
const fallback = ref(false);
watch(imageSrc, () => {
    fallback.value = false;
});

const initial = computed(() => (props.name || '?').trim().charAt(0).toUpperCase());

const bgColor = computed(() => {
    let hash = 0;
    for (const ch of props.name || '') {
        hash = (hash * 31 + ch.charCodeAt(0)) % 997;
    }
    return PALETTE[hash % PALETTE.length];
});

const showImage = computed(() => !!imageSrc.value && !fallback.value);

function onError() {
    fallback.value = true;
}
</script>

<template>
    <span class="ai-avatar" :style="{ width: `${size}px`, height: `${size}px` }">
        <img
            v-if="showImage"
            :src="imageSrc"
            :alt="name"
            class="ai-avatar__img"
            @error="onError"
        />
        <span
            v-else
            class="ai-avatar__fallback"
            :style="{ background: bgColor, fontSize: `${Math.max(12, size * 0.42)}px` }"
        >
            {{ initial }}
        </span>
        <span
            v-if="online !== null"
            class="ai-avatar__dot"
            :class="online ? 'ai-avatar__dot--online' : 'ai-avatar__dot--offline'"
        />
    </span>
</template>

<style lang="less" scoped>
.ai-avatar {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    overflow: visible;

    &__img {
        width: 100%;
        height: 100%;
        border-radius: 50%;
        object-fit: cover;
        border: 2px solid #fff;
        box-shadow: 0 1px 3px rgba(61, 52, 40, 0.12);
        background: var(--bg-content);
    }

    &__fallback {
        display: flex;
        width: 100%;
        height: 100%;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        color: #fff;
        font-weight: 800;
        border: 2px solid #fff;
        box-shadow: 0 1px 3px rgba(61, 52, 40, 0.12);
        user-select: none;
    }

    &__dot {
        position: absolute;
        right: 0;
        bottom: 0;
        width: 26%;
        height: 26%;
        min-width: 9px;
        min-height: 9px;
        border-radius: 50%;
        border: 2px solid #fff;

        &--online {
            background: var(--presence-online);
        }

        &--offline {
            background: var(--presence-offline);
        }
    }
}
</style>
