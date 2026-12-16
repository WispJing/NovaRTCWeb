<script setup>
// 设置抽屉：账号信息 + 通用设置
// 头像修改已对接后端（上传 avatar + /api/user/update-avatar）；
// 昵称等资料修改后端待补；快捷键/声音/浏览器通知为本地设置

import { inject, onBeforeUnmount, ref, watch } from 'vue';
import { Button, Drawer, Notification, Radio, Switch } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import { getPlatform } from '@/platform/index.js';
import { useUserStore } from '@/stores/user.js';
import { useSettingStore } from '@/stores/setting.js';
import { pendingFeature } from '@/utils/pending.js';
import { requestNotifyPermission } from '@/utils/notify.js';
import { uploadFile } from '@/api/file.js';
import { updateAvatar } from '@/api/user.js';
import { getToken, setUserInfo } from '@/utils/storage.js';
import {
    createUploadPolicy,
    notifyInvalidFile,
    toAccept,
    validateFile,
} from '@/utils/upload.js';

const upload = createUploadPolicy();
const props = defineProps({
    open: { type: Boolean, default: false },
});

const emit = defineEmits(['update:open']);

const userStore = useUserStore();
const settingStore = useSettingStore();
const platform = getPlatform();
const webUpdate = inject('webUpdate', null);
if (webUpdate) {
    watch(() => props.open, (open) => {
        if (open) void webUpdate.refresh();
    }, { immediate: true });
}

// 头像上传进行中
const avatarUploading = ref(false);
webUpdate?.guard(() => avatarUploading.value ? '正在更新头像，请完成后再重启。' : '');
const lifetime = new AbortController();
onBeforeUnmount(() => lifetime.abort());

// 更换头像：选图 → 上传（bizType=avatar）→ 后端按 fileId 落库 → 本地同步
async function changeAvatar() {
    if (avatarUploading.value || !userStore.userInfo) return;
    const { token, userId } = userStore;
    const isCurrent = () => !lifetime.signal.aborted && !!token && token === getToken()
        && token === userStore.token && userId === userStore.userId;
    let file;
    try {
        file = await platform.files.pick(toAccept(upload.imageExtensions), lifetime.signal);
    } catch {
        if (isCurrent()) Notification.error({ message: '无法选择头像文件', position: 'topRight' });
        return;
    }
    if (!file || !isCurrent() || avatarUploading.value) return;
    const error = validateFile(file, upload.imageExtensions, upload.maxAvatarMB);
    if (error) {
        notifyInvalidFile(error);
        return;
    }
    avatarUploading.value = true;
    try {
        const uploaded = await uploadFile(file, 'avatar');
        if (!isCurrent()) return;
        const result = await updateAvatar(uploaded.fileId);
        if (!isCurrent()) return;
        userStore.userInfo = { ...userStore.userInfo, avatarUrl: result.avatarUrl };
        setUserInfo(userStore.userInfo);
        Notification.success({
            message: '头像已更新',
            position: 'topRight',
            duration: 2,
        });
    } catch {
        // 错误提示由 request.js 统一弹出
    } finally {
        avatarUploading.value = false;
    }
}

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
                    <!-- 头像：悬停显示「更换头像」，点击上传新头像 -->
                    <div class="setting__avatar-wrap" @click="changeAvatar">
                        <AiAvatar
                            :name="userStore.userInfo ? userStore.userInfo.username : ''"
                            :src="userStore.userInfo ? userStore.userInfo.avatarUrl : ''"
                            :size="52"
                        />
                        <div class="setting__avatar-mask">
                            {{ avatarUploading ? '上传中…' : '更换头像' }}
                        </div>
                    </div>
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
                <div v-if="platform.capabilities.tray" class="setting__row">
                    <span>关闭到托盘</span>
                    <Switch
                        :model-value="settingStore.closeToTray"
                        size="small"
                        @update:model-value="(value) => settingStore.update({ closeToTray: value })"
                    />
                </div>
            </div>

            <div v-if="webUpdate" class="setting__section">
                <div class="setting__row">
                    <span class="setting__label">版本信息</span>
                    <Button
                        size="small"
                        :loading="webUpdate.checking"
                        :disabled="!webUpdate.confirmed || !webUpdate.status?.enabled || webUpdate.checking"
                        @click="webUpdate.check()"
                    >检查更新</Button>
                </div>
                <template v-if="webUpdate.status">
                    <div class="setting__row">
                        <span>客户端壳版本</span>
                        <span>{{ webUpdate.status.shellVersion }}</span>
                    </div>
                    <div class="setting__row">
                        <span>当前界面版本</span>
                        <span>{{ webUpdate.status.webVersion }} · #{{ webUpdate.status.releaseId }}</span>
                    </div>
                    <details v-if="webUpdate.status.description?.trim()" class="setting__notes">
                        <summary>当前版本更新日志</summary>
                        <div>{{ webUpdate.status.description.trim() }}</div>
                    </details>
                    <template v-if="webUpdate.status.enabled && webUpdate.status.pending">
                        <div class="setting__row">
                            <span>待更新版本</span>
                            <span>{{ webUpdate.status.pending.webVersion }} · #{{ webUpdate.status.pending.releaseId }}</span>
                        </div>
                        <Button size="small" type="primary" :disabled="!webUpdate.confirmed || webUpdate.checking || webUpdate.restarting" @click="webUpdate.showPending()">
                            查看更新详情
                        </Button>
                    </template>
                    <div v-if="!webUpdate.status.enabled" class="setting__sub">此客户端未启用界面更新。</div>
                    <div v-else-if="!webUpdate.confirmed" class="setting__sub">当前版本尚未确认，暂时无法检查更新。</div>
                </template>
                <div v-else class="setting__sub">暂时无法获取版本信息。</div>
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

    &__avatar-wrap {
        position: relative;
        width: 52px;
        height: 52px;
        flex-shrink: 0;
        border-radius: 50%;
        cursor: pointer;

        &:hover .setting__avatar-mask {
            opacity: 1;
        }
    }

    &__avatar-mask {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        background: rgba(61, 52, 40, 0.55);
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        text-align: center;
        opacity: 0;
        transition: opacity var(--d-fast) var(--ease);
        pointer-events: none;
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

    &__notes {
        font-size: 13px;
        color: var(--text-body);
        summary { cursor: pointer; color: var(--accent-ink); }
        div { margin-top: 6px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.6; }
    }

    &__about {
        text-align: center;
        font-size: 12px;
        color: var(--text-secondary);
        line-height: 1.7;
    }
}
</style>
