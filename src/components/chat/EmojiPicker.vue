<script setup>
// 表情面板（自包含 Unicode 表情，无外部素材依赖）

import { onBeforeUnmount, onMounted, ref } from 'vue';
import { createEmojiGroups } from '@/utils/emoji.js';

const emit = defineEmits(['select']);

const panelRef = ref(null);
const emojiGroups = createEmojiGroups();
const activeGroup = ref(emojiGroups[0].name);

function pick(emoji) {
    emit('select', emoji);
}

function onDocMouseDown(event) {
    if (panelRef.value && !panelRef.value.contains(event.target)) {
        emit('select', null); // 点击外部关闭（父级控制显隐）
    }
}

onMounted(() => {
    document.addEventListener('mousedown', onDocMouseDown, true);
});

onBeforeUnmount(() => {
    document.removeEventListener('mousedown', onDocMouseDown, true);
});
</script>

<template>
    <div ref="panelRef" class="emoji-picker">
        <div class="emoji-picker__tabs">
            <button
                v-for="group in emojiGroups"
                :key="group.name"
                class="emoji-picker__tab"
                :class="{ 'emoji-picker__tab--active': activeGroup === group.name }"
                @click="activeGroup = group.name"
            >
                {{ group.name }}
            </button>
        </div>
        <div class="emoji-picker__grid">
            <template v-for="group in emojiGroups" :key="group.name">
                <template v-if="group.name === activeGroup">
                    <button
                        v-for="emoji in group.list"
                        :key="emoji"
                        class="emoji-picker__item"
                        @click="pick(emoji)"
                    >
                        {{ emoji }}
                    </button>
                </template>
            </template>
        </div>
    </div>
</template>

<style lang="less" scoped>
.emoji-picker {
    width: 322px;
    padding: 10px;
    background: var(--bg-content);
    border: 2px solid var(--border);
    border-radius: var(--r-base);
    box-shadow: 0 8px 24px rgba(61, 52, 40, 0.18);

    &__tabs {
        display: flex;
        gap: 4px;
        margin-bottom: 8px;
    }

    &__tab {
        flex: 1;
        padding: 4px 0;
        border: none;
        border-radius: 8px;
        background: transparent;
        font-size: 12px;
        font-weight: 600;
        color: var(--text-muted);
        cursor: pointer;

        &:hover {
            background: #efe9d2;
        }

        &--active {
            background: var(--primary-bg);
            color: var(--primary-active);
        }
    }

    &__grid {
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        gap: 2px;
        max-height: 200px;
        overflow-y: auto;
    }

    &__item {
        display: flex;
        width: 36px;
        height: 36px;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: 8px;
        background: transparent;
        font-size: 20px;
        cursor: pointer;
        transition: background var(--d-fast) var(--ease), transform var(--d-fast) var(--ease);

        &:hover {
            background: #efe9d2;
            transform: scale(1.15);
        }
    }
}
</style>
