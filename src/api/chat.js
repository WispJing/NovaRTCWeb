// 会话 / 消息接口（后端 ChatController，/api/chat）

import axios from 'axios';
import request from './request';

// {confirmed, unknown, ackMillis, syncOk, syncFailed} → 忽略响应。固定原会话令牌，不走弹窗和 401 登出拦截器。
export async function reportReliability(data, token) {
    await axios.post('/chat/reliability', data, {
        baseURL: request.defaults.baseURL,
        headers: { Authorization: token },
        timeout: 5000,
    });
}

// 会话列表 → [ChatInfoVO]
export function listChats(silent = false) {
    return request.post('/chat/list', undefined, { silent });
}

// 核对本人同一会话的 1~100 个客户端 ID → [{clientMessageId, status, messageId?, chatSeq?}]。
export function getMessageStatuses(chatId, clientMessageIds) {
    return request.post('/chat/message/status', { chatId, clientMessageIds }, { silent: true });
}

// 单聊收件提交后按设备确认同一会话的 1～100 个消息 ID；返回 true 才出队。
export function confirmDelivery(chatId, messageIds, deviceId) {
    return request.post('/chat/delivery', { chatId, messageIds, deviceId }, { silent: true });
}

// 保存当前账号的会话免打扰：{chatId, muted} → 实际保存的布尔值。
export function setChatMuted(chatId, muted) {
    return request.post('/chat/mute', { chatId, muted });
}

// 保存当前账号的会话置顶：{chatId, pinned} → 实际保存的布尔值。
export function setChatPinned(chatId, pinned) {
    return request.post('/chat/pin', { chatId, pinned });
}

// 历史消息：{chatId, beforeChatSeq?, limit 1~100} → {chatId, nextBeforeChatSeq, hasMore, records}
export function getHistory(chatId, beforeChatSeq, limit = 20) {
    const data = { chatId, limit };
    if (beforeChatSeq) {
        data.beforeChatSeq = beforeChatSeq;
    }
    return request.post('/chat/history', data);
}

// 无已读副作用的历史快照，仅用于后台消息补偿；旧服务端不支持时不可回退到 history。
export function getHistorySnapshot(chatId, beforeChatSeq, limit = 100, silent = false) {
    const data = { chatId, limit };
    if (beforeChatSeq) data.beforeChatSeq = beforeChatSeq;
    return request.post('/chat/history/snapshot', data, { silent });
}

// 无标读副作用。正向尾页可核对 prefixCount；已知 ID 仅返回序号和状态。
export function syncHistory({ chatId, beforeChatSeq, afterChatSeq, limit, knownMessageIds, verifyPrefix }, silent = false) {
    return request.post('/chat/history/sync', {
        chatId, beforeChatSeq, afterChatSeq, limit, knownMessageIds, verifyPrefix,
    }, { silent });
}

// 按服务端消息边界标记，返回操作后的未读消息 ID。
export function markReadThrough(chatId, throughMessageId) {
    return request.post('/chat/read/through', { chatId, throughMessageId });
}

// 仅标记触发时捕获的消息 ID，不隐式扩大范围。
export function markRead(chatId, messageIds) {
    return request.post('/chat/read/ids', { chatId, messageIds });
}

// 撤回自己 2 分钟内发送的消息（后端校验身份与时限，并删除关联文件）
export function recallMessage(chatId, messageId) {
    return request.post('/chat/recall', { chatId, messageId });
}
