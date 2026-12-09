// 群 Hermes 策略：群会话 ID 为路径参数，服务器负责群成员和管理员鉴权。
import request from './request';

export function getGroupPolicy(chatId) {
    return request.get(`/hermes/groups/${encodeURIComponent(chatId)}/policy`, { silent: true });
}

export function setGroupHermesEnabled(chatId, enabled) {
    return request.put(`/hermes/groups/${encodeURIComponent(chatId)}/policy`, { enabled });
}
