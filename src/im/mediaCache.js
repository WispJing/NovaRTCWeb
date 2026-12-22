// 单次登录的媒体调度器。消息、待发帧和窗口快照不持有 Blob，只有当前已核对的消息能领取资源。
import { shallowReactive } from 'vue';
import { createUploadPolicy } from '@/utils/upload.js';

function cancelled() {
    return new DOMException('媒体请求已失效', 'AbortError');
}

function identity({ chatId, messageId }) {
    return JSON.stringify([chatId, messageId]);
}

// 入站消息已经由消息编解码器兼容了旧 MinIO 地址。此处不再按路径改写任意来源。
function resourceOf(message, origin) {
    const type = message?.type === 'textAndImage' ? 'image' : message?.type;
    if (!['image', 'video', 'audio', 'file'].includes(type) || !message.chatId) return null;
    const raw = type === 'image' ? message.imageUrl : message.fileUrl;
    if (typeof raw !== 'string' || !raw || /[\\\x00-\x1f]/.test(raw)) return null;
    try {
        const url = new URL(raw, origin);
        const path = url.pathname;
        if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || url.username || url.password
            || path.length > 1024 || !/^\/api\/file\/object\/[\w.-]+(?:\/[\w.-]+)+$/.test(path)) return null;
        const { chatId, messageId, localId } = message;
        return messageId ? { chatId, messageId, path, type } : localId ? { chatId, localId, path, type } : null;
    } catch {
        return null;
    }
}

// 不信任发送方声明的 Content-Type。普通附件只能下载，媒体按允许的扩展名固定展示类型。
function displayType(resource) {
    if (resource.type === 'file') return 'application/octet-stream';
    const extension = resource.path.split('.').pop().toLowerCase();
    const mime = {
        jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp',
        webp: 'image/webp', mp4: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav',
    }[extension];
    return typeof mime === 'string' && mime.startsWith(`${resource.type}/`) ? mime : '';
}

// 上传方也能设置 MIME，避免把返回 200 的错误页持久化为图片、音频或视频。
// 只读容器头部，完整解码和编解码器兼容性仍以实际播放器为准。
async function verifyHeader(blob) {
    if (blob.type === 'application/octet-stream') return;
    const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const header = String.fromCharCode(...bytes);
    switch (blob.type) {
        case 'image/png': if (header.startsWith('\x89PNG\r\n\x1a\n')) return; break;
        case 'image/jpeg': if (header.startsWith('\xff\xd8\xff')) return; break;
        case 'image/gif': if (/^GIF8[79]a/.test(header)) return; break;
        case 'image/bmp': if (header.startsWith('BM')) return; break;
        case 'image/webp': if (header.startsWith('RIFF') && header.startsWith('WEBP', 8)) return; break;
        case 'audio/wav': if (/^(RIFF|RF64|RIFX)/.test(header) && header.startsWith('WAVE', 8)) return; break;
        case 'audio/mpeg': if (header.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 224) === 224)) return; break;
        case 'video/mp4': if (/^(ftyp|moov|mdat|free|wide|skip)/.test(header.slice(4))) return; break;
    }
    throw new Error('媒体格式与文件名不符');
}

async function fetchComplete(url, resource, limit, signal, progress) {
    let response;
    try {
        response = await fetch(url, { signal, credentials: 'omit', redirect: 'manual', cache: 'no-store' });
    } catch (error) {
        if (signal.aborted) throw cancelled();
        // 只有取流失败可以让媒体标签尝试直连；权限、分片和校验失败不能降级。
        throw Object.assign(new Error('无法获取媒体', { cause: error }), { allowNetwork: true });
    }
    const length = response.headers.get('Content-Length');
    const total = length === null ? 0 : Number(length);
    const mime = displayType(resource);
    const received = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (response.status !== 200 || response.headers.has('Content-Range') || !response.body
        || !Number.isSafeInteger(total) || (length !== null && total <= 0) || total > limit || !mime
        || ['text/html', 'application/json', 'image/svg+xml'].includes(received)) {
        await response.body?.cancel().catch(() => {});
        throw new Error('媒体响应无效');
    }
    const reader = response.body.getReader();
    const chunks = [];
    let loaded = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            loaded += value.byteLength;
            if (loaded > limit || (total && loaded > total)) throw new Error('媒体超出大小限制');
            chunks.push(value);
            progress(loaded, total);
        }
        if (!loaded || (total && loaded !== total)) throw new Error('媒体下载不完整');
        return new Blob(chunks, { type: mime });
    } finally {
        await reader.cancel().catch(() => {});
    }
}

