<script setup>
// 群资料与管理：角色和操作权限以服务端返回及校验为准。
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Button, Input } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import AppDialog from '@/components/common/AppDialog.vue';
import { useContactStore } from '@/stores/contact.js';
import { useChatStore } from '@/stores/chat.js';
import { useUserStore } from '@/stores/user.js';
import * as api from '@/api/group.js';
import * as hermesApi from '@/api/hermes.js';

const props = defineProps({ chat: { type: Object, default: null } });
const emit = defineEmits(['left']);
const chats = useChatStore();
const contacts = useContactStore();
const user = useUserStore();
const detail = ref(null);
const loading = ref(false);
const busy = ref(false);
const inviteOpen = ref(false);
const selected = ref([]);
const announcementOpen = ref(false);
const announcement = ref('');
const announcementExpanded = ref(false);
const showAllMembers = ref(false);
const selectedMember = ref(null);
const confirmation = ref(null);
const hermesPolicy = ref(null);
const hermesLoading = ref(false);
const hermesError = ref(false);
let generation = 0;
const manager = computed(() => ['OWNER', 'ADMIN'].includes(detail.value?.role));
const owner = computed(() => detail.value?.role === 'OWNER');
// 群主、管理员优先；同角色保持服务端返回的原有顺序。
const members = computed(() => {
    const roleOrder = { OWNER: 0, ADMIN: 1, MEMBER: 2 };
    return [...(detail.value?.members || [])].sort((a, b) =>
        (roleOrder[a.role] ?? 2) - (roleOrder[b.role] ?? 2));
});
const visibleMembers = computed(() => showAllMembers.value ? members.value : members.value.slice(0, 4));
const memberUserNum = computed(() => {
    if (!selectedMember.value) return '';
    return selectedMember.value.userNum
        || contacts.contacts.find((contact) => contact.userId === selectedMember.value.userId)?.userNum
        || (selectedMember.value.userId === user.userId ? user.userInfo?.userNum : '')
        || '';
});
const availableContacts = computed(() => contacts.contacts.filter((contact) =>
    !members.value.some((member) => member.userId === contact.userId)));
function nameOf(member) {
    return member.username || contacts.contacts.find((contact) => contact.userId === member.userId)?.username || member.userId;
}
function canManage(member) {
    return member && member.userId !== user.userId && (owner.value || (detail.value?.role === 'ADMIN' && member.role === 'MEMBER'));
}
function muted(member) {
    return member.muteUntil && new Date(member.muteUntil).getTime() > Date.now();
}
async function loadHermesPolicy(chatId, current) {
    hermesPolicy.value = null;
    hermesError.value = false;
    hermesLoading.value = true;
    try {
        const result = await hermesApi.getGroupPolicy(chatId);
        if (current === generation) hermesPolicy.value = result;
    } catch {
        if (current === generation) hermesError.value = true;
    } finally {
        if (current === generation) hermesLoading.value = false;
    }
}
async function load() {
    const id = props.chat?.groupId;
    const current = ++generation;
    detail.value = null;
    if (!id) return;
    loading.value = true;
    try {
        const result = await api.getGroup(id);
        if (current === generation) {
            detail.value = result;
            if (selectedMember.value) {
                selectedMember.value = result.members.find((member) => member.userId === selectedMember.value.userId) || null;
            }
            if (['OWNER', 'ADMIN'].includes(result.role)) loadHermesPolicy(result.chatId, current);
        }
    } catch {
        // 请求层已提示，切换会话时不使用旧数据。
    } finally {
        if (current === generation) loading.value = false;
    }
}
watch(() => props.chat?.groupId, () => {
    inviteOpen.value = false;
    announcementOpen.value = false;
    announcementExpanded.value = false;
    showAllMembers.value = false;
    selectedMember.value = null;
    confirmation.value = null;
    load();
}, { immediate: true });
// 仅已打开的资料面板需要完整成员；自己的操作由 execute 在请求完成后刷新。
watch([() => chats.groupRevisions[props.chat?.groupId], () => chats.reconnectRevision], () => {
    if (!busy.value && props.chat?.groupId) load();
});
onBeforeUnmount(() => { generation++; });
async function execute(action, close, leave = false) {
    if (busy.value || !props.chat?.groupId) return;
    const id = props.chat.groupId;
    const current = generation;
    busy.value = true;
    try {
        await action(id);
        if (props.chat?.groupId !== id || current !== generation) return;
        close?.();
        if (leave) emit('left', props.chat.chatId);
        else await load();
    } catch {
        // 请求层已统一提示。
    } finally {
        busy.value = false;
    }
}
function ask(title, action, leave = false, danger = false) { confirmation.value = { title, action, leave, danger }; }
function askMember(operation) {
    const member = selectedMember.value;
    if (!member) return;
    const name = nameOf(member);
    const isMuted = muted(member);
    selectedMember.value = null;
    if (operation === 'remove') ask(`移除 ${name}？`, (id) => api.removeMember(id, member.userId), false, true);
    if (operation === 'mute') ask(isMuted ? `解除 ${name} 的禁言？` : `禁言 ${name} 一小时？`, (id) => api.muteMember(id, member.userId, isMuted ? null : new Date(Date.now() + 3600000).toISOString()));
    if (operation === 'role') ask(`${member.role === 'ADMIN' ? '取消' : '设为'}管理员：${name}？`, (id) => api.setRole(id, member.userId, member.role === 'ADMIN' ? 'MEMBER' : 'ADMIN'));
    if (operation === 'transfer') ask(`确认转让群主给 ${name}？`, (id) => api.transferGroup(id, member.userId), false, true);
}
function confirmAction() {
    const item = confirmation.value;
    if (item) execute(item.action, () => { confirmation.value = null; selectedMember.value = null; }, item.leave);
}
function invite() {
    if (!selected.value.length) return;
    const ids = [...selected.value];
    execute((id) => api.inviteMembers(id, ids), () => { inviteOpen.value = false; });
}
function saveAnnouncement() {
    execute((id) => api.setAnnouncement(id, announcement), () => { announcementOpen.value = false; });
}
function openInvite() {
    selected.value = [];
    inviteOpen.value = true;
}
</script>

