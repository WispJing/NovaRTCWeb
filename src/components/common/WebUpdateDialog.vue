<script setup>
// 主窗口共享待更新提示。只呈现签名清单的纯文本说明，旧壳仍可完全退出后手动激活。
import { computed, inject } from 'vue';
import { Button, Modal } from 'animal-island-vue';

const update = inject('webUpdate');
const pending = computed(() => update.status?.pending);

function later() {
    if (!update.restarting) update.dialogOpen = false;
}
</script>

<template>
    <Modal
        :open="update.dialogOpen && !!pending"
        title="界面更新已就绪"
        :width="420"
        :typewriter="false"
        :mask-closable="!update.restarting"
        :mask-style="{ zIndex: 1500 }"
        @close="later"
    >
        <div v-if="pending" class="web-update">
            <strong class="web-update__version">界面版本 {{ pending.webVersion }} · #{{ pending.releaseId }}</strong>
            <div>更新日志</div>
            <div class="web-update__notes" tabindex="0">{{ pending.description?.trim() || '本次更新未提供详细说明。' }}</div>
            <p v-if="update.blockedReason" class="web-update__hint">{{ update.blockedReason }}</p>
            <p v-else-if="update.status.canRestart" class="web-update__hint">重启将关闭所有窗口，可能需要重新登录。也可以稍后完全退出，下次启动时更新。</p>
            <p v-else class="web-update__hint">请完全退出 NovaRTC 后重新打开，最小化到托盘不会生效。</p>
        </div>
        <template #footer>
            <Button :disabled="update.restarting" @click="later">稍后更新</Button>
            <Button
                v-if="update.status?.canRestart"
                type="primary"
                :loading="update.restarting"
                :disabled="update.restarting || update.checking || !!update.blockedReason"
                @click="update.restart()"
            >立即重启</Button>
        </template>
    </Modal>
</template>

<style>
/* Modal 传送到 body，限定到更新内容所在的外框，避免修改其他弹窗。 */
.animal-modal__body:has(> .animal-modal__content > .web-update) {
    clip-path: none;
    border: 1px solid var(--border);
    border-radius: var(--r-base);
    background: var(--bg-content);
    box-shadow: var(--shadow-surface);
    padding: 24px;
}

.animal-modal__body:has(> .animal-modal__content > .web-update) .animal-modal__title {
    font-size: 21px;
    color: var(--text);
}
</style>

<style lang="less" scoped>
.web-update {
    display: grid;
    width: 100%;
    min-width: 0;
    gap: 10px;
    text-align: left;
    color: var(--text);
    overflow-wrap: anywhere;
    font-size: 14px;

    &__version {
        color: var(--accent-ink);
        font-size: 17px;
    }

    &__notes {
        min-width: 0;
        font-weight: 400;
        max-height: 26vh;
        overflow: auto;
        white-space: pre-wrap;
        background: var(--primary-bg);
        border-radius: var(--r-sm);
        padding: 12px 16px;
        line-height: 1.7;
    }

    &__hint {
        margin: 0;
        color: var(--text-secondary);
        font-size: 13px;
        line-height: 1.6;
    }
}
</style>
