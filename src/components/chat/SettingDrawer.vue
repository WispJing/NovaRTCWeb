<script setup>
// 设置抽屉：账号信息 + 通用设置
// 资料修改后端待补；快捷键/声音/浏览器通知为本地设置

import { ref } from 'vue';
import { Button, Drawer, Notification, Radio, Switch } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import { useUserStore } from '@/stores/user.js';
import { useSettingStore } from '@/stores/setting.js';
import { pendingFeature } from '@/utils/pending.js';
import { requestNotifyPermission } from '@/utils/notify.js';

const props = defineProps({
    open: { type: Boolean, default: false },
});

const emit = defineEmits(['update:open']);

const userStore = useUserStore();
const settingStore = useSettingStore();

const SEND_KEY_OPTIONS = [
    { label: 'Enter 发送（Shift+Enter 换行）', value: 'enter' },
    { label: 'Ctrl + Enter 发送', value: 'ctrlEnter' },
];

async function toggleBrowserNotify(value) {
    if (!value) {
        settingStore.update({ browserNotify: false });
        return;
    }
    const granted = await requestNotifyPermission();
    if (granted) {
        settingStore.update({ browserNotify: true });
    } else {
        Notification.warning({
            message: '通知权限未开启',
            description: '请在浏览器设置中允许本站发送通知',
            position: 'topRight',
        });
    }
}

function close() {
    emit('update:open', false);
}
</script>

<template>
    <Drawer
        :open="props.open"
        title="设置"
        placement="right"
        :width="380"
        @close="close"
    >
        <div class="setting">
            <!-- 账号信息 -->
            <div class="setting__section">
                <div class="setting__label">账号信息</div>
                <div class="setting__account">
                    <AiAvatar
                        :name="userStore.userInfo ? userStore.userInfo.username : ''"
                        :src="userStore.userInfo ? userStore.userInfo.avatarUrl : ''"
                        :size="52"
                    />
                    <div class="setting__account-info">
                        <div class="setting__name">
                            {{ userStore.userInfo ? userStore.userInfo.username : '' }}
                        </div>
                        <div class="setting__sub">
                            编号：{{ userStore.userInfo ? userStore.userInfo.userNum : '' }}
                        </div>
                        <div class="setting__sub">
                            邮箱：{{ userStore.userInfo ? userStore.userInfo.email || '-' : '' }}
                        </div>
                    </div>
                    <Button size="small" @click="pendingFeature('修改资料')">编辑</Button>
                </div>
                <div class="setting__row">
                    <span>修改密码</span>
                    <Button size="small" @click="pendingFeature('修改密码')">修改</Button>
                </div>
            </div>

            <!-- 通用设置 -->
            <div class="setting__section">
                <div class="setting__label">通用设置</div>
                <div class="setting__row setting__row--column">
                    <span>发送消息快捷键</span>
                    <Radio
                        :model-value="settingStore.sendKey"
                        :options="SEND_KEY_OPTIONS"
                        direction="vertical"
                        size="small"
                        @update:model-value="(value) => settingStore.update({ sendKey: value })"
                    />
                </div>
                <div class="setting__row">
                    <span>新消息声音提醒</span>
                    <Switch
                        :model-value="settingStore.sound"
                        size="small"
                        @update:model-value="(value) => settingStore.update({ sound: value })"
                    />
                </div>
                <div class="setting__row">
                    <span>浏览器桌面通知</span>
                    <Switch
                        :model-value="settingStore.browserNotify"
                        size="small"
                        @update:model-value="toggleBrowserNotify"
                    />
                </div>
            </div>

            <div class="setting__about">
                NovaRTC IM · 组件采用 animal-island-vue
            </div>
        </div>
    </Drawer>
</template>

<style lang="less" scoped>
.setting {
    display: flex;
    flex-direction: column;
    gap: 18px;

    &__section {
        background: var(--bg-content);
        border: 2px solid var(--border);
        border-radius: var(--r-base);
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
    }

    &__label {
        font-size: 14px;
        font-weight: 800;
        color: var(--text);
    }

    &__account {
        display: flex;
        gap: 12px;
        align-items: center;
    }

    &__account-info {
        flex: 1;
        min-width: 0;
    }

    &__name {
        font-size: 15px;
        font-weight: 800;
        color: var(--text);
    }

    &__sub {
        font-size: 12px;
        color: var(--text-secondary);
        margin-top: 2px;
    }

    &__row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 13px;
        color: var(--text-body);

        &--column {
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
        }
    }

    &__about {
        text-align: center;
        font-size: 12px;
        color: var(--text-secondary);
        line-height: 1.7;
    }
}
</style>
