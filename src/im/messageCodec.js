// NovaRTC IM 消息编解码（Protobuf）
// 协议来源：NovaRTC/novartc-server/src/main/proto/ChatMessage.proto
// 关键约定（对照后端 UserAuthHandler / MessageHandler / MessagePersistenceServiceImpl）：
// - 连接后首帧必须 AUTH，auth_message 携带 user_id + token
// - 单聊发送：single_chat_info{chat_id, user1_id=自己, user2_id=对方}，后端按 user2 做好友校验
// - 群聊发送：is_group=true + group_chat_info{chat_id, group_id}
// - chat_id 必填，取自 /api/chat/list 或 /api/contact/start 返回的 ChatInfoVO

import { io } from './proto/ChatMessage.js';
import { normalizeAssetUrl, toAssetPath } from '@/utils/assetUrl.js';

// 使用静态编解码器：打包后的 WebView 禁止动态生成函数，首帧 AUTH 也不能例外。
const proto = io.github.xiaotang.novartc.server.proto;
const MsgBody = proto.MsgBody;

// MessageType 枚举：TEXT=0 IMAGE=1 VIDEO=2 AUDIO=3 FILE=4 TEXT_AND_IMAGE=5
// SYSTEM=6 PING=7 PONG=8 AUTH=9 PRESENCE=10 FRIEND_REQUEST=11
export const MessageType = proto.MessageType;

// 前端消息类型字符串映射
function messageTypeName(type) {
    switch (type) {
        case MessageType.TEXT: return 'text';
        case MessageType.IMAGE: return 'image';
        case MessageType.VIDEO: return 'video';
        case MessageType.AUDIO: return 'audio';
        case MessageType.FILE: return 'file';
        case MessageType.TEXT_AND_IMAGE: return 'textAndImage';
        case MessageType.SYSTEM: return 'system';
        case MessageType.RECALL: return 'recall';
        default: return 'unknown';
    }
}

// 前端发送类型 → 协议枚举
function outgoingFrameType(type) {
    switch (type) {
        case 'image': return MessageType.IMAGE;
        case 'textAndImage': return MessageType.TEXT_AND_IMAGE;
        case 'file': return MessageType.FILE;
        case 'video': return MessageType.VIDEO;
        case 'audio': return MessageType.AUDIO;
        default: return MessageType.TEXT;
    }
}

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
        authMessage: { userId, token, deliveryAckSupported: true },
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
// 附件消息（file/video/audio）使用 fileUrl/fileName/fileSize/contentType/duration，
// 本地占位、转发或重试可能携带完整展示地址，组帧时统一还原为不含本机地址的代理路径。
export function buildChatFrame({
    chat,
    me,
    type,
    clientMessageId = '',
    replyMessageId = '',
    forwardMessageId = '',
    mentionUserIds = [],
    mentionAll = false,
    mentionSpans = [],
    timestamp = Date.now(),
    text = '',
    imageUrl = '',
    imageDescription = '',
    fileUrl = '',
    fileName = '',
    fileSize = 0,
    contentType = '',
    duration = 0,
}) {
    const fields = {
        messageType: outgoingFrameType(type),
        clientMessageId,
        replyMessageId,
        forwardMessageId,
        // 复用本地临时消息的时间戳，服务端回推时才能准确替换发送中的气泡。
        timestamp,
        isGroup: chat.chatType === 'group',
        sender: { userId: me.userId, username: me.username, avatarUrl: toAssetPath(me.avatarUrl) },
    };

    if (chat.chatType === 'group') {
        fields.groupChatInfo = { chatId: chat.chatId, groupId: chat.groupId };
        if (!forwardMessageId) {
            fields.mentionUserIds = mentionUserIds;
            fields.mentionAll = mentionAll;
            if (type === 'text' || type === 'textAndImage') {
                fields.mentionSpans = mentionSpans;
            }
        }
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
        fields.imageContent = { imageUrl: toAssetPath(imageUrl), imageDescription };
    } else if (fields.messageType === MessageType.TEXT_AND_IMAGE) {
        fields.textAndImageContent = {
            textContent: { text },
            imageContent: { imageUrl: toAssetPath(imageUrl), imageDescription },
        };
    } else if (fields.messageType === MessageType.FILE) {
        fields.fileContent = { fileUrl: toAssetPath(fileUrl), fileName, fileSize, contentType };
    } else if (fields.messageType === MessageType.VIDEO) {
        fields.videoContent = { videoUrl: toAssetPath(fileUrl), fileName, fileSize };
    } else if (fields.messageType === MessageType.AUDIO) {
        fields.audioContent = { audioUrl: toAssetPath(fileUrl), fileName, fileSize, durationSeconds: duration };
    }

    return encodeMsgBody(fields);
}

// ---- 接收规范化 ----

function normalizeMentionUserIds(value) {
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string' && id.length > 0) : [];
}

function normalizeMentionSpans(value) {
    if (!Array.isArray(value)) return [];
    return value.flatMap((span) => {
        if (!span || !Number.isInteger(span.start) || span.start < 0
            || !Number.isInteger(span.length) || span.length < 2) return [];
        const all = span.all === true;
        const userId = typeof span.userId === 'string' ? span.userId : '';
        return all === !userId ? [{ start: span.start, length: span.length, userId, all }] : [];
    });
}

