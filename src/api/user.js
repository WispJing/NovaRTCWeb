// 用户信息接口（后端 UserController，/api/user）

import request from './request';

// 更新当前登录用户头像
// - fileId：文件上传（bizType=avatar）返回的文件记录ID，后端校验为本人上传
// 返回：{avatarUrl}
export function updateAvatar(fileId) {
    return request.post('/user/update-avatar', { fileId });
}
