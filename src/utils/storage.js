// 浏览器存储：登录身份按标签页隔离，偏好设置与记住账号跨标签页共享
// key：authToken / UserInfo / ImSetting / LoginAccount

import { getPlatform } from '@/platform/index.js';

// 延迟访问浏览器存储，避免导入模块时触发存储权限异常。
function storageEntry(getStorage, key) {
    return {
        read: () => getStorage().getItem(key),
        write: (value) => getStorage().setItem(key, value),
        remove: () => getStorage().removeItem(key),
        removeLegacy: () => localStorage.removeItem(key),
    };
}

const tokenEntry = storageEntry(() => sessionStorage, 'authToken');
const userEntry = storageEntry(() => sessionStorage, 'UserInfo');
const settingEntry = storageEntry(() => localStorage, 'ImSetting');
const accountEntry = storageEntry(() => localStorage, 'LoginAccount');

function readJson(entry, fallback = null) {
    try {
        const raw = entry.read();
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

// ---- 登录凭据 ----

export function getToken() {
    return tokenEntry.read() || '';
}

export function setToken(token) {
    tokenEntry.write(token || '');
    // 清理旧版本遗留的跨标签页凭据，避免 JWT 继续保存在 localStorage。
    tokenEntry.removeLegacy();
}

// ---- 当前用户 ----

export function getUserInfo() {
    return readJson(userEntry);
}

export function setUserInfo(user) {
    if (user) {
        userEntry.write(JSON.stringify(user));
    } else {
        userEntry.remove();
    }
    userEntry.removeLegacy();
}

// 退出登录时清理全部凭据
export function clearAuth() {
    tokenEntry.remove();
    userEntry.remove();
    // 兼容清理旧版本曾写入 localStorage 的凭据。
    tokenEntry.removeLegacy();
    userEntry.removeLegacy();
}

// ---- 个人设置（后端暂无设置接口，仅本地生效）----

export function getSetting() {
    return {
        sendKey: 'enter', // enter：回车发送；ctrlEnter：Ctrl+Enter 发送
        sound: true,
        browserNotify: false,
        closeToTray: getPlatform().capabilities.tray, // 有托盘能力的主窗默认隐藏到托盘，已保存设置优先
        theme: 'default',
        fullscreen: false,
        conversationListWidth: 220,
        chatInputHeight: 84,
        ...readJson(settingEntry, {}),
    };
}

export function setSetting(setting) {
    settingEntry.write(JSON.stringify(setting));
}

// ---- 记住账号 ----

export function getLoginAccount() {
    return accountEntry.read() || '';
}

export function setLoginAccount(userNum) {
    if (userNum) {
        accountEntry.write(userNum);
    } else {
        accountEntry.remove();
    }
}
