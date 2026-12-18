// 当前登录用户状态

import { defineStore } from 'pinia';
import * as authApi from '@/api/auth.js';
import { getPlatform } from '@/platform/index.js';
import { useChatStore } from '@/stores/chat.js';
import { useContactStore } from '@/stores/contact.js';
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
            // 服务端按 clientType 互踢；桌面主窗与浏览器必须使用不同登录槽位。
            const clientType = getPlatform().capabilities.nativeWindow ? 'DESKTOP' : 'WEB';
            const data = await authApi.login({ userNum, password, clientType });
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

        // 登出：后端注销失败也必须清理本地状态
        async logout() {
            try {
                await authApi.logout();
            } catch {
                // 登出接口失败不影响本地退出
            }
            this.forceLogout();
        },

        // 统一清理凭据、连接与账号相关内存状态
        forceLogout() {
            this.token = '';
            this.userInfo = null;
            clearAuth();
            useChatStore().reset();
            useContactStore().$reset();
        },
    },
});
