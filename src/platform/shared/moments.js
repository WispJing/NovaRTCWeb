// 频道密钥只通过宿主校验后的窗口交付，与地址栏中的窗口标识分离。
import { socialConfig } from '@/config/social.js';

export function momentsKey() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
}

export function createMomentsHost(control) {
    const { bridge, limits, labels } = socialConfig();
    let channel;
    let session;
    let key;
    let profile;
    let handler;
    let subscribe;
    let connection;

    function publish(message) {
        if (connection) channel?.postMessage({ ...message, connection });
    }

    async function receive({ data, target }) {
        if (channel !== target || !data || typeof data.connection !== 'string') return;
        if (data.type === bridge.ready) {
            connection = data.connection;
            publish({ type: bridge.profile, user: profile });
            return;
        }
        if (data.connection !== connection) return;
        if (data.type === bridge.bye) {
            connection = null;
            subscribe?.([]);
        }
        if (data.type === bridge.watch && Array.isArray(data.ids) && data.ids.length <= limits.subscriptions
            && data.ids.every(id => typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id))) subscribe?.(data.ids);
        if (data.type !== bridge.request || !handler || !Number.isSafeInteger(data.id)) return;
        const result = { type: bridge.response, id: data.id };
        try {
            result.value = await handler(data.action, data.payload);
        } catch (error) {
            // 绝不能把包含 Authorization 的 AxiosError、请求配置或响应头传到子窗口。
            result.error = { code: error.response?.status ?? error.code, message: error.message || labels.failed };
        }
        if (channel === target && data.connection === connection) publish(result);
    }

    function dispose() {
        if (!channel) return;
        window.removeEventListener('pagehide', dispose);
        publish({ type: bridge.close });
        channel.close();
        channel = null;
        connection = null;
        profile = null;
        handler = null;
        subscribe?.([]);
        subscribe = null;
        Promise.resolve(control(session, true, key)).catch(() => {});
    }
    async function open(user, onRequest, onSubscribe) {
        profile = { id: user.id, name: user.name, avatar: user.avatar };
        handler = onRequest;
        subscribe = onSubscribe;
        if (!channel) {
            session = momentsKey();
            key = momentsKey();
            channel = new BroadcastChannel(bridge.channel(key));
            channel.onmessage = receive;
            window.addEventListener('pagehide', dispose);
        }
        await control(session, false, key);
        publish({ type: bridge.profile, user: profile });
    }
    return { open, dispose, publish, connected: () => !!connection };
}

export function createMomentsClient(key) {
    const { bridge, api, labels } = socialConfig();
    let channel;
    let sequence = 0;
    const connection = momentsKey();
    const pending = new Map();
    function settle(id, value, error) {
        const entry = pending.get(id);
        if (!entry) return;
        clearTimeout(entry.timer);
        pending.delete(id);
        if (error) entry.reject(Object.assign(new Error(error.message), { code: error.code }));
        else entry.resolve(value);
    }
    function disconnect() {
        window.removeEventListener('pagehide', disconnect);
        channel?.postMessage({ type: bridge.bye, connection });
        channel?.close();
        channel = null;
        for (const id of pending.keys()) settle(id, null, { message: labels.closed });
    }
    return {
        connect(receive) {
            disconnect();
            channel = new BroadcastChannel(bridge.channel(key));
            channel.onmessage = ({ data }) => {
                if (data?.connection !== connection) return;
                if (data.type === bridge.response) settle(data.id, data.value, data.error);
                else receive(data);
            };
            window.addEventListener('pagehide', disconnect);
            channel.postMessage({ type: bridge.ready, connection });
            return disconnect;
        },
        watchPosts(ids) {
            channel?.postMessage({ type: bridge.watch, connection, ids });
        },
        request(action, payload = {}) {
            if (!channel) return Promise.reject(new Error(labels.reopen));
            return new Promise((resolve, reject) => {
                const id = ++sequence;
                const timer = setTimeout(() => settle(id, null, { message: labels.timeout }), action === api.upload ? bridge.uploadTimeout : bridge.requestTimeout);
                pending.set(id, { resolve, reject, timer });
                try {
                    // Vue 代理不能直接跨窗复制；只有上传允许传 File，其余请求一律普通 JSON。
                    const body = action === api.upload ? payload : JSON.parse(JSON.stringify(payload));
                    channel.postMessage({ type: bridge.request, connection, id, action, payload: body });
                } catch (error) {
                    settle(id, null, error);
                }
            });
        },
    };
}
