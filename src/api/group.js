// 群管理接口：所有操作由服务端校验当前成员及角色权限。
import request from './request';

// 创建群，返回 {groupId, chatId}。
export const createGroup = (groupName, userIds) => request.post('/group/create', { groupName, userIds });
// 群详情及成员，role 为 OWNER / ADMIN / MEMBER。
export const getGroup = (groupId, silent = false) => request.post('/group/detail', { groupId }, { silent });
export const inviteMembers = (groupId, userIds) => request.post('/group/invite', { groupId, userIds });
export const removeMember = (groupId, userId) => request.post('/group/remove', { groupId, userId });
export const setAnnouncement = (groupId, announcement) => request.post('/group/announcement', { groupId, announcement });
// muteUntil 为 UTC ISO 时间；null 表示解除禁言。
export const muteMember = (groupId, userId, muteUntil) => request.post('/group/mute', { groupId, userId, muteUntil });
export const muteAll = (groupId, muteAll) => request.post('/group/mute-all', { groupId, muteAll });
export const setRole = (groupId, userId, role) => request.post('/group/role', { groupId, userId, role });
export const transferGroup = (groupId, userId) => request.post('/group/transfer', { groupId, userId });
export const leaveGroup = (groupId) => request.post('/group/leave', { groupId });
export const dissolveGroup = (groupId) => request.post('/group/dissolve', { groupId });
