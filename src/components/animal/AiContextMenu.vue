<script setup>
// 右键菜单（animal-island-vue 无 Dropdown/ContextMenu，按动森风格自研）
// 用法：父级在目标元素上 @contextmenu.prevent="menu.openAt($event)"

import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';

const props = defineProps({
    items: {
        type: Array,
        default: () => [],
        // 形如 [{ key, label, danger }]
    },
});

const emit = defineEmits(['select']);

const state = reactive({
    visible: false,
    x: 0,
    y: 0,
});

const menuRef = ref(null);

function openAt(event) {
    state.x = event.clientX;
    state.y = event.clientY;
    state.visible = true;
}

function close() {
    state.visible = false;
}

function handleSelect(item) {
    if (item.disabled) return;
    emit('select', item.key);
    close();
}

function onDocMouseDown(event) {
    if (state.visible && menuRef.value && !menuRef.value.contains(event.target)) {
        close();
    }
}

onMounted(() => {
    document.addEventListener('mousedown', onDocMouseDown, true);
    window.addEventListener('blur', close);
});

onBeforeUnmount(() => {
    document.removeEventListener('mousedown', onDocMouseDown, true);
    window.removeEventListener('blur', close);
});

defineExpose({ openAt, close });
</script>

<template>
    <Teleport to="body">
        <Transition name="ai-menu">
            <ul
                v-if="state.visible"
                ref="menuRef"
                class="ai-context-menu"
                :style="{ left: `${state.x}px`, top: `${state.y}px` }"
            >
                <li
                    v-for="item in items"
                    :key="item.key"
                    class="ai-context-menu__item"
                    :class="{
                        'ai-context-menu__item--danger': item.danger,
                        'ai-context-menu__item--disabled': item.disabled,
                    }"
                    @click="handleSelect(item)"
                >
                    {{ item.label }}
                </li>
            </ul>
        </Transition>
    </Teleport>
</template>

<style lang="less" scoped>
.ai-context-menu {
    position: fixed;
    z-index: 3000;
    min-width: 132px;
    padding: 6px;
    list-style: none;
    background: var(--bg-content);
    border: 2px solid var(--border);
    border-radius: var(--r-sm);
    box-shadow: 0 6px 18px rgba(61, 52, 40, 0.18);

    &__item {
        padding: 7px 14px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 600;
        color: var(--text-body);
        cursor: pointer;
        white-space: nowrap;
        transition: background var(--d-fast) var(--ease);

        &:hover {
            background: var(--primary-bg);
            color: var(--primary-active);
        }

        &--danger {
            color: var(--error);

            &:hover {
                background: #fdecec;
                color: var(--error-active);
            }
        }

        &--disabled {
            color: var(--text-disabled);
            cursor: not-allowed;

            &:hover {
                background: transparent;
                color: var(--text-disabled);
            }
        }
    }
}

.ai-menu-enter-active,
.ai-menu-leave-active {
    transition:
        opacity var(--d-fast) var(--ease),
        transform var(--d-fast) var(--ease);
}

.ai-menu-enter-from,
.ai-menu-leave-to {
    opacity: 0;
    transform: scale(0.92);
}
</style>
