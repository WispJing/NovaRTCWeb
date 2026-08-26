// NovaRTC IM 消息编解码（Protobuf）
// 协议来源：NovaRTC/novartc-server/src/main/proto/ChatMessage.proto
// 关键约定（对照后端 UserAuthHandler / MessageHandler / MessagePersistenceServiceImpl）：
// - 连接后首帧必须 AUTH，auth_message 携带 user_id + token
// - 单聊发送：single_chat_info{chat_id, user1_id=自己, user2_id=对方}，后端按 user2 做好友校验
// - 群聊发送：is_group=true + group_chat_info{chat_id, group_id}
// - chat_id 必填，取自 /api/chat/list 或 /api/contact/start 返回的 ChatInfoVO

import { io } from './proto/ChatMessage.js';

const proto = io.github.xiaotang.novartc.server.proto;
const MsgBody = proto.MsgBody;

// MessageType 枚举：TEXT=0 IMAGE=1 VIDEO=2 AUDIO=3 FILE=4 TEXT_AND_IMAGE=5
// SYSTEM=6 PING=7 PONG=8 AUTH=9 PRESENCE=10 FRIEND_REQUEST=11
export const MessageType = proto.MessageType;

// 前端消息类型字符串映射
const TYPE_NAMES = {
    [MessageType.TEXT]: 'text',
    [MessageType.IMAGE]: 'image',
    [MessageType.VIDEO]: 'video',
    [MessageType.AUDIO]: 'audio',
    [MessageType.FILE]: 'file',
    [MessageType.TEXT_AND_IMAGE]: 'textAndImage',
    [MessageType.SYSTEM]: 'system',
};

export function encodeMsgBody(fields) {
    return MsgBody.encode(MsgBody.create(fields)).finish();
}

export function decodeMsgBody(buffer) {
    return MsgBody.decode(new Uint8Array(buffer));
}

// ---- 发送组帧 ----

export function buildAuthFrame(userId, token) {
    return encodeMsgBody({
        messageType: MessageType.AUTH,
        authMessage: { userId, token },
    });
}

export function buildPingFrame(pingId) {
    return encodeMsgBody({
        messageType: MessageType.PING,
        pongPing: { pingId },
    });
}

export function buildPongFrame(pingId) {
    return encodeMsgBody({
        messageType: MessageType.PONG,
        pongResponse: { pingId },
    });
}

// 组帧单聊/群聊消息。chat：规范化会话对象（见 stores/chat.js）；me：当前用户
export function buildChatFrame({ chat, me, type, text = '', imageUrl = '', imageDescription = '' }) {
    const fields = {
        messageType: type === 'text' ? MessageType.TEXT : type === 'image' ? MessageType.IMAGE : MessageType.TEXT_AND_IMAGE,
        timestamp: Date.now(),
        isGroup: chat.chatType === 'group',
        sender: { userId: me.userId, username: me.username, avatarUrl: me.avatarUrl || '' },
    };

    if (chat.chatType === 'group') {
        fields.groupChatInfo = { chatId: chat.chatId, groupId: chat.groupId };
    } else {
        // user1 固定为自己，user2 为对方（后端好友校验取 user2）
        fields.singleChatInfo = {
            chatId: chat.chatId,
            user1Id: me.userId,
            user2Id: chat.targetUserId,
        };
    }

    if (fields.messageType === MessageType.TEXT) {
        fields.textContent = { text };
    } else if (fields.messageType === MessageType.IMAGE) {
        fields.imageContent = { imageUrl, imageDescription };
    } else {
        fields.textAndImageContent = {
            textContent: { text },
            imageContent: { imageUrl, imageDescription },
        };
    }

    return encodeMsgBody(fields);
}

// ---- 接收规范化 ----

// 将服务端 MsgBody 规范化为前端统一消息模型
// myUserId 用于单聊时计算对端用户
export function normalizeIncoming(msg, myUserId) {
    const type = TYPE_NAMES[msg.messageType] || 'unknown';
    const result = {
        messageId: msg.messageId || '',
        type,
        isGroup: !!msg.isGroup,
        chatId: '',
        groupId: '',
        targetUserId: '',
        text: '',
        imageUrl: '',
        imageDescription: '',
        sender: null,
        timestamp: Number(msg.timestamp) || Date.now(),
    };

    if (msg.singleChatInfo && msg.singleChatInfo.chatId) {
        result.chatId = msg.singleChatInfo.chatId;
        const user1 = msg.singleChatInfo.user1Id;
        const user2 = msg.singleChatInfo.user2Id;
        result.targetUserId = user1 === myUserId ? user2 : user1;
    }
    if (msg.groupChatInfo && msg.groupChatInfo.chatId) {
        result.chatId = msg.groupChatInfo.chatId;
        result.groupId = msg.groupChatInfo.groupId || '';
    }

    if (msg.sender && msg.sender.userId) {
        result.sender = {
            userId: msg.sender.userId,
            username: msg.sender.username || '',
            avatarUrl: msg.sender.avatarUrl || '',
        };
    }

    switch (msg.content) {
        case 'textContent':
            result.text = msg.textContent.text;
            break;
        case 'imageContent':
            result.imageUrl = msg.imageContent.imageUrl;
            result.imageDescription = msg.imageContent.imageDescription;
            break;
        case 'textAndImageContent':
            result.text = msg.textAndImageContent.textContent
                ? msg.textAndImageContent.textContent.text
                : '';
            if (msg.textAndImageContent.imageContent) {
                result.imageUrl = msg.textAndImageContent.imageContent.imageUrl;
                result.imageDescription = msg.textAndImageContent.imageContent.imageDescription;
            }
            break;
        default:
            break;
    }

    return result;
}

// 将 /api/chat/history 的 ChatHistoryVO 规范化为同一消息模型
export function normalizeHistory(record) {
    const content = record.content || {};
    const typeMap = {
        TEXT: 'text',
        IMAGE: 'image',
        TEXT_AND_IMAGE: 'textAndImage',
        SYSTEM: 'system',
        VIDEO: 'video',
        AUDIO: 'audio',
        FILE: 'file',
    };
    return {
        messageId: record.messageId,
        chatSeq: record.chatSeq,
        type: typeMap[record.messageType] || 'unknown',
        isGroup: !!record.isGroup,
        chatId: record.chatId,
        groupId: record.groupId || '',
        targetUserId: record.targetUserId || '',
        text: record.messageText || content.text || '',
        imageUrl: content.imageUrl || '',
        imageDescription: content.imageDescription || '',
        sender: record.senderId
            ? {
                  userId: record.senderId,
                  username: record.senderName || '',
                  avatarUrl: record.senderAvatarUrl || '',
              }
            : null,
        timestamp: record.serverTime ? new Date(record.serverTime).getTime() : Date.now(),
        read: record.read === null || record.read === undefined ? null : !!record.read,
        status: 'sent',
    };
}
