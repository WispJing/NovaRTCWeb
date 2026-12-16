<script>
// 多个弹窗同时打开时共享滚动锁定计数，避免提前恢复页面滚动。
let scrollLockCount = 0;
let savedBodyOverflow = '';
let openDialogCount = 0;

function lockBodyScroll() {
    if (scrollLockCount === 0) {
        savedBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
    }
    scrollLockCount += 1;
}

function unlockBodyScroll() {
    if (scrollLockCount <= 0) return;
    scrollLockCount -= 1;
    if (scrollLockCount === 0) document.body.style.overflow = savedBodyOverflow;
}

function lockFocusScope() {
    openDialogCount += 1;
}

function unlockFocusScope() {
    openDialogCount = Math.max(0, openDialogCount - 1);
}
</script>

<script setup>
// 公共确认/提示弹窗：只负责通用外观与交互，不包含具体业务逻辑。
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';

const props = defineProps({
    open: { type: Boolean, default: false },
    title: { type: String, default: '' },
    message: { type: String, default: '' },
    width: { type: [Number, String], default: 400 },
    confirmText: { type: String, default: '确定' },
    cancelText: { type: String, default: '取消' },
    danger: { type: Boolean, default: false },
    loading: { type: Boolean, default: false },
    confirmDisabled: { type: Boolean, default: false },
    showCancel: { type: Boolean, default: true },
    showConfirm: { type: Boolean, default: true },
    showFooter: { type: Boolean, default: true },
    showClose: { type: Boolean, default: true },
    maskClosable: { type: Boolean, default: true },
    closeOnEsc: { type: Boolean, default: true },
    contentAlign: { type: String, default: 'left' },
    zIndex: { type: Number, default: 1100 },
});

const emit = defineEmits(['update:open', 'confirm', 'cancel', 'close']);
const dialogRef = ref(null);
const titleId = useId();
const descriptionId = useId();
let previousFocus = null;
let active = false;

const canDismiss = computed(() => !props.loading && (props.showCancel || props.showClose));
const maskStyle = computed(() => ({ zIndex: props.zIndex }));
const dialogStyle = computed(() => ({
    width: typeof props.width === 'number' ? `${props.width}px` : props.width,
}));

const focusableSelector = [
    'button:not([disabled])',
    'a[href]',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableElements() {
    const dialog = dialogRef.value;
    if (!dialog) return [];
    return Array.from(dialog.querySelectorAll(focusableSelector))
        .filter((element) => element.getClientRects().length > 0);
}

function onKeydown(event) {
    if (!props.open) return;
    if (event.key === 'Escape') {
        if (event.isComposing || event.keyCode === 229) return;
        if (!props.closeOnEsc || !canDismiss.value) return;
        event.preventDefault();
        event.stopPropagation();
        requestClose('escape');
        return;
    }
    if (event.key !== 'Tab') return;
    const dialog = dialogRef.value;
    if (!dialog) return;
    const focusable = focusableElements();
    if (!focusable.length) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const current = document.activeElement;
    if (current === dialog || !dialog.contains(current)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus({ preventScroll: true });
    } else if (event.shiftKey && current === first) {
        event.preventDefault();
        last.focus({ preventScroll: true });
    } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
    }
}

function release() {
    if (!active) return;
    active = false;
    document.removeEventListener('keydown', onKeydown);
    unlockBodyScroll();
    unlockFocusScope();
    const target = previousFocus;
    previousFocus = null;
    if (target?.isConnected) {
        nextTick(() => {
            if (openDialogCount === 0) target.focus?.({ preventScroll: true });
        });
    }
}

watch(() => props.open, async (open) => {
    if (open) {
        if (!active) {
            active = true;
            previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            lockBodyScroll();
            lockFocusScope();
            document.addEventListener('keydown', onKeydown);
        }
        await nextTick();
        if (props.open) dialogRef.value?.focus({ preventScroll: true });
    } else {
        release();
    }
}, { immediate: true });

