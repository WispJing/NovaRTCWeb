// 当前登录用户状态

import { defineStore } from 'pinia';
import * as authApi from '@/api/auth.js';
import {
    getToken,
    setToken,
    getUserInfo,
    setUserInfo,
    clearAuth,
    setLoginAccount,
} from '@/utils/storage.js';

export const useUserStore = defineStore('user', {
    state: () => ({
        token: getToken(),
        userInfo: getUserInfo(),
    }),

    getters: {
        isLoggedIn: (state) => !!state.token,
        userId: (state) => (state.userInfo ? state.userInfo.userId : ''),
    },

    actions: {
        // 登录：{userNum, password}，remember 记住账号
        async login({ userNum, password, remember }) {
            const data = await authApi.login({ userNum, password, clientType: 'WEB' });
            this.token = data.token;
            this.userInfo = {
                userId: data.userId,
                userNum: data.userNum,
                username: data.username,
                email: data.email,
                avatarUrl: data.avatarUrl,
            };
            setToken(data.token);
            setUserInfo(this.userInfo);
            setLoginAccount(remember ? userNum : '');
        },

        async register(form) {
            await authApi.register(form);
        },

        // 登出：后端注销 + 清理本地凭据（WS 由 chat store 负责断开）
        async logout() {
            try {
                await authApi.logout();
            } catch {
                // 登出接口失败不影响本地退出
            }
            this.token = '';
            this.userInfo = null;
            clearAuth();
        },

        // token 失效（WS 认证失败）时强制清理
        forceLogout() {
            this.token = '';
            this.userInfo = null;
            clearAuth();
        },
    },
});
