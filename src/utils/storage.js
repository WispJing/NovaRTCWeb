// 浏览器存储：登录身份按标签页隔离，偏好设置与记住账号跨标签页共享
// key：authToken / UserInfo / ImSetting / LoginAccount

import { isWindowsTauri } from './platform.js';

const TOKEN_KEY = 'authToken';
const USER_KEY = 'UserInfo';
const SETTING_KEY = 'ImSetting';
const LOGIN_ACCOUNT_KEY = 'LoginAccount';

function readJson(storage, key, fallback = null) {
    try {
        const raw = storage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

// ---- 登录凭据 ----

export function getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
    sessionStorage.setItem(TOKEN_KEY, token || '');
    // 清理旧版本遗留的跨标签页凭据，避免 JWT 继续保存在 localStorage。
    localStorage.removeItem(TOKEN_KEY);
}

// ---- 当前用户 ----

export function getUserInfo() {
    return readJson(sessionStorage, USER_KEY, null);
}

export function setUserInfo(user) {
    if (user) {
        sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
        sessionStorage.removeItem(USER_KEY);
    }
    localStorage.removeItem(USER_KEY);
}

// 退出登录时清理全部凭据
export function clearAuth() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    // 兼容清理旧版本曾写入 localStorage 的凭据。
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
}

// ---- 个人设置（后端暂无设置接口，仅本地生效）----

const DEFAULT_SETTING = {
    sendKey: 'enter', // enter：回车发送；ctrlEnter：Ctrl+Enter 发送
    sound: true, // 新消息声音提醒
    browserNotify: false, // 浏览器桌面通知
    closeToTray: isWindowsTauri(), // Windows 默认隐藏到托盘，已保存设置优先
    theme: 'default',
    fullscreen: false, // 主聊天页默认窗口化（true 为全屏）
    conversationListWidth: 220,
    chatInputHeight: 84,
};

export function getSetting() {
    return { ...DEFAULT_SETTING, ...readJson(localStorage, SETTING_KEY, {}) };
}

export function setSetting(setting) {
    localStorage.setItem(SETTING_KEY, JSON.stringify(setting));
}

// ---- 记住账号 ----

export function getLoginAccount() {
    return localStorage.getItem(LOGIN_ACCOUNT_KEY) || '';
}

export function setLoginAccount(userNum) {
    if (userNum) {
        localStorage.setItem(LOGIN_ACCOUNT_KEY, userNum);
    } else {
        localStorage.removeItem(LOGIN_ACCOUNT_KEY);
    }
}
