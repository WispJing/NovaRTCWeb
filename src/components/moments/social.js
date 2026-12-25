// 子窗只经过主窗的白名单代理，既不读取登录态，也不自行拼接鉴权 URL。
import { Notification } from 'animal-island-vue';
import { getPlatform } from '@/platform/index.js';
import { socialConfig } from '@/config/social.js';

export function request(path, body = {}) {
    return getPlatform().moments.request(path, body);
}

export function showError(error, fallback = socialConfig().labels.failed) {
    Notification.error({ message: error?.message || fallback, position: socialConfig().toastPosition });
}

// 游标页可能与推送刷新重叠，保留原位置，用新记录更新已有对象。
export function mergeItems(previous, incoming, key = item => item.id) {
    const rows = new Map(previous.map(item => [key(item), item]));
    for (const item of incoming) rows.set(key(item), item);
    return [...rows.values()];
}
