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

// 标记会话已读
export function markRead(chatId) {
    return request.post('/chat/read', { chatId });
}
