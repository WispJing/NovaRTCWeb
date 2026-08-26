import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

// 开发代理：/api → NovaRTC 后端（默认 :7000）
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    return {
        plugins: [vue()],
        resolve: {
            alias: {
                '@': fileURLToPath(new URL('./src', import.meta.url)),
            },
        },
        css: {
            preprocessorOptions: {
                less: {
                    // 全局 mixin 注入（.ellipsis 等）
                    additionalData: `@import "${fileURLToPath(new URL('./src/styles/mixins.less', import.meta.url)).replace(/\\/g, '/')}";`,
                },
            },
        },
        server: {
            host: '0.0.0.0',
            port: 3000,
            proxy: {
                '/api': {
                    target: env.VITE_API_PROXY || 'http://localhost:7000',
                    changeOrigin: true,
                },
            },
        },
        build: {
            chunkSizeWarningLimit: 1500,
        },
    };
});