export class MediaCache {
    constructor(storage, allowed, online) {
        this.storage = storage;
        // 只跟踪授权和暂存的增删，不能让 Vue 深度代理二进制、任务或计时器。
        this.grants = shallowReactive(new Map());
        this.uploads = shallowReactive(new Map());
        this.allowed = allowed;
        this.online = online;
        this.localReads = new Set();
        this.maxSize = createUploadPolicy().maxFileMB * 1024 * 1024;
        try {
            this.origin = new URL(import.meta.env.VITE_FILE_BASE || window.location.origin).origin;
        } catch {
            this.origin = ''; // 配置错误时禁用取图，不阻断聊天连接。
        }
        this.jobs = new Map();
        this.queue = [];
        this.running = 0;
    }

    valid(resource) {
        if (!resource || this.closed || !this.online() || !this.allowed(resource.chatId, resource.messageId)) return false;
        const entry = resource.messageId ? this.grants.get(identity(resource)) : this.uploads.get(resource.localId);
        return entry?.chatId === resource.chatId && entry.path === resource.path && entry.type === resource.type;
    }

    networkUrl(message) {
        const resource = resourceOf(message, this.origin);
        return this.valid(resource) ? this.origin + resource.path : '';
    }

    // 管理器离线专用：不发放在线许可，不加入可能回源的共享队列，也不使用待发原件。
    async getReferencedBlob(message, signal) {
        const resource = resourceOf(message, this.origin);
        const current = () => !signal?.aborted && !this.closed && this.localReads.has(resource)
            && this.allowed(resource.chatId, resource.messageId);
        if (!resource?.messageId || !displayType(resource)) return null;
        this.localReads.add(resource);
        try {
            if (!current()) throw cancelled();
            const blob = await this.storage?.get(resource, true);
            if (!current()) throw cancelled();
            if (!blob?.size || blob.size > this.maxSize || blob.type !== displayType(resource)) return null;
            await verifyHeader(blob);
            if (!current()) throw cancelled();
            return blob;
        } finally {
            this.localReads.delete(resource);
        }
    }

    // 暂存必须早于气泡挂载。限制未确认上传占用，淘汰只影响本地复用，不影响发件箱。
    stage(message, file) {
        const resource = resourceOf(message, this.origin);
        if (!resource?.localId || !(file instanceof Blob) || !file.size || file.size > this.maxSize) return;
        const mime = displayType(resource);
        if (!mime) return;
        while (this.uploads.size >= 8) this.discard(this.uploads.keys().next().value);
        const timer = setTimeout(() => this.discard(resource.localId), 120000);
        this.uploads.set(resource.localId, { ...resource, blob: file.slice(0, file.size, mime), timer });
    }

    discard(localId) {
        clearTimeout(this.uploads.get(localId)?.timer);
        this.uploads.delete(localId);
    }

    // 仅授权本轮在线页、实时帧或本人发送的确定结果，不因缓存有文件就授权。
    verify(message, localId) {
        const resource = resourceOf(message, this.origin);
        if (!resource?.messageId || !displayType(resource) || this.closed) return;
        const key = identity(resource);
        const existing = this.grants.get(key);
        if (existing?.path !== resource.path || existing.type !== resource.type) this.grants.set(key, resource);
        if (this.grants.size > 10000) this.grants.delete(this.grants.keys().next().value);
        const entry = this.uploads.get(localId);
        if (!entry || entry.chatId !== resource.chatId || entry.path !== resource.path || entry.type !== resource.type
            || entry.messageId || !this.valid(resource)) return;
        entry.messageId = resource.messageId;
        // 原件写入完成前仍供预览，避免确认与气泡切换之间出现重复 GET。
        if (!this.storage) return;
        this.storage.capture?.(resource);
        verifyHeader(entry.blob).then(async () => {
            if (this.uploads.get(localId) !== entry || !this.valid(resource)) return;
            const saved = await this.storage.put(resource, entry.blob);
            if (saved !== false) this.discard(localId);
        }).catch((error) => {
            if (error.code === 'CANCELLED') this.discard(localId);
        });
    }

    async getBlob(message, { signal, onProgress } = {}) {
        const resource = resourceOf(message, this.origin);
        if (signal?.aborted || !this.valid(resource)) throw cancelled();
        const upload = resource.messageId
            ? [...this.uploads.values()].find((item) => item.messageId === resource.messageId && item.chatId === resource.chatId)
            : this.uploads.get(resource.localId);
        if (upload && upload.path === resource.path && upload.type === resource.type) return upload.blob;
        if (!resource.messageId) throw cancelled();
        const key = resource.path;
        let job = this.jobs.get(key);
        if (!job) {
            job = { controller: new AbortController(), clients: new Set() };
            this.jobs.set(key, job);
            this.queue.push(job);
        }
        // 在排队时就记录跨标签清理版本，而不是下载结束时才登记。
        this.storage?.capture?.(resource);
        return new Promise((resolve, reject) => {
            const client = { resource, onProgress, finish: (error, blob) => {
                if (!job.clients.delete(client)) return;
                signal?.removeEventListener('abort', cancel);
                if (!job.clients.size) {
                    this.jobs.delete(key);
                    job.controller.abort();
                }
                if (error) reject(error);
                else resolve(blob);
            } };
            const cancel = () => client.finish(cancelled());
            job.clients.add(client);
            signal?.addEventListener('abort', cancel, { once: true });
            this.drain();
        });
    }

