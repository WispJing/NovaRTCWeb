<script setup>
// 联系人面板：好友列表 + 新的朋友（好友申请）+ 添加好友

import { computed, ref, watch } from 'vue';
import { Input } from 'animal-island-vue';
import { createGroup } from '@/api/group.js';
import { socialConfig } from '@/config/social.js';
import { useSocialStore } from '@/stores/social.js';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import AppDialog from '@/components/common/AppDialog.vue';
import { useContactStore } from '@/stores/contact.js';

defineProps({
    pendingCount: { type: Number, default: 0 },
});

const emit = defineEmits(['chat', 'openFriendRequests', 'groupCreated']);
const createOpen = ref(false);
const groupName = ref('');
const groupUsers = ref([]);
const creating = ref(false);

function openCreate() {
    groupName.value = '';
    groupUsers.value = [];
    createOpen.value = true;
}

async function submitCreate() {
    if (creating.value || !groupName.value.trim() || !groupUsers.value.length) return;
    creating.value = true;
    try {
        const result = await createGroup(groupName.value.trim(), [...groupUsers.value]);
        createOpen.value = false;
        emit('groupCreated', result.chatId);
    } catch {
        // 请求层已统一提示。
    } finally {
        creating.value = false;
    }
}

const contactStore = useContactStore();
const social = useSocialStore();
const { friendship } = socialConfig();
const removing = ref(false);
const selected = ref(null);

// 失效事件不暴露变更双方；仅通讯录打开时重新取当前可见的好友列表。
watch(() => social.accessRevision, () => contactStore.fetchContacts().catch(() => {}), { immediate: true });
watch(() => social.epoch, () => { selected.value = null; }, { flush: 'sync' });

async function confirmRemoval() {
    if (removing.value || !selected.value) return;
    const epoch = social.epoch;
    const id = selected.value.userId;
    removing.value = true;
    try {
        await contactStore.removeFriend(id);
        if (epoch !== social.epoch) return;
        selected.value = null;
        social.sync();
    } catch {
        // 请求层已统一提示，保留确认框以便重试。
    } finally {
        removing.value = false;
    }
}

const keyword = ref('');

const filtered = computed(() => {
    const word = keyword.value.trim().toLowerCase();
    if (!word) return contactStore.contacts;
    return contactStore.contacts.filter(
        (item) =>
            (item.username || '').toLowerCase().includes(word) ||
            (item.userNum || '').toLowerCase().includes(word)
    );
});

// 添加好友弹窗（后端按用户编号查找目标）
const addOpen = ref(false);
const addForm = ref({ userNum: '', requestMsg: '你好，我是 NovaRTC 用户' });
const adding = ref(false);

function openAdd() {
    addForm.value = { userNum: '', requestMsg: '你好，我是 NovaRTC 用户' };
    addOpen.value = true;
}

async function submitAdd() {
    if (!addForm.value.userNum.trim()) return;
    adding.value = true;
    try {
        await contactStore.sendRequest(addForm.value.userNum.trim(), addForm.value.requestMsg);
        addOpen.value = false;
    } catch {
        // request.js 已统一提示
    } finally {
        adding.value = false;
    }
}
</script>

