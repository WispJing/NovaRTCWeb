// 子窗口使用独立 Vue 根节点，不初始化主路由、登录态或聊天连接。
import { createApp, nextTick } from 'vue';
import { createPinia } from 'pinia';
import { initPlatform } from '@/platform/index.js';

// animal-island-vue 官方要求：入口统一引入一次样式（含字体）
import 'animal-island-vue/style';
import './styles/main.less';

async function bootstrap() {
    const platform = await initPlatform();
    if (platform.role === 'moments') {
        const { socialConfig } = await import('./config/social.js');
        document.title = socialConfig().labels.sideMenu;
        const { default: Moments } = await import('./views/Moments.vue');
        createApp(Moments).mount('#app');
        return;
    }
    if (platform.role === 'image-viewer') {
        const { default: ImageViewerWindow } = await import('./views/ImageViewerWindow.vue');
        createApp(ImageViewerWindow).mount('#app');
        return;
    }
    if (platform.role === 'message-manager') {
        const { default: MessageManagerWindow } = await import('./views/MessageManagerWindow.vue');
        createApp(MessageManagerWindow).mount('#app');
        // 隐藏的 WebView 可能不会执行 requestAnimationFrame；等待 Vue 提交首屏即可显示。
        await nextTick();
        await platform.messageWindow.show();
        return;
    }
    if (platform.role === 'screenshot') {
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
    // 先解析登录重定向和懒加载路由，避免把只有标题栏的主窗口当成试用成功。
    if (platform.capabilities.webUpdate) await router.isReady();
    app.mount('#app');
}

bootstrap().catch((error) => {
    // 桌面适配器失效时不能降级为缺少窗口控制的普通网页。
    console.error('[启动] 应用初始化失败', error?.code || error?.name);
    document.getElementById('app').textContent = 'NovaRTC 启动失败，请重新打开应用或检查客户端版本。';
});
