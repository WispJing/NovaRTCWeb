// 截图覆盖层和消息管理窗口使用独立 Vue 根节点，不初始化主路由、登录态或聊天连接。
import { createApp, nextTick } from 'vue';
import { createPinia } from 'pinia';

// animal-island-vue 官方要求：入口统一引入一次样式（含字体）
import 'animal-island-vue/style';
import './styles/main.less';

async function bootstrap() {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('messageManager');
    if ('__TAURI_INTERNALS__' in window && sessionId && /^[a-f0-9]{32}$/.test(sessionId)) {
        const [{ default: MessageManagerWindow }, { invoke }] = await Promise.all([
            import('./views/MessageManagerWindow.vue'),
            import('@tauri-apps/api/core'),
        ]);
        createApp(MessageManagerWindow, { sessionId }).mount('#app');
        // 隐藏的 WebView 可能不会执行 requestAnimationFrame；等待 Vue 提交首屏即可显示。
        await nextTick();
        await invoke('show_message_manager', { sessionId });
        return;
    }
    if (params.get('screenshot') === '1') {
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
