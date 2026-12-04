// 主窗口与截图覆盖层使用独立 Vue 根节点，覆盖层不初始化路由、登录态或聊天连接。
import { createApp } from 'vue';
import { createPinia } from 'pinia';

// animal-island-vue 官方要求：入口统一引入一次样式（含字体）
import 'animal-island-vue/style';
import './styles/main.less';

async function bootstrap() {
    if (new URLSearchParams(window.location.search).get('screenshot') === '1') {
        const { default: ScreenshotOverlay } = await import('./views/ScreenshotOverlay.vue');
        createApp(ScreenshotOverlay).mount('#app');
        return;
    }
    const [{ default: App }, { default: router }] = await Promise.all([
        import('./App.vue'),
        import('./router'),
    ]);
    const app = createApp(App);
    app.use(createPinia());
    app.use(router);
    app.mount('#app');
}

bootstrap();
