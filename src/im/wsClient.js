// NovaRTC IM WebSocket 客户端
// 协议：二进制 Protobuf 帧（对照后端 UserAuthHandler / HeartbeatHandler / MessageHandler）
// 流程：连接 → 首帧 AUTH{user_id, token} → 等待 AUTH{success=true} → 就绪
// 心跳：响应服务端 PING（60s 空闲）回 PONG；客户端另发 25s 主动 PING
// 重连：非主动断开最多 10 次，退避递增；认证失败不重连（token 失效/被挤下线）

import {
    MessageType,
    encodeMsgBody,
    decodeMsgBody,
    buildAuthFrame,
    buildPingFrame,
    buildPongFrame,
    normalizeIncoming,
} from './messageCodec.js';
import { uuid } from '@/utils/id.js';
import { socialConfig } from '@/config/social.js';

export class ImWebSocket {
    constructor({ url, userId, token, maxReconnect = 10, authTimeoutMs = 10000, heartbeatIntervalMs = 25000 }) {
        this.maxReconnect = maxReconnect;
        this.authTimeoutMs = authTimeoutMs;
        this.heartbeatIntervalMs = heartbeatIntervalMs;
        this.url = url;
        this.userId = userId;
        this.token = token;

        this._ws = null;
        this._manualClose = false;
        this._authFailed = false;
        this._ready = false;
        this.safeMessageRetry = false;
        this.deliveryAckSupported = false;
        this._reconnectAttempts = 0;
        this._heartbeatTimer = null;
        this._authTimer = null;
        this._reconnectTimer = null;
        this._listeners = {};
    }

    on(event, handler) {
        (this._listeners[event] = this._listeners[event] || []).push(handler);
        return this;
    }

    off(event, handler) {
        const list = this._listeners[event];
        if (list) {
            this._listeners[event] = list.filter((h) => h !== handler);
        }
        return this;
    }

    emit(event, payload) {
        (this._listeners[event] || []).forEach((handler) => {
            try {
                handler(payload);
            } catch (error) {
                console.error(`[ImWS] 事件 ${event} 处理异常`, error);
            }
        });
    }

    get ready() {
        return this._ready;
    }

    connect() {
        this._manualClose = false;
        this._authFailed = false;
        this._openSocket();
    }

    close() {
        this._manualClose = true;
        this._clearTimers();
        if (this._ws) {
            // 关闭后的旧连接不能再向已重置的 store 分发事件。
            this._ws.onopen = null;
            this._ws.onmessage = null;
            this._ws.onclose = null;
            this._ws.onerror = null;
            this._ws.close();
            this._ws = null;
        }
        this._ready = false;
        this.safeMessageRetry = false;
    }

    subscribeMoments(postIds) {
        if (this.ready) this.send(encodeMsgBody({
            messageType: MessageType.SOCIAL_SUBSCRIBE,
            socialSubscription: { postIds },
        }));
    }

    send(frame) {
        if (this._ws && this._ws.readyState === WebSocket.OPEN) {
            this._ws.send(frame);
            return true;
        }
        return false;
    }

    // ---- 内部实现 ----

    _openSocket() {
        let ws;
        try {
            ws = new WebSocket(this.url);
        } catch (error) {
            console.error('[ImWS] 创建连接失败', error);
            this._scheduleReconnect();
            return;
        }
        this._ws = ws;
        ws.binaryType = 'arraybuffer';

        ws.onopen = () => {
            // 首帧必须是 AUTH。组帧或发送失败时关闭连接，避免停在未就绪状态。
            try {
                this.send(buildAuthFrame(this.userId, this.token));
            } catch {
                console.error('[ImWS] 无法发送认证帧');
                ws.close();
                return;
            }
            this._authTimer = setTimeout(() => {
                if (!this._ready) {
                    console.warn('[ImWS] 认证超时');
                    ws.close();
                }
            }, this.authTimeoutMs);
        };

        ws.onmessage = (event) => {
            this._handleFrame(event.data);
        };

        ws.onclose = () => {
            const wasReady = this._ready;
            this._ready = false;
            this.safeMessageRetry = false;
            this._clearTimers();
            if (wasReady) {
                this.emit('disconnected');
            }
            if (!this._manualClose && !this._authFailed) {
                this._scheduleReconnect();
            }
            this.emit('close');
        };

        ws.onerror = () => {
            // onclose 会随后触发，重连逻辑统一在 onclose 处理
        };
    }

