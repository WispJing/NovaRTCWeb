<script setup>
import { NotificationContainer } from 'animal-island-vue';
</script>

<template>
    <!-- NotificationContainer 全局挂载一次，Notification 命令式提示依赖它 -->
    <NotificationContainer />
    <router-view />
</template>
