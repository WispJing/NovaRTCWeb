// 新消息提醒：声音 + 浏览器通知

import notifySound from '@/assets/voice/notify.wav';

let audio = null;

export function playNotifySound() {
    try {
        if (!audio) {
            audio = new Audio(notifySound);
        }
        audio.currentTime = 0;
        audio.play().catch(() => {
            // 浏览器自动播放策略拦截时忽略
        });
    } catch {
        // 音频不可用时静默
    }
}

export function showBrowserNotification({ title, body }) {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
        return;
    }
    try {
        const notice = new Notification(title, { body });
        notice.onclick = () => {
            window.focus();
            notice.close();
        };
    } catch {
        // 部分浏览器（如移动端）不支持构造函数式通知
    }
}

// 请求浏览器通知权限，返回是否允许
export async function requestNotifyPermission() {
    if (typeof Notification === 'undefined') {
        return false;
    }
    if (Notification.permission === 'granted') {
        return true;
    }
    if (Notification.permission === 'denied') {
        return false;
    }
    const result = await Notification.requestPermission();
    return result === 'granted';
}
