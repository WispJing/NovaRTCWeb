<script setup>
// 新的朋友：好友申请列表（收到的 / 我发出的）

import { computed, ref } from 'vue';
import { Button, Tabs, Tag } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import { useContactStore } from '@/stores/contact.js';
import { formatChatTime } from '@/utils/time.js';

const contactStore = useContactStore();

const TAB_ITEMS = [
    { key: 'received', label: '收到的申请' },
    { key: 'sent', label: '我发出的' },
];
const activeTab = ref('received');
// 同一申请只允许一个处理请求在途，防止重复点击。
const processing = ref({});

const received = computed(() =>
    contactStore.friendRequests.filter((item) => item.receiverId === contactStore.myUserId)
);
const sent = computed(() =>
    contactStore.friendRequests.filter((item) => item.requesterId === contactStore.myUserId)
);

const STATUS_MAP = {
    PENDING: { label: '待处理', color: 'app-yellow' },
    ACCEPTED: { label: '已同意', color: 'app-green' },
    REJECTED: { label: '已拒绝', color: 'app-red' },
    CANCELED: { label: '已取消', color: 'default' },
};

function statusOf(item) {
    return STATUS_MAP[item.status] || STATUS_MAP.PENDING;
}

async function handle(requestId, status) {
    if (processing.value[requestId]) return;
    processing.value = { ...processing.value, [requestId]: true };
    try {
        await contactStore.handleRequest(requestId, status);
    } catch {
        // request.js 已统一提示
    } finally {
        const next = { ...processing.value };
        delete next[requestId];
        processing.value = next;
    }
}
</script>

<template>
    <div class="friend-panel">
        <Tabs v-model="activeTab" :items="TAB_ITEMS">
            <template #received>
                <AiEmpty
                    v-if="!received.length"
                    icon="📭"
                    title="暂无收到的申请"
                    description="其他用户通过你的编号添加好友时会出现在这里"
                />
                <div v-for="item in received" :key="item.requestId" class="friend-item">
                    <AiAvatar
                        :name="item.requesterUsername"
                        :src="item.requesterAvatarUrl"
                        :size="42"
                    />
                    <div class="friend-item__info">
                        <div class="friend-item__name">
                            {{ item.requesterUsername }}
                            <span class="friend-item__num">{{ item.requesterUserNum }}</span>
                        </div>
                        <div class="friend-item__msg">{{ item.requestMsg || '请求添加你为好友' }}</div>
                        <div class="friend-item__time">{{ formatChatTime(item.createdAt) }}</div>
                    </div>
                    <div v-if="item.status === 'PENDING'" class="friend-item__actions">
                        <Button type="primary" size="small" :disabled="!!processing[item.requestId]" @click="handle(item.requestId, 'ACCEPTED')">
                            同意
                        </Button>
                        <Button size="small" :disabled="!!processing[item.requestId]" @click="handle(item.requestId, 'REJECTED')">拒绝</Button>
                    </div>
                    <Tag v-else :color="statusOf(item).color">{{ statusOf(item).label }}</Tag>
                </div>
            </template>

            <template #sent>
                <AiEmpty
                    v-if="!sent.length"
                    icon="📤"
                    title="暂无发出的申请"
                    description="在联系人页点击「添加好友」发起申请"
                />
                <div v-for="item in sent" :key="item.requestId" class="friend-item">
                    <AiAvatar
                        :name="item.receiverUsername"
                        :src="item.receiverAvatarUrl"
                        :size="42"
                    />
                    <div class="friend-item__info">
                        <div class="friend-item__name">
                            {{ item.receiverUsername }}
                            <span class="friend-item__num">{{ item.receiverUserNum }}</span>
                        </div>
                        <div class="friend-item__msg">{{ item.requestMsg }}</div>
                        <div class="friend-item__time">{{ formatChatTime(item.createdAt) }}</div>
                    </div>
                    <Button
                        v-if="item.status === 'PENDING'"
                        size="small"
                        :disabled="!!processing[item.requestId]"
                        @click="handle(item.requestId, 'CANCELED')"
                    >
                        {{ processing[item.requestId] ? '撤销中…' : '撤销申请' }}
                    </Button>
                    <Tag v-else :color="statusOf(item).color">{{ statusOf(item).label }}</Tag>
                </div>
            </template>
        </Tabs>
    </div>
</template>

<style lang="less" scoped>
.friend-panel {
    flex: 1;
    min-width: 0;
    padding: 20px 24px;
    overflow-y: auto;
}

.friend-item {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 14px;
    border-radius: var(--r-base);
    background: var(--bg-content);
    border: 2px solid var(--border);
    margin-bottom: 12px;

    &__info {
        flex: 1;
        min-width: 0;
    }

    &__name {
        font-size: 15px;
        font-weight: 800;
        color: var(--text);
    }

    &__num {
        margin-left: 6px;
        font-size: 12px;
        font-weight: 600;
        color: var(--text-secondary);
    }

    &__msg {
        .ellipsis();
        font-size: 13px;
        color: var(--text-body);
        margin-top: 3px;
    }

    &__time {
        font-size: 12px;
        color: var(--text-secondary);
        margin-top: 3px;
    }

    &__actions {
        display: flex;
        gap: 8px;
    }
}
</style>
