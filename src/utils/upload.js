// 文件上传通用工具：类型白名单、校验、大小格式化
// 扩展名白名单与后端 minio.allowed-extensions 保持一致（wav 为桌面录音产物）

import { Notification } from 'animal-island-vue';

// 各组件独立持有上传策略；单文件上限与后端对齐，头像另行收紧。
export function createUploadPolicy() {
    const imageExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'];
    return {
        imageExtensions,
        allowedExtensions: [...imageExtensions, 'mp4', 'mp3', 'wav', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'zip'],
        maxFileMB: 20,
        maxAvatarMB: 5,
    };
}

// 扩展名列表 → input accept 字符串
export function toAccept(extensions) {
    return extensions.map((ext) => `.${ext}`).join(',');
}

export function getFileExtension(fileName) {
    const name = fileName || '';
    const dotIndex = name.lastIndexOf('.');
    if (dotIndex < 0 || dotIndex === name.length - 1) {
        return '';
    }
    return name.substring(dotIndex + 1).toLowerCase();
}

// 校验文件扩展名与大小，返回错误文案；通过返回 ''
export function validateFile(file, extensions, maxMB = createUploadPolicy().maxFileMB) {
    if (!file) {
        return '未选择文件';
    }
    const extension = getFileExtension(file.name);
    if (!extensions.includes(extension)) {
        return `不支持的文件类型：${extension || '无扩展名'}`;
    }
    if (file.size > maxMB * 1024 * 1024) {
        return `文件大小超出限制：最大 ${maxMB}MB`;
    }
    return '';
}

// 校验失败统一提示
export function notifyInvalidFile(errorMessage) {
    Notification.warning({
        message: '文件不符合要求',
        description: errorMessage,
        position: 'topRight',
        duration: 2.5,
    });
}

// 字节数转可读文案
export function formatBytes(size) {
    const bytes = Number(size) || 0;
    if (bytes < 1024) {
        return `${bytes}B`;
    }
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)}KB`;
    }
    return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}
