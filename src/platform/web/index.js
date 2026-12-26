// 朋友圈弹窗独立挂载，不加载桌面插件或聊天数据。
import { createMomentsHost, createMomentsClient } from '../shared/moments.js';
import { socialConfig } from '@/config/social.js';
import { createAudio } from './audio.js';
import { createInbox } from '../shared/inbox.js';
import { openInbox } from './inbox.js';
import { createMediaCache } from './mediaCache.js';
import { createMessageCache } from './messageCache.js';
import { createOutbox } from './outbox.js';

// 导航时断开 opener。公共频道仅用于唤醒，不承载业务数据、资料或私有频道密钥。
function connectPopup(session) {
    return new Promise((resolve, reject) => {
        const { bridge, labels } = socialConfig();
        const hello = new BroadcastChannel(bridge.handshake(session));
        let parent;
        const timer = setTimeout(() => {
            dispose();
            reject(new Error(labels.noHost));
        }, bridge.connectTimeout);
        function dispose() {
            clearTimeout(timer);
            hello.close();
            window.removeEventListener('message', receive);
        }
        function receive({ source, origin, data }) {
            if (!source || source === window || origin !== location.origin || data?.session !== session) return;
            if (data.type === bridge.hello) {
                parent = source;
                source.postMessage({ type: bridge.popupReady, session }, location.origin);
            } else if (data.type === bridge.key && source === parent && bridge.keyPattern.test(data.key)) {
                dispose();
                resolve(createMomentsClient(data.key));
            }
        }
        window.addEventListener('message', receive);
        hello.postMessage(bridge.ready);
    });
}

export async function createAdapter() {
    const { bridge, labels } = socialConfig();
    const session = new URLSearchParams(location.search).get(bridge.role);
    if (session && bridge.keyPattern.test(session)) {
        return { role: bridge.role, moments: await connectPopup(session) };
    }
    let popup;
    let cleanup;
    return {
        moments: createMomentsHost((id, close, key) => {
            if (close || !popup || popup.closed) {
                cleanup?.();
                cleanup = null;
                popup?.close();
                popup = null;
                if (close) return;
                const width = Math.min(520, screen.availWidth);
                const height = Math.min(780, screen.availHeight);
                const left = window.screenX + Math.max(0, window.outerWidth - width - 32);
                const child = window.open('about:blank', '_blank', `popup,width=${width},height=${height},left=${left},top=${window.screenY + 24}`);
                if (!child) throw new Error(labels.blocked);
                let hello;
                const query = `?${bridge.role}=${id}`;
                function receive({ origin, source, data }) {
                    if (origin !== location.origin || source !== child || data?.type !== bridge.popupReady || data.session !== id) return;
                    if (child.location.pathname !== location.pathname || child.location.search !== query) return;
                    child.postMessage({ type: bridge.key, session: id, key }, location.origin);
                }
                function release() {
                    hello?.close();
                    window.removeEventListener('message', receive);
                }
                try {
                    // window.open 会复制主窗会话。空白页隔离成功前不得注册握手或加载应用。
                    child.opener = null;
                    child.sessionStorage.clear();
                    if (child.opener || child.sessionStorage.length) throw new Error(labels.openFailed);
                    hello = new BroadcastChannel(bridge.handshake(id));
                    hello.onmessage = () => child.postMessage({ type: bridge.hello, session: id }, location.origin);
                    window.addEventListener('message', receive);
                    child.location.replace(`${location.origin}${location.pathname}${query}`);
                    cleanup = release;
                    popup = child;
                } catch (error) {
                    release();
                    child.close();
                    throw error;
                }
            }
            popup.focus();
        }),
        role: 'main', audio: createAudio(), messageCache: createMessageCache(),
        mediaCache: createMediaCache(),
        inbox: createInbox(openInbox), outbox: createOutbox(),
    };
}
