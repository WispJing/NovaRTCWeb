// 文件上传接口（后端 FileController，/api/file）
// 后端为 MinIO 存储：multipart 上传 file + bizType，返回 {fileId, url, ...}，
// url 为 /api/file/object/{bucket}/{key}，展示时按客户端的 VITE_FILE_BASE 解析。

import request from './request';

// 上传文件
// - bizType：avatar/image/video/audio/file（后端 FileBizType）
// - 限制（与后端一致）：单文件 ≤20MB，扩展名白名单见 utils/upload.js
// - request.js 默认 Content-Type 为 application/json，上传必须逐请求覆盖为
//   multipart/form-data（axios 会自动补充 boundary）
// - 大文件上传放宽超时到 120s（默认 30s）
// 返回：{fileId, bizType, fileName, originalName, url, size, contentType}
export function uploadFile(file, bizType, onProgress) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('bizType', bizType);
    return request.post('/file/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000,
        onUploadProgress: onProgress,
    });
}
