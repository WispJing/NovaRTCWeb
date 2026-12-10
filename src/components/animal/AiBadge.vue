<script setup>
// 未读数角标（animal-island-vue 无 Badge，按动森风格自研）

defineProps({
    count: { type: Number, default: 0 },
    dot: { type: Boolean, default: false },
    max: { type: Number, default: 99 },
});
</script>

<template>
    <span v-if="dot || count > 0" class="ai-badge" :class="{ 'ai-badge--dot': dot }" :role="dot ? 'img' : undefined" :aria-label="dot ? '有未读消息' : undefined">
        {{ dot ? '' : count > max ? `${max}+` : count }}
    </span>
</template>

<style lang="less" scoped>
.ai-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--error);
    color: #fff;
    font-size: 11px;
    font-weight: 800;
    line-height: 1;
    border: 1.5px solid #fff;
    box-shadow: 0 1px 3px rgba(61, 52, 40, 0.15);
    white-space: nowrap;

    &--dot {
        min-width: 8px;
        width: 8px;
        height: 8px;
        padding: 0;
        border: 0;
    }
}
</style>
