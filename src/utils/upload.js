// 文件上传通用工具：选择、校验、大小格式化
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

// 打开系统文件选择框，返回选中的 File；取消返回 null
export function pickFile(accept) {
    return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept || '';
        input.style.display = 'none';
        input.onchange = () => {
            const file = input.files && input.files[0] ? input.files[0] : null;
            input.remove();
            resolve(file);
        };
        // 部分浏览器取消选择不会触发 change，用 focus 回归兜底
        window.addEventListener(
            'focus',
            () => {
                setTimeout(() => {
                    if (input.parentNode) {
                        input.remove();
                        resolve(null);
                    }
                }, 500);
            },
            { once: true }
        );
        document.body.appendChild(input);
        input.click();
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