<template>
    <div class="contact-panel">
        <div class="contact-panel__header">
            <Input v-model="keyword" placeholder="搜索联系人" allow-clear size="small">
                <template #prefix>🔍</template>
            </Input>
        </div>

        <div class="contact-panel__actions">
            <button class="action-entry" @click="emit('openFriendRequests')">
                <span class="action-entry__label">🤝 新的朋友</span>
                <AiBadge :count="pendingCount" />
            </button>
            <button class="action-entry" @click="openAdd">
                <span class="action-entry__label">＋ 添加好友</span>
            </button>
            <button class="action-entry" @click="openCreate">
                <span class="action-entry__label">＋ 建群</span>
            </button>
        </div>

        <div class="contact-panel__scroll">
            <AiEmpty
                v-if="!filtered.length"
                icon="🦉"
                title="暂无联系人"
                description="点击上方「添加好友」，通过用户编号发送好友申请"
            />
            <div
                v-for="contact in filtered"
                :key="contact.userId"
                class="contact-item"
                @click="emit('chat', contact)"
            >
                <AiAvatar
                    :name="contact.username"
                    :src="contact.avatarUrl"
                    :size="40"
                    :online="!!contact.online"
                />
                <div class="contact-item__info">
                    <div class="contact-item__name">{{ contact.username }}</div>
                    <div class="contact-item__num">编号：{{ contact.userNum }}</div>
                </div>
                <span class="contact-item__chat">发消息</span>
                <button class="contact-item__remove" @click.stop="selected = contact">{{ friendship.confirm }}</button>
            </div>
        </div>

        <AppDialog :open="!!selected" :title="friendship.title" :message="friendship.prompt(selected?.username)"
                   :confirm-text="friendship.confirm" danger :loading="removing" @close="selected = null" @confirm="confirmRemoval" />
        <AppDialog
            v-model:open="createOpen"
            title="创建群聊"
            confirm-text="创建"
            cancel-text="取消"
            :width="420"
            :loading="creating"
            :confirm-disabled="!groupName.trim() || !groupUsers.length"
            @confirm="submitCreate"
        >
            <div class="add-friend">
                <label class="add-friend__label">群名称</label>
                <Input v-model="groupName" placeholder="输入群名称" />
                <label class="add-friend__label">选择好友</label>
                <div class="group-choices">
                    <label v-for="contact in contactStore.contacts" :key="contact.userId">
                        <input v-model="groupUsers" type="checkbox" :value="contact.userId" /> {{ contact.username }}（{{ contact.userNum }}）
                    </label>
                    <span v-if="!contactStore.contacts.length">暂无可邀请的好友</span>
                </div>
            </div>
        </AppDialog>
        <AppDialog
            v-model:open="addOpen"
            title="添加好友"
            confirm-text="添加"
            cancel-text="取消"
            :width="420"
            :loading="adding"
            :confirm-disabled="!addForm.userNum.trim()"
            @close="addOpen = false"
            @confirm="submitAdd"
        >
            <div class="add-friend">
                <label class="add-friend__label">对方用户编号</label>
                <Input v-model="addForm.userNum" placeholder="如 U1002" allow-clear />
                <label class="add-friend__label">验证消息</label>
                <Input v-model="addForm.requestMsg" placeholder="介绍一下自己" />
            </div>
        </AppDialog>
    </div>
</template>

<style lang="less" scoped>
.group-choices {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 240px;
    overflow-y: auto;
}
.contact-panel {
    display: flex;
    flex-direction: column;
    width: 280px;
    height: 100%;
    background: var(--bg-content);
    border-right: 1px solid var(--border-subtle);

    &__header {
        padding: 14px 14px 8px;
    }

    &__actions {
        display: flex;
        gap: 8px;
        padding: 0 14px 10px;
    }

    &__scroll {
        flex: 1;
        overflow-y: auto;
        padding: 0 10px 14px;
    }
}

// 「新的朋友 / 添加好友」并排入口按钮
.action-entry {
    flex: 1;
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: center;
    padding: 9px 8px;
    border-radius: var(--r-sm);
    border: 2px dashed var(--border);
    background: transparent;
    font-size: 13px;
    font-weight: 700;
    color: var(--text);
    cursor: pointer;
    transition: all var(--d-fast) var(--ease);

    &:hover {
        background: #efe9d2;
        border-color: var(--border-hover);
    }

    &__label {
        .ellipsis();
    }
}

.contact-item {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px;
    border-radius: var(--r-sm);
    cursor: pointer;
    transition: background var(--d-fast) var(--ease);

    &:hover, &:focus-within {
        background: #efe9d2;

        .contact-item__chat, .contact-item__remove {
            opacity: 1;
        }
    }

    &__remove {
        opacity: 0;
        color: var(--error-active);
        font-size: 12px;
        cursor: pointer;
        background: transparent;
        border: none;
        padding: 4px 0;
    }

    &__info {
        flex: 1;
        min-width: 0;
    }

    &__name {
        .ellipsis();
        font-size: 14px;
        font-weight: 700;
        color: var(--text);
    }

    &__num {
        font-size: 12px;
        color: var(--text-secondary);
        margin-top: 2px;
    }

    &__chat {
        opacity: 0;
        font-size: 12px;
        font-weight: 700;
        color: var(--primary-active);
        transition: opacity var(--d-fast) var(--ease);
    }
}

.add-friend {
    display: flex;
    flex-direction: column;
    gap: 8px;

    &__label {
        font-size: 13px;
        font-weight: 700;
        color: var(--text);
        margin-top: 6px;
    }
}
</style>
