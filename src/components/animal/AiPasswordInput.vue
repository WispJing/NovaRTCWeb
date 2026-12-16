<script setup>
// 密码输入框（animal-island-vue Input 不自带明文切换，按动森风格补充）
// 右侧眼睛按钮始终保留，可反复切换明文/密文；其余属性和事件透传给库里的 Input

import { ref } from 'vue';
import { Input } from 'animal-island-vue';

defineOptions({ inheritAttrs: false });

defineProps({
    modelValue: { type: String, default: '' },
});

const emit = defineEmits(['update:modelValue']);

const visible = ref(false);
</script>

<template>
    <Input
        v-bind="$attrs"
        :model-value="modelValue"
        :type="visible ? 'text' : 'password'"
        @update:model-value="emit('update:modelValue', $event)"
    >
        <template #suffix>
            <button
                type="button"
                class="ai-password-input__toggle"
                :aria-label="visible ? '隐藏密码' : '显示密码'"
                :aria-pressed="visible"
                @click="visible = !visible"
            >
                <svg
                    v-if="visible"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                >
                    <path d="M3 3l18 18" />
                    <path d="M10.6 5.7A9.7 9.7 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17.9 17.9 0 0 1-3.1 3.9" />
                    <path d="M6.2 6.7A17.9 17.9 0 0 0 2.5 12S6 18.5 12 18.5c1.4 0 2.7-.25 3.9-.68" />
                    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                </svg>
                <svg
                    v-else
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                >
                    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
                    <circle cx="12" cy="12" r="3" />
                </svg>
            </button>
        </template>
    </Input>
</template>

<style lang="less" scoped>
.ai-password-input__toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    transition: color var(--d-fast) var(--ease), background-color var(--d-fast) var(--ease);

    svg {
        width: 17px;
        height: 17px;
    }

    &:hover {
        color: var(--text);
        background-color: rgba(61, 52, 40, 0.08);
    }

    &:focus-visible {
        outline: 2px solid var(--focus-ring);
        outline-offset: 1px;
    }
}
</style>
