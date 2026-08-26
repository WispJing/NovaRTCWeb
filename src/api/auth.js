// 认证相关接口（后端 LoginController，/api 前缀）

import request from './request';

// 登录：{userNum, password, clientType?} → {userId, userNum, username, email, avatarUrl, token}
export function login(data) {
    return request.post('/login', data);
}

// 注册：{userNum, username, password, email}
export function register(data) {
    return request.post('/register', data);
}

// 登出
export function logout() {
    return request.post('/logout', {});
}
