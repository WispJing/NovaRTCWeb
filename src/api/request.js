// axios 封装：对接 NovaRTC 后端
// - JSON 请求（后端 @RequestBody）
// - Authorization 头携带裸 JWT（后端无 Bearer 前缀约定）
// - 统一响应 {code, msg, data}：code===0 成功，401 登录失效

import axios from 'axios';
import { Notification } from 'animal-island-vue';
import { getToken } from '@/utils/storage';
import { useUserStore } from '@/stores/user.js';

const request = axios.create({
    // Web 部署走同域 /api；Tauri 桌面端通过 VITE_API_BASE 注入绝对地址
    baseURL: import.meta.env.VITE_API_BASE || '/api',
    timeout: 30000,
    headers: {
        'Content-Type': 'application/json',
    },
});

request.interceptors.request.use((config) => {
    const token = getToken();
    if (token) {
        config.headers.Authorization = token;
    }
    return config;
});

// 登录失效提示节流，避免并发请求重复弹窗
let authFailNotified = false;

function handleAuthFail() {
    useUserStore().forceLogout();
    if (!authFailNotified) {
        authFailNotified = true;
        Notification.error({
            message: '登录已失效',
            description: '请重新登录',
            position: 'topRight',
            onClose: () => {
                authFailNotified = false;
            },
        });
        setTimeout(() => {
            authFailNotified = false;
        }, 3000);
    }
    // 不直接引用 router，避免与 api 层循环依赖
    window.location.hash = '#/login';
}

request.interceptors.response.use(
    (response) => {
        // 旧账号的在途请求不能覆盖新账号状态，也不能触发新账号退出。
        const requestToken = response.config.headers?.Authorization;
        if (requestToken && requestToken !== getToken()) {
            return Promise.reject(new Error('登录状态已变更'));
        }
        const result = response.data;
        // 后端统一包装为 {code, msg, data}
        if (result && typeof result === 'object' && 'code' in result) {
            if (result.code === 0) {
                return result.data;
            }
            if (result.code === 401) {
                handleAuthFail();
                return Promise.reject(new Error(result.msg || '未登录'));
            }
            if (!response.config.silent) Notification.error({
                message: '操作失败',
                description: result.msg || '请求异常',
                position: 'topRight',
            });
            const error = new Error(result.msg || '请求异常');
            error.code = result.code;
            return Promise.reject(error);
        }
        return result;
    },
    (error) => {
        const requestToken = error.config?.headers?.Authorization;
        if (requestToken && requestToken !== getToken()) {
            return Promise.reject(error);
        }
        if (error.response && error.response.status === 401) {
            handleAuthFail();
        } else if (!error.config?.silent) {
            Notification.error({
                message: '网络异常',
                description: error.response ? `HTTP ${error.response.status}` : '无法连接服务器',
                position: 'topRight',
            });
        }
        return Promise.reject(error);
    }
);

export default request;
