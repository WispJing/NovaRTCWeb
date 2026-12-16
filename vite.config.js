import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { writeWebVersion } from './scripts/web-assets.mjs';

// Vite 开发和预览代理：/api → REST，/ws → Netty IM
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    return {
        plugins: [
            vue(),
            mode === 'tauri' && {
                name: 'novartc-web-version',
                apply: 'build',
                // public 直接复制到输出目录，不在 Rollup 的 bundle 中。
                writeBundle({ dir }) {
                    return writeWebVersion(dir, env.NOVARTC_WEB_RELEASE_ID);
                },
            },
        ],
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
            watch: {
                // Rust 编译期间会锁定 target 中的文件，前端无需监听 Tauri 目录。
                ignored: ['**/src-tauri/**'],
            },
            proxy: {
                '/api': {
                    target: env.VITE_API_PROXY || 'http://localhost:7000',
                    changeOrigin: true,
                },
                '^/ws(?:\\?|$)': {
                    target: env.VITE_WS_PROXY || 'ws://localhost:9688',
                    ws: true,
                    changeOrigin: true,
                },
            },
        },
        build: {
            chunkSizeWarningLimit: 1500,
        },
    };
});
