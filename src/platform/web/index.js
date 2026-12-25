// 朋友圈弹窗独立挂载，不加载桌面插件或聊天数据。
import { createMomentsHost, createMomentsClient } from '../shared/moments.js';
import { createAudio } from './audio.js';
import { createInbox } from '../shared/inbox.js';
import { openInbox } from './inbox.js';
import { createMediaCache } from './mediaCache.js';
import { createMessageCache } from './messageCache.js';
import { createOutbox } from './outbox.js';

// 导航时断开 opener。公共频道仅用于唤醒，不承载业务数据、资料或私有频道密钥。
function connectPopup(session) {
    return new Promise((resolve, reject) => {
        const hello = new BroadcastChannel(`moments-ready-${session}`);
        let parent;
        const timer = setTimeout(() => {
            dispose();
            reject(new Error('未连接到主窗口'));
        }, 8000);
        function dispose() {
            clearTimeout(timer);
            hello.close();
            window.removeEventListener('message', receive);
        }
        function receive({ source, origin, data }) {
            if (!source || source === window || origin !== location.origin || data?.session !== session) return;
            if (data.type === 'moments:hello') {
                parent = source;
                source.postMessage({ type: 'moments:ready', session }, location.origin);
            } else if (data.type === 'moments:key' && source === parent && /^[a-f0-9]{32}$/.test(data.key)) {
                dispose();
                resolve(createMomentsClient(data.key));
            }
        }
        window.addEventListener('message', receive);
        hello.postMessage('ready');
    });
}

export async function createAdapter() {
    const session = new URLSearchParams(location.search).get('moments');
    if (session && /^[a-f0-9]{32}$/.test(session)) {
        return { role: 'moments', moments: await connectPopup(session) };
    }
    let popup;
    let cleanup;
    return {
        moments: createMomentsHost((id, close, key) => {
            if (close) {
                cleanup?.();
                popup?.close();
                popup = null;
                return;
            }
            if (!popup || popup.closed) {
                cleanup?.();
                const width = Math.min(520, screen.availWidth);
                const height = Math.min(780, screen.availHeight);
                const left = window.screenX + Math.max(0, window.outerWidth - width - 32);
                popup = window.open('about:blank', '_blank', `popup,width=${width},height=${height},left=${left},top=${window.screenY + 24}`);
                if (!popup) throw new Error('弹窗被拦截');
                const hello = new BroadcastChannel(`moments-ready-${id}`);
                hello.onmessage = () => popup?.postMessage({ type: 'moments:hello', session: id }, location.origin);
                function receive({ origin, source, data }) {
                    if (origin !== location.origin || source !== popup || data?.type !== 'moments:ready' || data.session !== id) return;
                    if (popup.location.pathname !== location.pathname || popup.location.search !== `?moments=${id}`) return;
                    popup.postMessage({ type: 'moments:key', session: id, key }, location.origin);
                }
                window.addEventListener('message', receive);
                cleanup = () => {
                    hello.close();
                    window.removeEventListener('message', receive);
                };
                // 清除浏览器为新标签页复制的会话，再加载独立入口。
                popup.sessionStorage.clear();
                popup.opener = null;
                popup.location.replace(`${location.pathname}?moments=${id}`);
            }
            popup.focus();
        }),
        role: 'main', audio: createAudio(), messageCache: createMessageCache(),
        mediaCache: createMediaCache(),
        inbox: createInbox(openInbox), outbox: createOutbox(),
    };
}
