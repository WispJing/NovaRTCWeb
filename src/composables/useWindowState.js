// 每个 WebView 共享一份最大化状态；只有聊天主页传入设置，子窗无需 Pinia。
import { onBeforeUnmount, ref, watch } from 'vue';
import { getPlatform } from '@/platform/index.js';

let shared;

export function useWindowState(settingStore) {
    if (!shared) {
        const maximized = ref(null);
        const listener = getPlatform().window.onMaximizedChange((value) => {
            maximized.value = value;
        }).catch((error) => console.warn('[Window] 无法监听最大化状态', error));
        shared = { maximized, listener, users: 0 };
    }

    const state = shared;
    state.users += 1;
    onBeforeUnmount(() => {
        state.users -= 1;
        if (state.users) return;
        shared = null;
        // 卸载可能早于原生监听注册完成，仍须等待并释放它。
        state.listener.then((stop) => stop?.()).catch((error) => console.warn('[Window] 释放缩放监听失败', error));
    });

    if (settingStore) {
        watch(state.maximized, (fullscreen) => {
            if (fullscreen === null || fullscreen === settingStore.fullscreen) return;
            try {
                settingStore.update({ fullscreen });
            } catch (error) {
                // 本地偏好写入失败不能阻止主页挂载或影响标题栏控制。
                console.warn('[Window] 保存布局设置失败', error);
            }
        }, { immediate: true });
    }
    return state.maximized;
}
