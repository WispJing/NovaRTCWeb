<script setup>
// 后台管理占位页：概况/设置/成员/消息监控/群聊/文件管理
// NovaRTC 后台是独立的 /admin 体系，接口暂不对接，保留入口

import { useRouter } from 'vue-router';
import { Button, Card, Title } from 'animal-island-vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import { pendingFeature } from '@/utils/pending.js';

const router = useRouter();

const MENUS = ['概况', '系统设置', '成员管理', '消息监控', '群聊管理', '文件管理'];
</script>

<template>
    <div class="manage-page">
        <div class="manage-page__card">
            <Title size="large" color="app-yellow">后台管理</Title>
            <div class="manage-page__menus">
                <Button
                    v-for="menu in MENUS"
                    :key="menu"
                    size="large"
                    block
                    @click="pendingFeature(`后台-${menu}`)"
                >
                    {{ menu }}
                </Button>
            </div>
            <AiEmpty
                icon="🛠️"
                title="后台功能建设中"
                description="NovaRTC 管理端接口暂未对接，后台管理能力后续补充"
            />
            <Button type="primary" block @click="router.push('/')">← 返回聊天</Button>
        </div>
    </div>
</template>

<style lang="less" scoped>
.manage-page {
    display: flex;
    height: 100%;
    align-items: center;
    justify-content: center;
    background-color: #a8ded2;
    background-image: radial-gradient(rgba(255, 255, 255, 0.35) 6px, transparent 6px);
    background-size: 42px 42px;

    &__card {
        width: 420px;
        padding: 28px;
        display: flex;
        flex-direction: column;
        gap: 16px;
        align-items: stretch;
        background: var(--bg-content);
        border: 3px solid var(--border-strong);
        border-radius: var(--r-lg);
        box-shadow: 0 10px 0 rgba(61, 52, 40, 0.12);
    }

    &__menus {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
    }
}
</style>