    drain() {
        while (this.running < 4 && this.queue.length) {
            const job = this.queue.shift();
            if (!job.clients.size) continue;
            this.running++;
            this.load(job).catch((error) => {
                for (const client of job.clients) client.finish(error);
            }).finally(() => {
                this.running--;
                this.drain();
            });
        }
    }

    async load(job) {
        const { clients, controller: { signal } } = job;
        let blob;
        const linked = new Set();
        // Set 在等待期间可以加入新订阅。首个有效订阅读取正文，每条消息独立校验并补引用。
        for (const client of clients) {
            const { resource } = client;
            if (!this.valid(resource)) {
                client.finish(cancelled());
                continue;
            }
            const key = identity(resource);
            if (!blob) {
                try {
                    blob = await this.storage?.get(resource);
                } catch (error) {
                    if (error.code === 'CANCELLED') {
                        client.finish(cancelled());
                        continue;
                    }
                    // 存储不可用仍允许在线查看。
                }
                if (signal.aborted) throw cancelled();
                if (blob?.size && blob.size <= this.maxSize) {
                    linked.add(key);
                } else {
                    blob = null;
                    if (!clients.has(client) || !this.valid(resource)) {
                        client.finish(cancelled());
                        continue;
                    }
                    // 用无进展超时而不是总时长限制，避免慢连接长期占满全部下载槽位。
                    const abort = () => job.controller.abort();
                    let timer = setTimeout(abort, 60000);
                    try {
                        blob = await fetchComplete(this.origin + resource.path, resource, this.maxSize, signal, (loaded, total) => {
                            clearTimeout(timer);
                            timer = setTimeout(abort, 60000);
                            for (const item of clients) item.onProgress?.(loaded, total);
                        });
                    } finally {
                        clearTimeout(timer);
                    }
                }
            }
            if (!clients.has(client) || !this.valid(resource)) {
                client.finish(cancelled());
                continue;
            }
            const mime = displayType(resource);
            const result = blob.type === mime ? blob : blob.slice(0, blob.size, mime);
            if (!linked.has(key)) {
                try {
                    await verifyHeader(result);
                } catch (error) {
                    client.finish(error);
                    continue;
                }
                if (!clients.has(client) || !this.valid(resource)) {
                    client.finish(cancelled());
                    continue;
                }
                try {
                    await this.storage?.put(resource, result);
                } catch (error) {
                    if (error.code === 'CANCELLED') {
                        client.finish(cancelled());
                        continue;
                    }
                    // 完整内容已到手，持久化失败不能让调用方再次下载。
                }
                linked.add(key);
            }
            client.finish(this.valid(resource) ? null : cancelled(), result);
        }
    }

    invalidate({ kind, chatId, messageId, type }, remote = false) {
        const matches = (item) => kind === 'clear' ? !type || item.type === type
            : item.chatId === chatId && (!messageId || item.messageId === messageId);
        for (const item of this.localReads) if (matches(item)) this.localReads.delete(item);
        for (const job of this.jobs.values()) {
            for (const client of job.clients) if (matches(client.resource)) client.finish(cancelled());
        }
        for (const [id, entry] of this.uploads) if (matches(entry)) this.discard(id);
        if (kind === 'message') this.grants.delete(identity({ chatId, messageId }));
        if (kind === 'chat') {
            for (const [key, item] of this.grants) if (matches(item)) this.grants.delete(key);
        }
        if (remote || !this.storage) return;
        if (kind === 'message') this.storage.removeMessage(chatId, messageId).catch(() => {});
        if (kind === 'chat') this.storage.removeChat(chatId).catch(() => {});
        if (kind === 'clear') return this.storage.clear(type || '');
    }

    pause() {
        this.localReads.clear();
        this.grants.clear();
        for (const id of this.uploads.keys()) this.discard(id);
        this.queue.length = 0;
        for (const job of this.jobs.values()) {
            for (const client of job.clients) client.finish(cancelled());
        }
    }

    close() {
        this.closed = true;
        this.pause();
        this.storage?.close();
    }
}
