// 主窗白名单：不接受子窗口传来的 URL、请求头、方法、响应类型或 axios 配置。
import request from './request.js';
import { socialConfig } from '@/config/social.js';

// 输入为协议内动作及其 JSON 参数；上传接收 File，读取返回私有图片 Blob。
export async function socialRequest(action, payload = {}) {
    const { api, protocol, labels, media, limits } = socialConfig();
    switch (action) {
        case api.upload: {
            if (!(payload instanceof File) || !media.type.test(payload.type)
                || !payload.size || payload.size > limits.bytes) {
                throw new Error(labels.imageType);
            }
            const form = new FormData();
            form.append(protocol.uploadField, payload);
            return request.post(protocol.root + api.upload, form, {
                silent: true, timeout: 120000, headers: { 'Content-Type': 'multipart/form-data' },
            });
        }
        case api.media: {
            const { id, variant } = payload;
            if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id) || ![media.thumb, media.original].includes(variant)) {
                throw new Error(labels.badImage);
            }
            const blob = await request.get(protocol.mediaRoot + id, { params: { variant }, responseType: 'blob', silent: true });
            if (!(blob instanceof Blob) || !media.type.test(blob.type)) throw new Error(labels.unavailable);
            return blob;
        }
        default:
            if (!Object.values(api).includes(action)) throw new Error(labels.unsupported);
            if (!payload || Object.getPrototypeOf(payload) !== Object.prototype) throw new Error(labels.invalid);
            return request.post(protocol.root + action, payload, { silent: true });
    }
}
