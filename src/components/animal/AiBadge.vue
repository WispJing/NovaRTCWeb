<script setup>
// 未读数角标（animal-island-vue 无 Badge，按动森风格自研）

defineProps({
    count: { type: Number, default: 0 },
    max: { type: Number, default: 99 },
});
</script>

<template>
    <span v-if="count > 0" class="ai-badge">
        {{ count > max ? `${max}+` : count }}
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
}
</style>
