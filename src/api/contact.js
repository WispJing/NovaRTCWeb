// 联系人 / 好友接口（后端 ContactController，/api/contact）

import request from './request.js';
import { socialConfig } from '@/config/social.js';

// 双向解除好友关系：只传目标 ID，当前用户由服务端登录态确定。
export function removeFriend(targetUserId) {
    return request.post(socialConfig().friendship.remove, { targetUserId });
}

// 联系人列表 → [{userId, userNum, username, avatarUrl, online}]
export function listContacts() {
    return request.post('/contact/list');
}

// 发起（或复用）单聊会话：{targetUserId} → ChatInfoVO
export function startChat(targetUserId) {
    return request.post('/contact/start', { targetUserId });
}

// 好友申请列表 → [FriendRequestVO]
export function listFriendRequests() {
    return request.post('/contact/request/list');
}

// 发送好友申请：{targetUserNum, requestMsg}（按用户编号查找目标）
export function sendFriendRequest(targetUserNum, requestMsg) {
    return request.post('/contact/request/send', { targetUserNum, requestMsg });
}

// 处理好友申请：{requestId, status}，status: ACCEPTED / REJECTED / CANCELED
export function handleFriendRequest(requestId, status) {
    return request.post('/contact/request/handle', { requestId, status });
}