    _handleFrame(data) {
        let msg;
        try {
            msg = decodeMsgBody(data);
        } catch (error) {
            console.error('[ImWS] 消息解码失败', error);
            return;
        }

        // 版本化的服务端控制帧不进入聊天记录，也不作为普通系统通知弹出。
        if (msg.messageType === MessageType.SYSTEM && msg.messageId?.startsWith('realtime:v1:')) {
            if (msg.sender?.userId !== 'system' || msg.singleChatInfo?.user2Id !== this.userId
                || msg.singleChatInfo.chatId || msg.isGroup) return;
            try {
                const event = JSON.parse(msg.textContent.text);
                if (event?.payload && typeof event.payload === 'object') this.emit('realtime', event);
            } catch (error) {
                console.warn('[ImWS] 实时事件处理失败', error);
            }
            return;
        }
        switch (msg.messageType) {
            case MessageType.AUTH: {
                const auth = msg.authMessage;
                if (auth && auth.success) {
                    clearTimeout(this._authTimer);
                    // 仅认证成功响应中的明确协议标识允许重发，缺省/旧服务端一律关闭。
                    this.safeMessageRetry = auth.message === 'novartc:client-message-idempotency:v1';
                    this.deliveryAckSupported = auth.deliveryAckSupported === true;
                    this._ready = true;
                    this._reconnectAttempts = 0;
                    this._startHeartbeat();
                    this.emit('ready');
                } else {
                    // token 失效或账号在其他端登录：不重连，交由上层处理
                    this._authFailed = true;
                    clearTimeout(this._authTimer);
                    this.emit('authFailed', auth ? auth.message : '认证失败');
                    this._ws && this._ws.close();
                }
                break;
            }
            case MessageType.PING: {
                // 服务端空闲心跳探测，需回 PONG（携带原 ping_id）
                const pingId = msg.pongPing ? msg.pongPing.pingId : '';
                this.send(buildPongFrame(pingId));
                break;
            }
            case MessageType.PONG:
                break;
            case MessageType.SOCIAL_EVENT: {
                // 社交提示不参与聊天序号、已读和正文持久化，必须与当前认证账号匹配。
                const event = msg.socialEvent;
                const { protocol } = socialConfig();
                if (this.ready && !msg.isGroup && !msg.groupChatInfo && msg.sender?.userId === protocol.system
                    && msg.singleChatInfo?.user2Id === this.userId && !msg.singleChatInfo.chatId
                    && event?.eventId && msg.messageId === protocol.messageId(event.eventId)
                    && event.scope === event.kind && Number(event.version) > 0
                    && protocol.events.includes(event.kind)) {
                    this.emit(protocol.socketEvent, event);
                }
                break;
            }
            case MessageType.DELIVERY_ACK:
                if (this.ready && this.deliveryAckSupported && !msg.isGroup && msg.singleChatInfo?.user2Id === this.userId
                    && msg.deliveryAck?.chatId && msg.deliveryAck.chatId === msg.singleChatInfo.chatId
                    && msg.deliveryAck.messageIds?.length) this.emit('delivery', msg.deliveryAck);
                break;
            case MessageType.PRESENCE:
                if (msg.presenceMessage) {
                    this.emit('presence', {
                        userId: msg.presenceMessage.userId,
                        status: msg.presenceMessage.status, // 0 ONLINE / 1 OFFLINE
                        clientType: msg.presenceMessage.clientType,
                        message: msg.presenceMessage.message,
                    });
                }
                break;
            case MessageType.FRIEND_REQUEST:
                if (msg.friendRequestEvent) {
                    this.emit('friendRequest', {
                        requestId: msg.friendRequestEvent.requestId,
                        requesterId: msg.friendRequestEvent.requesterId,
                        receiverId: msg.friendRequestEvent.receiverId,
                        status: msg.friendRequestEvent.status,
                        requestMsg: msg.friendRequestEvent.requestMsg,
                        eventType: msg.friendRequestEvent.eventType,
                        unread: msg.friendRequestEvent.unread,
                    });
                }
                break;
            case MessageType.TEXT:
            case MessageType.IMAGE:
            case MessageType.TEXT_AND_IMAGE:
            case MessageType.VIDEO:
            case MessageType.AUDIO:
            case MessageType.FILE:
            case MessageType.RECALL:
            case MessageType.SYSTEM: {
                const normalized = normalizeIncoming(msg, this.userId);
                if (normalized.type === 'system' && !normalized.chatId) {
                    // 无会话归属的系统提示（风控拦截、服务端通知等）
                    this.emit('system', normalized.text);
                }
                this.emit('chat', normalized);
                break;
            }
            default:
                console.warn('[ImWS] 未知消息类型', msg.messageType);
        }
    }

    _startHeartbeat() {
        this._clearHeartbeat();
        this._heartbeatTimer = setInterval(() => {
            this.send(buildPingFrame(uuid()));
        }, this.heartbeatIntervalMs);
    }

    _clearHeartbeat() {
        if (this._heartbeatTimer) {
            clearInterval(this._heartbeatTimer);
            this._heartbeatTimer = null;
        }
    }

    _clearTimers() {
        this._clearHeartbeat();
        if (this._reconnectTimer) {
            clearTimeout(this._reconnectTimer);
            this._reconnectTimer = null;
        }
        if (this._authTimer) {
            clearTimeout(this._authTimer);
            this._authTimer = null;
        }
    }

    _scheduleReconnect() {
        if (this._manualClose || this._authFailed) {
            return;
        }
        if (this._reconnectAttempts >= this.maxReconnect) {
            this.emit('reconnectFailed');
            return;
        }
        this._reconnectAttempts += 1;
        const delay = Math.min(2000 * this._reconnectAttempts, 20000);
        this.emit('reconnecting', { attempt: this._reconnectAttempts, delay });
        this._reconnectTimer = setTimeout(() => {
            this._reconnectTimer = null;
            if (!this._manualClose && !this._authFailed) this._openSocket();
        }, delay);
    }
}
