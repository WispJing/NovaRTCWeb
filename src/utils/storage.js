// localStorage 持久化
// key：authToken / UserInfo / LoginAccount

const TOKEN_KEY = 'authToken';
const USER_KEY = 'UserInfo';
const SETTING_KEY = 'ImSetting';
const LOGIN_ACCOUNT_KEY = 'LoginAccount';

function readJson(key, fallback = null) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

// ---- 登录凭据 ----

export function getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token || '');
}

// ---- 当前用户 ----

export function getUserInfo() {
    return readJson(USER_KEY, null);
}

export function setUserInfo(user) {
    if (user) {
        localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
        localStorage.removeItem(USER_KEY);
    }
}

// 退出登录时清理全部凭据
export function clearAuth() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
}

// ---- 个人设置（后端暂无设置接口，仅本地生效）----

const DEFAULT_SETTING = {
    sendKey: 'enter', // enter：回车发送；ctrlEnter：Ctrl+Enter 发送
    sound: true, // 新消息声音提醒
    browserNotify: false, // 浏览器桌面通知
    theme: 'default',
    fullscreen: false, // 主聊天页默认窗口化（true 为全屏）
};

export function getSetting() {
    return { ...DEFAULT_SETTING, ...readJson(SETTING_KEY, {}) };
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