// 将服务端 MsgBody 规范化为前端统一消息模型
// myUserId 用于单聊时计算对端用户
export function normalizeIncoming(msg, myUserId) {
    const type = messageTypeName(msg.messageType);
    const allowMentions = msg.isGroup && !msg.forwardMessageId && type !== 'recall';
    const result = {
        messageId: msg.messageId || '',
        clientMessageId: msg.clientMessageId || '',
        replyMessageId: msg.replyMessageId || '',
        forwardMessageId: msg.forwardMessageId || '',
        mentionUserIds: allowMentions ? normalizeMentionUserIds(msg.mentionUserIds) : [],
        mentionAll: !!allowMentions && msg.mentionAll === true,
        mentionSpans: allowMentions && (type === 'text' || type === 'textAndImage')
            ? normalizeMentionSpans(msg.mentionSpans) : [],
        type,
        isGroup: !!msg.isGroup,
        chatId: '',
        groupId: '',
        targetUserId: '',
        text: '',
        imageUrl: '',
        imageDescription: '',
        // 附件消息（文件/视频/语音）共用以下字段，recall 使用最后两个字段
        fileUrl: '',
        fileName: '',
        contentType: '',
        fileSize: 0,
        duration: 0,
        recallMessageId: '',
        operatorId: '',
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
            avatarUrl: normalizeAssetUrl(msg.sender.avatarUrl || ''),
        };
    }

    switch (msg.content) {
        case 'textContent':
            result.text = msg.textContent.text;
            break;
        case 'imageContent':
            result.imageUrl = normalizeAssetUrl(msg.imageContent.imageUrl);
            result.imageDescription = msg.imageContent.imageDescription;
            break;
        case 'textAndImageContent':
            result.text = msg.textAndImageContent.textContent
                ? msg.textAndImageContent.textContent.text
                : '';
            if (msg.textAndImageContent.imageContent) {
                result.imageUrl = normalizeAssetUrl(msg.textAndImageContent.imageContent.imageUrl);
                result.imageDescription = msg.textAndImageContent.imageContent.imageDescription;
            }
            break;
        case 'fileContent':
            result.fileUrl = normalizeAssetUrl(msg.fileContent.fileUrl);
            result.fileName = msg.fileContent.fileName;
            result.contentType = msg.fileContent.contentType || '';
            result.fileSize = Number(msg.fileContent.fileSize) || 0;
            break;
        case 'videoContent':
            result.fileUrl = normalizeAssetUrl(msg.videoContent.videoUrl);
            result.fileName = msg.videoContent.fileName;
            result.fileSize = Number(msg.videoContent.fileSize) || 0;
            break;
        case 'audioContent':
            result.fileUrl = normalizeAssetUrl(msg.audioContent.audioUrl);
            result.fileName = msg.audioContent.fileName;
            result.fileSize = Number(msg.audioContent.fileSize) || 0;
            result.duration = Number(msg.audioContent.durationSeconds) || 0;
            break;
        case 'recallContent':
            result.recallMessageId = msg.recallContent.recallMessageId;
            result.operatorId = msg.recallContent.operatorId;
            break;
        default:
            break;
    }

    return result;
}

// 将 /api/chat/history 的 ChatHistoryVO 规范化为同一消息模型
export function normalizeHistory(record) {
    const content = record.content || {};
    const allowMentions = record.isGroup && !record.forwardMessageId && !record.recalled;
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
        clientMessageId: record.clientMessageId || '',
        replyMessageId: record.replyMessageId || '',
        replySummary: record.replySummary || null,
        forwardMessageId: record.forwardMessageId || '',
        mentionUserIds: allowMentions ? normalizeMentionUserIds(content.mentionUserIds) : [],
        mentionAll: !!allowMentions && content.mentionAll === true,
        mentionSpans: allowMentions && (record.messageType === 'TEXT' || record.messageType === 'TEXT_AND_IMAGE')
            ? normalizeMentionSpans(content.mentionSpans) : [],
        chatSeq: record.chatSeq,
        // 已撤回消息统一按 recall 占位展示，不再还原原内容
        type: record.recalled ? 'recall' : typeMap[record.messageType] || 'unknown',
        isGroup: !!record.isGroup,
        chatId: record.chatId,
        groupId: record.groupId || '',
        targetUserId: record.targetUserId || '',
        text: record.messageText || content.text || '',
        imageUrl: normalizeAssetUrl(content.imageUrl || ''),
        imageDescription: content.imageDescription || '',
        // 附件消息字段与后端 contentJson key 对齐（file/video/audio 任一）
        fileUrl: normalizeAssetUrl(content.fileUrl || content.videoUrl || content.audioUrl || ''),
        fileName: content.fileName || '',
        contentType: content.contentType || '',
        fileSize: Number(content.fileSize) || 0,
        duration: Number(content.durationSeconds) || 0,
        // 撤回消息的操作人即原消息发送者
        recallMessageId: record.recalled ? record.messageId : '',
        operatorId: record.recalled ? record.senderId || '' : '',
        sender: record.senderId
            ? {
                  userId: record.senderId,
                  username: record.senderName || '',
                  avatarUrl: normalizeAssetUrl(record.senderAvatarUrl || ''),
              }
            : null,
        timestamp: record.serverTime ? new Date(record.serverTime).getTime() : Date.now(),
        read: record.read === null || record.read === undefined ? null : !!record.read,
        delivered: !record.isGroup && record.delivered === true,
        status: 'sent',
    };
}
