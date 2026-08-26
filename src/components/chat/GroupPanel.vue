<script setup>
// 群右侧面板：群公告 + 群成员
// 后端暂无群公告/群成员接口，保留面板结构并提示待补

import { Button } from 'animal-island-vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import { pendingFeature } from '@/utils/pending.js';

defineProps({
    chat: { type: Object, default: null },
});
</script>

<template>
    <div v-if="chat" class="group-panel">
        <div class="group-panel__section">
            <div class="group-panel__title">
                群公告
                <Button type="text" size="small" class="ai-pending-btn" @click="pendingFeature('群公告设置')">
                    ✏️
                </Button>
            </div>
            <AiEmpty icon="📢" title="暂无公告" description="群公告功能后端待补" />
        </div>

        <div class="group-panel__divider" />

        <div class="group-panel__section group-panel__section--members">
            <div class="group-panel__title">
                群成员
                <span class="group-panel__count">
                    {{ chat.onlineCount || 0 }}/{{ chat.memberCount || 0 }} 在线
                </span>
            </div>
            <AiEmpty
                icon="👥"
                title="成员列表待补"
                description="后端暂未提供群成员接口，建群/邀请/移除等功能后续补充"
            >
                <Button size="small" @click="pendingFeature('邀请群成员')">＋ 邀请成员</Button>
            </AiEmpty>
        </div>
    </div>
</template>

<style lang="less" scoped>
.group-panel {
    display: flex;
    flex-direction: column;
    width: 260px;
    height: 100%;
    background: var(--bg-content);
    border-left: 2px solid var(--border);
    padding: 16px 14px;

    &__section {
        &--members {
            flex: 1;
            min-height: 0;
            overflow-y: auto;
        }
    }

    &__title {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 14px;
        font-weight: 800;
        color: var(--text);
        margin-bottom: 6px;
    }

    &__count {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-secondary);
    }

    &__divider {
        height: 2px;
        background: repeating-linear-gradient(90deg, var(--border) 0 8px, transparent 8px 16px);
        margin: 14px 0;
        opacity: 0.6;
    }
}
</style>
