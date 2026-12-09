// 会话 / 消息接口（后端 ChatController，/api/chat）

import request from './request';

// 会话列表 → [ChatInfoVO]
export function listChats() {
    return request.post('/chat/list');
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
export function getHistorySnapshot(chatId, beforeChatSeq, limit = 100) {
    const data = { chatId, limit };
    if (beforeChatSeq) data.beforeChatSeq = beforeChatSeq;
    return request.post('/chat/history/snapshot', data);
}

// 标记会话已读
export function markRead(chatId, throughMessageId) {
    return request.post('/chat/read/through', { chatId, throughMessageId });
}

// 撤回自己 2 分钟内发送的消息（后端校验身份与时限，并删除关联文件）
export function recallMessage(chatId, messageId) {
    return request.post('/chat/recall', { chatId, messageId });
}
