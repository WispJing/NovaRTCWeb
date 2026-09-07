<script setup>
// 单聊好友资料卡：展示会话已有的头像、在线状态和最近消息时间
// 不请求或编辑后端资料，避免将会话摘要误表现为可修改的个人信息

import { computed } from 'vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import { formatChatTime } from '@/utils/time.js';

const props = defineProps({
    name: { type: String, default: '' },
    avatarUrl: { type: String, default: '' },
    online: { type: Boolean, default: false },
    userNum: { type: String, default: '' },
    lastMessageTime: { type: [String, Number, Date], default: '' },
});

const activityText = computed(() => {
    if (props.online) return '正在使用 NovaRTC IM';
    const time = formatChatTime(props.lastMessageTime);
    return time ? `最近消息：${time}` : '当前不在线';
});
</script>

<template>
    <section class="ai-friend-status-card" :class="{ 'ai-friend-status-card--online': online }">
        <span class="ai-friend-status-card__leaf" aria-hidden="true" />

        <div class="ai-friend-status-card__profile">
            <AiAvatar :name="name" :src="avatarUrl" :size="76" :online="online" />
            <div class="ai-friend-status-card__identity">
                <h2 class="ai-friend-status-card__name">{{ name || '好友' }}</h2>
                <p v-if="userNum" class="ai-friend-status-card__num">编号：{{ userNum }}</p>
            </div>
        </div>

        <div class="ai-friend-status-card__status">
            <span class="ai-friend-status-card__status-dot" aria-hidden="true" />
            <span>{{ online ? '在线' : '离线' }}</span>
        </div>

        <p class="ai-friend-status-card__activity">{{ activityText }}</p>
    </section>
</template>

<style lang="less" scoped>
.ai-friend-status-card {
    position: relative;
    overflow: hidden;
    padding: 24px;
    border: 2px solid var(--border);
    border-radius: var(--r-lg);
    background:
        radial-gradient(circle, rgba(247, 195, 28, 0.14) 1.5px, transparent 2px) 0 0 / 16px 16px,
        var(--bg-content);

    &--online {
        background:
            radial-gradient(circle, rgba(130, 213, 187, 0.2) 1.5px, transparent 2px) 0 0 / 16px 16px,
            var(--bg-content);
    }

    &__leaf {
        position: absolute;
        top: -25px;
        right: -20px;
        width: 88px;
        height: 88px;
        border-radius: 70% 20% 70% 20%;
        background: rgba(130, 213, 187, 0.3);
        transform: rotate(26deg);
    }

    &__profile {
        position: relative;
        display: flex;
        gap: 16px;
        align-items: center;
    }

    &__identity {
        min-width: 0;
    }

    &__name {
        margin: 0;
        overflow: hidden;
        color: var(--text);
        font-size: 20px;
        font-weight: 900;
        letter-spacing: 0.02em;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &__num {
        margin: 5px 0 0;
        color: var(--text-secondary);
        font-size: 12px;
        font-weight: 700;
    }

    &__status {
        display: inline-flex;
        gap: 6px;
        align-items: center;
        margin-top: 24px;
        padding: 6px 11px;
        border-radius: var(--r-pill);
        color: var(--text-body);
        font-size: 12px;
        font-weight: 800;
        background: rgba(255, 255, 255, 0.42);
    }

    &__status-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: var(--text-disabled);
    }

    &--online &__status-dot {
        background: var(--success);
    }

    &__activity {
        margin: 14px 0 0;
        padding: 11px 13px;
        border: 1.5px dashed var(--border);
        border-radius: var(--r-sm);
        color: var(--text-secondary);
        font-size: 13px;
        font-weight: 600;
        line-height: 1.5;
        background: rgba(255, 255, 255, 0.3);
    }
}
</style>