onBeforeUnmount(release);

function requestClose(reason) {
    if (!canDismiss.value) return;
    if (reason === 'cancel' && !props.showCancel) return;
    if (reason === 'close' && !props.showClose) return;
    if (reason === 'mask' && !props.maskClosable) return;
    if (reason === 'escape' && !props.closeOnEsc) return;
    if (reason === 'cancel') emit('cancel');
    emit('update:open', false);
    emit('close');
}

function onMaskDown(event) {
    if (event.target === event.currentTarget) requestClose('mask');
}

function onConfirm() {
    if (props.loading || props.confirmDisabled) return;
    emit('confirm');
}
</script>

<template>
    <Teleport to="body">
        <Transition name="app-dialog">
            <div
                v-if="open"
                class="app-dialog__mask"
                :style="maskStyle"
                @mousedown.self="onMaskDown"
            >
                <div
                    ref="dialogRef"
                    class="app-dialog"
                    :style="dialogStyle"
                    role="dialog"
                    aria-modal="true"
                    :aria-labelledby="title ? titleId : undefined"
                    :aria-describedby="message ? descriptionId : undefined"
                    :aria-busy="loading || undefined"
                    tabindex="-1"
                >
                    <header v-if="title || showClose" class="app-dialog__header">
                        <h2 v-if="title" :id="titleId" class="app-dialog__title">{{ title }}</h2>
                        <span v-else />
                        <button
                            v-if="showClose"
                            type="button"
                            class="app-dialog__close"
                            aria-label="关闭弹窗"
                            :disabled="loading"
                            @click="requestClose('close')"
                        >
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                                <path d="M4 4l8 8M12 4l-8 8" />
                            </svg>
                        </button>
                    </header>
                    <div
                        class="app-dialog__body"
                        :class="{ 'app-dialog__body--center': contentAlign === 'center' }"
                    >
                        <slot>
                            <p v-if="message" :id="descriptionId" class="app-dialog__message">{{ message }}</p>
                        </slot>
                    </div>
                    <footer v-if="showFooter" class="app-dialog__footer">
                        <slot name="footer">
                            <button
                                v-if="showCancel"
                                type="button"
                                class="app-dialog__btn app-dialog__btn--secondary"
                                :disabled="loading"
                                @click="requestClose('cancel')"
                            >{{ cancelText }}</button>
                            <button
                                v-if="showConfirm"
                                type="button"
                                class="app-dialog__btn"
                                :class="danger ? 'app-dialog__btn--danger' : 'app-dialog__btn--primary'"
                                :disabled="loading || confirmDisabled"
                                @click="onConfirm"
                            >
                                <span v-if="loading" class="app-dialog__spinner" aria-hidden="true" />
                                <span>{{ confirmText }}</span>
                            </button>
                        </slot>
                    </footer>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<style lang="less" scoped>
.app-dialog__mask {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    overflow-y: auto;
    background: var(--dialog-backdrop);
    -webkit-backdrop-filter: blur(2px);
    backdrop-filter: blur(2px);
}