<template>
    <aside v-if="chat" class="group-panel" aria-label="群聊资料">
        <div v-if="loading" class="group-panel__hint">正在加载群资料…</div>
        <template v-else-if="detail">
            <div class="group-panel__scroll">
                <header class="group-panel__header">
                    <AiAvatar :name="detail.groupName || chat.title" :src="chat.avatarUrl" :size="48" />
                    <div class="group-panel__identity">
                        <h2 class="group-panel__name">{{ detail.groupName || chat.title }}</h2>
                        <p class="group-panel__number">群号：{{ chat.groupNum || '暂无' }}</p>
                    </div>
                </header>

                <section class="group-panel__card" aria-label="群公告">
                    <div class="group-panel__section-heading">
                        <h3>群公告</h3>
                        <button v-if="manager" type="button" class="group-panel__text-button" @click="announcement = detail.announcement || ''; announcementOpen = true">
                            <span aria-hidden="true">✎</span> 编辑
                        </button>
                    </div>
                    <div class="group-panel__notice" :class="{ 'group-panel__notice--expanded': announcementExpanded }">
                        {{ detail.announcement || '暂无群公告' }}
                    </div>
                    <button v-if="detail.announcement" type="button" class="group-panel__text-button group-panel__expand" :aria-expanded="announcementExpanded" @click="announcementExpanded = !announcementExpanded">
                        {{ announcementExpanded ? '收起' : '展开全文' }} <span aria-hidden="true">{{ announcementExpanded ? '⌃' : '⌄' }}</span>
                    </button>
                </section>

                <section class="group-panel__card group-panel__member-card" aria-label="群成员">
                    <div class="group-panel__section-heading">
                        <h3>群成员 <span class="group-panel__count">({{ members.length }})</span></h3>
                        <button v-if="members.length > 4" type="button" class="group-panel__text-button" :aria-expanded="showAllMembers" @click="showAllMembers = !showAllMembers">
                            {{ showAllMembers ? '收起' : '查看全部' }} <span aria-hidden="true">{{ showAllMembers ? '⌃' : '›' }}</span>
                        </button>
                    </div>
                    <div class="group-panel__grid">
                        <button v-for="member in visibleMembers" :key="member.userId" type="button" class="group-panel__member" :title="nameOf(member)" @click="selectedMember = member">
                            <AiAvatar :name="nameOf(member)" :src="member.avatarUrl || ''" :size="42" />
                            <span class="group-panel__member-name">{{ nameOf(member) }}</span>
                            <span v-if="member.role === 'OWNER' || member.role === 'ADMIN'" class="group-panel__role" :class="member.role === 'OWNER' ? 'group-panel__role--owner' : 'group-panel__role--admin'">{{ member.role === 'OWNER' ? '群主' : '管理员' }}</span>
                        </button>
                        <button v-if="manager" type="button" class="group-panel__member group-panel__invite" @click="openInvite">
                            <span class="group-panel__invite-icon" aria-hidden="true">＋</span>
                            <span class="group-panel__member-name">邀请</span>
                        </button>
                    </div>
                </section>

                <section v-if="manager" class="group-panel__card group-panel__settings" aria-label="群设置">
                    <h3>群设置</h3>
                    <button type="button" class="group-panel__setting" :disabled="busy" @click="ask(detail.muteAll ? '关闭全员禁言？' : '开启全员禁言？', (id) => api.muteAll(id, !detail.muteAll))">
                        <span>全员禁言</span><span class="group-panel__setting-value">{{ detail.muteAll ? '已开启' : '已关闭' }} <span aria-hidden="true">›</span></span>
                    </button>
                    <button type="button" class="group-panel__setting" :disabled="busy || hermesLoading || !hermesPolicy || hermesPolicy.configuredEnabled === false" @click="ask(hermesPolicy.enabled ? '关闭群聊 Hermes？' : '开启群聊 Hermes？', () => hermesApi.setGroupHermesEnabled(detail.chatId, !hermesPolicy.enabled))">
                        <span>群聊 Hermes</span><span class="group-panel__setting-value">{{ hermesLoading ? '加载中' : hermesError ? '暂不可用' : hermesPolicy?.configuredEnabled === false ? '未授权' : hermesPolicy?.enabled ? '已开启' : '已关闭' }} <span aria-hidden="true">›</span></span>
                    </button>
                    <p v-if="hermesError" class="group-panel__setting-note">无法获取 Hermes 设置，请检查服务状态后重试。<button type="button" class="group-panel__text-button" @click="loadHermesPolicy(detail.chatId, generation)">重试</button></p>
                    <p v-else-if="hermesPolicy?.configuredEnabled === false" class="group-panel__setting-note">服务端未启用群聊 Hermes 默认配置。</p>
                    <p v-else-if="hermesPolicy?.globallyEnabled === false" class="group-panel__setting-note">Hermes 全局服务未启用，群设置暂不生效。</p>
                </section>
            </div>
            <footer class="group-panel__footer">
                <button v-if="owner" type="button" class="group-panel__danger" :disabled="busy" @click="ask('解散群聊后成员将无法继续聊天，确认解散？', (id) => api.dissolveGroup(id), true, true)">解散群聊</button>
                <button v-else type="button" class="group-panel__danger" :disabled="busy" @click="ask('确认退出群聊？', (id) => api.leaveGroup(id), true, true)">退出群聊</button>
            </footer>
        </template>
        <AiEmpty v-else icon="👥" title="无法加载群资料" description="请检查网络或确认仍在群内"><Button size="small" @click="load">重试</Button></AiEmpty>

        <AppDialog :open="!!selectedMember" title="个人信息" :width="400" :show-footer="false" @close="selectedMember = null">
            <template v-if="selectedMember">
                <div class="group-panel__member-detail">
                    <AiAvatar :name="nameOf(selectedMember)" :src="selectedMember.avatarUrl || ''" :size="64" />
                    <div>
                        <strong>{{ nameOf(selectedMember) }}</strong>
                        <p>用户编号：{{ memberUserNum || '暂无' }}</p>
                        <p>群内身份：{{ selectedMember.role === 'OWNER' ? '群主' : selectedMember.role === 'ADMIN' ? '管理员' : '群成员' }}{{ muted(selectedMember) ? ' · 已禁言' : '' }}</p>
                    </div>
                </div>
                <div v-if="canManage(selectedMember)" class="group-panel__actions">
                    <Button size="small" :disabled="busy" @click="askMember('remove')">移除</Button>
                    <Button size="small" :disabled="busy" @click="askMember('mute')">{{ muted(selectedMember) ? '解禁' : '禁言1小时' }}</Button>
                    <Button v-if="owner" size="small" :disabled="busy" @click="askMember('role')">{{ selectedMember.role === 'ADMIN' ? '取消管理员' : '设为管理员' }}</Button>
                    <Button v-if="owner" size="small" :disabled="busy" @click="askMember('transfer')">转让</Button>
                </div>
            </template>
        </AppDialog>
        <AppDialog
            v-model:open="inviteOpen"
            title="邀请成员"
            confirm-text="邀请"
            cancel-text="取消"
            :width="400"
            :loading="busy"
            :confirm-disabled="!selected.length"
            @confirm="invite"
        >
            <div class="group-panel__choices">
                <label v-for="contact in availableContacts" :key="contact.userId"><input v-model="selected" type="checkbox" :value="contact.userId" /> {{ contact.username }}（{{ contact.userNum }}）</label>
                <span v-if="!availableContacts.length">没有可邀请的联系人</span>
            </div>
        </AppDialog>
        <AppDialog
            v-model:open="announcementOpen"
            title="编辑群公告"
            confirm-text="保存"
            cancel-text="取消"
            :width="420"
            :loading="busy"
            @confirm="saveAnnouncement"
        >
            <Input v-model="announcement" placeholder="输入群公告，留空可清除" />
        </AppDialog>
        <AppDialog
            :open="!!confirmation"
            title="确认操作"
            :message="confirmation?.title"
            confirm-text="确认"
            cancel-text="取消"
            :width="380"
            :loading="busy"
            :danger="!!confirmation?.danger"
            @close="confirmation = null"
            @confirm="confirmAction"
        />
    </aside>
