<script setup>
// 空状态占位（animal-island-vue 无 Empty，按动森风格自研）

defineProps({
    icon: { type: String, default: '🏝️' },
    title: { type: String, default: '暂无内容' },
    description: { type: String, default: '' },
});
</script>

<template>
    <div class="ai-empty">
        <div class="ai-empty__icon">{{ icon }}</div>
        <div class="ai-empty__title">{{ title }}</div>
        <div v-if="description" class="ai-empty__desc">{{ description }}</div>
        <div class="ai-empty__extra">
            <slot />
        </div>
    </div>
</template>

<style lang="less" scoped>
.ai-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 40px 20px;
    text-align: center;

    &__icon {
        font-size: 48px;
        line-height: 1;
        margin-bottom: 14px;
        filter: drop-shadow(0 2px 3px rgba(61, 52, 40, 0.12));
    }

    &__title {
        font-size: 16px;
        font-weight: 700;
        color: var(--text);
        margin-bottom: 6px;
    }

    &__desc {
        font-size: 13px;
        color: var(--text-secondary);
        max-width: 320px;
        line-height: 1.6;
    }

    &__extra {
        margin-top: 14px;
    }

    &__extra:empty {
        display: none;
    }
}
</style>