.app-dialog {
    position: relative;
    display: flex;
    flex-direction: column;
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 48px);
    overflow: hidden;
    border: 1px solid var(--dialog-border);
    border-radius: var(--dialog-radius);
    background: var(--dialog-bg);
    box-shadow: var(--dialog-shadow);
    color: var(--text);
    font-family: inherit;
    outline: none;

    &__header {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 20px 22px 10px;
    }

    &__title {
        min-width: 0;
        margin: 0;
        color: var(--text);
        font-size: 16px;
        font-weight: 600;
        line-height: 1.4;
        overflow-wrap: anywhere;
    }

    &__close {
        display: inline-flex;
        flex: 0 0 auto;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        margin: -4px -6px 0 0;
        padding: 0;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: var(--text-secondary);
        cursor: pointer;
        transition: background var(--d-fast) var(--ease), color var(--d-fast) var(--ease);

        svg {
            width: 16px;
            height: 16px;
            fill: none;
            stroke: currentColor;
            stroke-linecap: round;
            stroke-width: 1.7;
        }

        &:hover:not(:disabled) {
            background: var(--bg-hover);
            color: var(--text);
        }

        &:active:not(:disabled) {
            background: var(--bg-disabled);
        }

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
            outline-offset: 2px;
        }

        &:disabled {
            cursor: not-allowed;
            opacity: 0.5;
        }
    }

    &__body {
        min-height: 0;
        padding: 0 22px 20px;
        overflow-y: auto;
        color: var(--text-secondary);
        font-size: 14px;
        line-height: 1.6;
        overflow-wrap: anywhere;

        &--center {
            text-align: center;
        }
    }

    &__message {
        max-width: 100%;
        margin: 0;
        font-size: 14px;
        line-height: 1.6;
        color: var(--text-secondary);
    }

    &__footer {
        display: flex;
        flex-shrink: 0;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 10px;
        padding: 14px 22px 18px;
        border-top: 1px solid var(--dialog-divider);
    }

    &__btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-width: 72px;
        height: 34px;
        padding: 0 16px;
        border: 1px solid transparent;
        border-radius: 8px;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        line-height: 1;
        white-space: nowrap;
        cursor: pointer;
        transition: background var(--d-fast) var(--ease), border-color var(--d-fast) var(--ease),
            color var(--d-fast) var(--ease), box-shadow var(--d-fast) var(--ease);

        &:focus-visible {
            outline: 2px solid var(--focus-ring);
            outline-offset: 2px;
        }

        &:disabled {
            cursor: not-allowed;
            opacity: 0.55;
        }

        &--secondary {
            border-color: var(--dialog-border);
            background: var(--bg-content);
            color: var(--text-body);

            &:hover:not(:disabled) {
                border-color: var(--border-hover);
                background: var(--bg-hover);
            }

            &:active:not(:disabled) {
                background: var(--bg-disabled);
            }
        }

        &--primary {
            background: var(--dialog-primary);
            color: #fff;

            &:hover:not(:disabled) {
                background: var(--dialog-primary-hover);
            }

            &:active:not(:disabled) {
                background: var(--dialog-primary-active);
            }
        }

        &--danger {
            background: var(--dialog-danger);
            color: #fff;

            &:hover:not(:disabled) {
                background: var(--dialog-danger-hover);
            }

            &:active:not(:disabled) {
                background: var(--dialog-danger-active);
            }
        }
    }

    &__spinner {
        width: 12px;
        height: 12px;
        border: 2px solid rgba(255, 255, 255, 0.4);
        border-top-color: currentColor;
        border-radius: 50%;
        animation: app-dialog-spin 0.7s linear infinite;
    }
}

.app-dialog-enter-active,
.app-dialog-leave-active {
    transition: opacity 0.16s ease;
}

.app-dialog-leave-active {
    pointer-events: none;
}

.app-dialog-enter-active .app-dialog,
.app-dialog-leave-active .app-dialog {
    transition: opacity 0.16s ease, transform 0.16s cubic-bezier(0.2, 0, 0.2, 1);
}

.app-dialog-enter-from,
.app-dialog-leave-to {
    opacity: 0;
}

.app-dialog-enter-from .app-dialog,
.app-dialog-leave-to .app-dialog {
    opacity: 0;
    transform: translateY(6px) scale(0.975);
}

@keyframes app-dialog-spin {
    to {
        transform: rotate(360deg);
    }
}

@media (prefers-reduced-motion: reduce) {
    .app-dialog-enter-active,
    .app-dialog-leave-active,
    .app-dialog-enter-active .app-dialog,
    .app-dialog-leave-active .app-dialog {
        transition: none;
    }
}
</style>
