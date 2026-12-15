// 仅供桌面适配器内部调用。原样传递二进制请求体，禁止向上层开放任意命令入口。
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { platformError } from '../errors.js';

export async function callNative(command, args, fallbackCode) {
    try {
        return await invoke(command, args);
    } catch (error) {
        throw platformError(error, fallbackCode);
    }
}

export async function listenNative(event, onPayload, options) {
    let active = true;
    try {
        const off = await listen(event, ({ payload }) => {
            if (active) onPayload(payload);
        }, options);
        return async () => {
            if (!active) return;
            active = false;
            // 窗口销毁时原生端可能已先移除监听。
            await off().catch(() => {});
        };
    } catch (error) {
        throw platformError(error);
    }
}

// 一组相关事件要么全部订阅成功，要么释放已注册的部分。
export async function listenAll(handlers, options) {
    const listeners = [];
    const unsubscribe = async () => {
        await Promise.all(listeners.splice(0).map((off) => off()));
    };
    try {
        for (const [event, handler] of Object.entries(handlers)) {
            listeners.push(await listenNative(event, handler, options));
        }
        return unsubscribe;
    } catch (error) {
        await unsubscribe();
        throw error;
    }
}