</template>

<style lang="less" scoped>
.group-panel {
    display: flex;
    flex: 0 0 290px;
    flex-direction: column;
    width: 290px;
    height: 100%;
    min-height: 0;
    background: var(--bg);
    border-left: 1px solid var(--border-subtle);
    color: var(--text-body);

    &__scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 20px 16px; }
    &__header { display: flex; align-items: center; gap: 12px; padding: 2px 2px 20px; }
    &__identity { min-width: 0; }
    &__name { margin: 0 0 6px; overflow: hidden; color: var(--text); font-size: 17px; font-weight: 800; text-overflow: ellipsis; white-space: nowrap; }
    &__number { margin: 0; color: var(--text-secondary); font-size: 12px; }
    &__card { margin-bottom: 12px; padding: 15px; border: 1px solid var(--bg-disabled); border-radius: var(--r-sm); background: var(--bg-content); box-shadow: 0 2px 8px color-mix(in srgb, var(--shadow-input) 22%, transparent); }
    &__section-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
    &__section-heading h3, &__settings h3 { margin: 0; color: var(--text); font-size: 14px; font-weight: 700; }
    &__count { color: var(--text-secondary); font-weight: 400; }
    &__text-button { padding: 2px 0; border: 0; background: transparent; color: var(--text-secondary); font: inherit; font-size: 12px; cursor: pointer; }
    &__text-button:hover { color: var(--primary-active); }
    &__notice { display: -webkit-box; overflow: hidden; padding: 8px; border-radius: 8px; color: var(--text-secondary); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; white-space: pre-wrap; -webkit-box-orient: vertical; -webkit-line-clamp: 3; transition: background var(--d-fast); }
    &__notice:hover { background: var(--bg-disabled); }
    &__notice--expanded { display: block; }
    &__expand { margin: 6px 8px 0; }
    &__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px 2px; }
    &__member { display: flex; min-width: 0; flex-direction: column; align-items: center; gap: 5px; padding: 7px 2px; border: 0; border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; transition: background var(--d-fast); }
    &__member:hover, &__member:focus-visible { background: var(--bg-disabled); }
    &__member-name { max-width: 100%; overflow: hidden; color: var(--text-secondary); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
    &__role { padding: 1px 4px; border-radius: 4px; font-size: 10px; line-height: 1.4; white-space: nowrap; }
    &__role--owner { background: color-mix(in srgb, var(--warning) 20%, transparent); color: var(--warning-active); }
    &__role--admin { background: color-mix(in srgb, var(--success) 16%, transparent); color: var(--success-active); }
    &__invite-icon { display: flex; width: 42px; height: 42px; align-items: center; justify-content: center; box-sizing: border-box; border: 1px dashed var(--border); border-radius: 50%; color: var(--text-secondary); font-size: 24px; font-weight: 300; }
    &__settings h3 { padding-bottom: 12px; border-bottom: 1px solid var(--bg-disabled); }
    &__setting { display: flex; width: 100%; align-items: center; justify-content: space-between; margin-top: 4px; padding: 10px 4px; border: 0; border-radius: 8px; background: transparent; color: var(--text-body); font: inherit; font-size: 13px; cursor: pointer; }
    &__setting:hover { background: var(--bg-disabled); }
    &__setting-value { color: var(--text-secondary); font-size: 12px; }
    &__setting-note { margin: 0 4px 8px; color: var(--text-secondary); font-size: 12px; line-height: 1.5; }
    &__footer { flex-shrink: 0; padding: 12px 16px 16px; border-top: 1px solid var(--bg-disabled); background: var(--bg); }
    &__danger { width: 100%; padding: 11px; border: 0; border-radius: 8px; background: var(--bg-content); color: var(--error); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: background var(--d-fast), color var(--d-fast); }
    &__danger:hover:not(:disabled) { background: var(--error); color: var(--bg); }
    &__danger:disabled, &__setting:disabled { opacity: 0.5; cursor: not-allowed; }
    &__hint { padding: 20px; color: var(--text-secondary); }
    &__member-detail { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; color: var(--text); }
    &__member-detail p { margin: 5px 0 0; color: var(--text-secondary); font-size: 12px; }
    &__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    &__choices { display: flex; flex-direction: column; gap: 8px; max-height: 260px; overflow-y: auto; }
}
</style>
