<script setup>
// 404 页（可携带 msg 提示，如系统关闭）

import { useRoute, useRouter } from 'vue-router';
import { Button } from 'animal-island-vue';

const route = useRoute();
const router = useRouter();

const msg = route.query.msg || '页面不存在，去别处逛逛吧';
</script>

<template>
    <div class="notfound-page">
        <div class="notfound-page__code">404</div>
        <div class="notfound-page__msg">{{ msg }}</div>
        <Button type="primary" @click="router.push('/')">回到聊天页</Button>
    </div>
</template>

<style lang="less" scoped>
.notfound-page {
    display: flex;
    flex-direction: column;
    height: 100%;
    align-items: center;
    justify-content: center;
    gap: 14px;
    background-color: #a8ded2;
    background-image: radial-gradient(rgba(255, 255, 255, 0.35) 6px, transparent 6px);
    background-size: 42px 42px;

    &__code {
        font-size: 96px;
        font-weight: 900;
        color: var(--text);
        text-shadow: 0 4px 0 rgba(255, 255, 255, 0.6);
    }

    &__msg {
        font-size: 15px;
        color: var(--text-body);
    }
}
</style>
