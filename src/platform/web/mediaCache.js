// 按服务和账号独立建库。资源使用已校验的不可变代理路径，Blob、元数据、消息引用和失效版本原子提交。
import { PlatformError, platformError } from '../errors.js';

function connect(owner) {
    return new Promise((resolve, reject) => {
        if (!globalThis.indexedDB) throw new PlatformError('UNSUPPORTED', '当前环境不支持本地媒体缓存');
        const request = globalThis.indexedDB.open(`novartc-media:${owner}`, 1);
        let blocked = false;
        request.onupgradeneeded = () => {
            const db = request.result;
            const meta = db.createObjectStore('mediaMeta', { keyPath: 'path' });
            meta.createIndex('lru', 'accessed');
            meta.createIndex('type', 'type');
            db.createObjectStore('mediaBlobs');
            const refs = db.createObjectStore('mediaRefs', { keyPath: ['chatId', 'messageId', 'path'] });
            refs.createIndex('path', 'path');
            db.createObjectStore('mediaState');
        };
        request.onblocked = () => {
            blocked = true;
            reject(new PlatformError('BUSY', '其他窗口正在占用媒体缓存'));
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            if (blocked) return db.close();
            db.onversionchange = () => db.close();
            resolve(db);
        };
    });
}

function read(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// 事务内只等待本事务的请求；包括配额不足在内的提交失败不能当作写入成功。
async function transact(db, operation, mode = 'readwrite') {
    const tx = db.transaction(['mediaMeta', 'mediaBlobs', 'mediaRefs', 'mediaState'], mode);
    const done = new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error || new PlatformError('IO_ERROR', '媒体缓存事务已中止'));
    });
    const stores = {
        meta: tx.objectStore('mediaMeta'), blobs: tx.objectStore('mediaBlobs'),
        refs: tx.objectStore('mediaRefs'), state: tx.objectStore('mediaState'),
    };
    try {
        // 写入时不逐次遍历全部索引；计数和资源在同一事务中增减，启动维护时按元数据校正。
        const bytes = mode === 'readwrite' ? await read(stores.state.get('bytes')) || 0 : 0;
        stores.bytes = bytes;
        const result = await operation(stores);
        if (stores.bytes !== bytes) stores.state.put(stores.bytes, 'bytes');
        await done;
        return result;
    } catch (error) {
        try { tx.abort(); } catch { /* 事务已中止 */ }
        await done.catch(() => {});
        throw error;
    }
}

function prefix(...key) {
    return IDBKeyRange.bound(key, [...key, []]);
}

function erase(stores, row) {
    stores.meta.delete(row.path);
    stores.blobs.delete(row.path);
    stores.bytes -= row.size;
}

async function drop(stores, row) {
    erase(stores, row);
    const { refs } = stores;
    for (const key of await read(refs.index('path').getAllKeys(row.path))) refs.delete(key);
}

async function unlink(stores, range) {
    const { meta, refs } = stores;
    const keys = await read(refs.getAllKeys(range));
    refs.delete(range);
    for (const path of new Set(keys.map((key) => key[2]))) {
        if (await read(refs.index('path').count(path))) continue;
        const row = await read(meta.get(path));
        if (row) erase(stores, row);
    }
}

function stats(rows) {
    const byType = { image: 0, video: 0, audio: 0, file: 0 };
    let total = 0;
    for (const { type, size } of rows) {
        total += size;
        byType[type] += size;
    }
    return { total, byType };
}

// 估算的是整个站点而非当前账号的空间；HTTP 内网等不支持估算的场景仍受账号上限约束。
async function available(reserve) {
    try {
        const estimate = await globalThis.navigator?.storage?.estimate?.();
        if (Number.isFinite(estimate?.quota) && Number.isFinite(estimate.usage)) {
            return estimate.quota - estimate.usage - Math.min(reserve, estimate.quota * 0.2);
        }
    } catch { /* 估算不可用时由实际写入结果决定是否降级 */ }
    return Infinity;
}

async function trim(stores, policy, free, incoming = 0) {
    const budget = Math.max(0, Math.min(policy.capacity, stores.bytes + free));
    if (incoming && incoming > budget) return false;
    const lru = stores.meta.index('lru');
    while (stores.bytes + incoming > budget) {
        const oldest = await read(lru.openCursor());
        if (!oldest) return false;
        await drop(stores, oldest.value);
    }
    return true;
}

// 只枚举 Blob 主键，不反序列化文件内容；缺失实体、无引用副本及过期记录一并回收。
async function maintain(stores, policy, free) {
    const { meta, blobs, refs } = stores;
    const [rows, paths, keys] = await Promise.all([read(meta.getAll()), read(blobs.getAllKeys()), read(refs.getAllKeys())]);
    const existing = new Set(paths);
    const referenced = new Set(keys.map((key) => key[2]));
    const keep = new Set();
    const cutoff = Date.now() - policy.maxAge;
    const budget = Math.min(policy.capacity, stores.bytes + free);
    stores.bytes = 0;
    for (const { path, size, accessed } of rows) {
        if (!existing.has(path) || !referenced.has(path) || accessed <= cutoff || !Number.isSafeInteger(size) || size <= 0) {
            meta.delete(path);
            continue;
        }
        stores.bytes += size;
        keep.add(path);
    }
    for (const path of paths) if (!keep.has(path)) blobs.delete(path);
    for (const key of keys) if (!keep.has(key[2])) refs.delete(key);
    await trim(stores, policy, budget - stores.bytes);
}

function scope({ kind, chatId, messageId, type }) {
    if (kind === 'message') return ['message', chatId, messageId];
    if (kind === 'chat') return ['chat', chatId];
    return ['clear', type];
}

function validEvent(event) {
    const { kind, chatId, messageId, type } = event || {};
    if (kind === 'clear') return ['', 'image', 'video', 'audio', 'file'].includes(type);
    if (typeof chatId !== 'string' || !chatId.trim()) return false;
    if (kind === 'chat') return messageId === undefined;
    return kind === 'message' && typeof messageId === 'string' && !!messageId.trim();
}

// 删除和推进版本在同一事务，不能靠异步广播顺序保护已在其他标签页下载中的资源。
async function invalidate(stores, event) {
    const { state, meta, blobs, refs } = stores;
    const { kind, chatId, messageId, type } = event;
    const version = (await read(state.get('version')) || 0) + 1;
    if (kind === 'message') {
        await unlink(stores, prefix(chatId, messageId));
    } else if (kind === 'chat') {
        await unlink(stores, prefix(chatId));
        state.delete(prefix('message', chatId));
    } else if (type) {
        for (const row of await read(meta.index('type').getAll(type))) await drop(stores, row);
    } else {
        refs.clear();
        meta.clear();
        blobs.clear();
        state.clear();
        stores.bytes = 0;
    }
    state.put(version, 'version');
    state.put({ version }, scope(event));
    return { event, version };
}

function listen(owner, receive) {
    const name = `novartc-media:${owner}`;
    try {
        const channel = new BroadcastChannel(name);
        channel.onmessage = ({ data }) => receive(data);
        return { post: (data) => channel.postMessage(data), close: () => channel.close() };
    } catch {
        // 兼容无 BroadcastChannel 的浏览器；不在 localStorage 留下账号和消息标识。
        const onStorage = ({ key, newValue }) => {
            if (key !== name || !newValue) return;
            try { receive(JSON.parse(newValue)); } catch { /* 忽略无效事件 */ }
        };
        window.addEventListener('storage', onStorage);
        return {
            post(data) {
                localStorage.setItem(name, JSON.stringify(data));
                localStorage.removeItem(name);
            },
            close: () => window.removeEventListener('storage', onStorage),
        };
    }
}

export function createMediaCache() {
    const policy = { capacity: 500 * 1024 ** 2, reserve: 50 * 1024 ** 2, maxAge: 90 * 86400000 };
    const source = `${Date.now()}:${Math.random()}`;
    let queue = Promise.resolve();

    function enqueue(operation) {
        const task = queue.then(operation).catch((error) => { throw platformError(error, 'IO_ERROR'); });
        // 保留调用方的原始失败，但不能让一个失败阻断后续清理、广播或下一次登录。
        queue = task.catch(() => {});
        return task;
    }

    function open(userId, onInvalidate) {
        const owner = JSON.stringify([import.meta.env.VITE_API_BASE || window.location.origin, userId]);
        const tickets = new WeakMap();
        const versions = new Map();
        const registered = new Set();
        let db;
        let closed = false;
        let baseline;

        function run(operation) {
            if (closed) return Promise.reject(new PlatformError('UNAVAILABLE', '媒体存储已关闭'));
            return enqueue(async () => {
                db ??= await connect(owner);
                baseline ??= await transact(db, async ({ state }) => await read(state.get('version')) || 0, 'readonly');
                return operation(db);
            });
        }

        function remember({ event, version }) {
            const key = JSON.stringify(scope(event));
            versions.set(key, Math.max(versions.get(key) || 0, version));
            if (event.kind === 'chat') registered.delete(event.chatId);
            if (event.kind === 'clear' && !event.type) registered.clear();
        }

        const channel = listen(owner, (notice) => {
            if (closed || !validEvent(notice?.event) || notice.source === source
                || !Number.isSafeInteger(notice.version) || notice.version <= 0) return;
            // 已登记的任务保留原凭据；回调里新发起的任务应见到新版本，不再次广播。
            enqueue(() => remember(notice));
            onInvalidate?.(notice.event);
        });

        function publish(notice) {
            remember(notice);
            try { channel.post({ ...notice, source }); } catch { /* 禁用跨页通信时仍由事务阻止过期写入 */ }
        }

        function remove(event) {
            if (!validEvent(event)) return Promise.reject(new PlatformError('INVALID_ARGUMENT', '媒体清理范围无效'));
            return run(async (db) => publish(await transact(db, (stores) => invalidate(stores, event))));
        }

        // 同一请求在 get、下载和 put 之间复用 resource。即使广播尚未送达，也不能把库中的新版本当成旧任务的凭据。
        function capture(resource) {
            if (closed || tickets.has(resource)) return;
            const { chatId, messageId, type } = resource;
            const scopes = [['clear', ''], ['clear', type], ['chat', chatId], ['message', chatId, messageId]];
            tickets.set(resource, null);
            run(async (db) => {
                const ticket = scopes.map((key) => ({ key, version: versions.get(JSON.stringify(key)) ?? baseline }));
                // 首次未命中、尚无引用的会话也要参与完整会话列表对账。
                if (!registered.has(chatId)) {
                    const active = await transact(db, async ({ state }) => {
                        const { key, version } = ticket[2];
                        const chat = await read(state.get(key));
                        if (chat?.version > version) return false;
                        if (!chat?.active) state.put({ chatId, active: true, version: chat?.version || 0 }, key);
                        return true;
                    });
                    if (active) registered.add(chatId);
                }
                tickets.set(resource, ticket);
            });
        }

        function ensureOpen() {
            if (closed) throw new PlatformError('CANCELLED', '媒体请求已失效');
        }

        async function ensureCurrent({ state }, resource) {
            ensureOpen();
            const ticket = tickets.get(resource);
            if (!ticket) throw new PlatformError('IO_ERROR', '无法登记媒体请求');
            const rows = await Promise.all(ticket.map(({ key }) => read(state.get(key))));
            // 明确失效不能作为普通未命中交给业务层回源或继续展示。
            if (rows.some((row, index) => row?.version > ticket[index].version)) {
                throw new PlatformError('CANCELLED', '媒体请求已失效');
            }
            ensureOpen();
        }

        function get(resource, referencedOnly = false) {
            if (!referencedOnly) capture(resource);
            const { path, chatId, messageId, type } = resource;
            return run((db) => transact(db, async (stores) => {
                if (referencedOnly) ensureOpen();
                else await ensureCurrent(stores, resource);
                const { meta, blobs, refs } = stores;
                const row = await read(meta.get(path));
                ensureOpen();
                if (!row) return null;
                // 离线不能只按路径命中，也不能为已解除关联的消息补引用。
                if (referencedOnly && (row.type !== type || !await read(refs.get([chatId, messageId, path])))) return null;
                const blob = await read(blobs.get(path));
                ensureOpen();
                if (!(blob instanceof Blob) || !blob.size || blob.size !== row.size || row.accessed <= Date.now() - policy.maxAge) {
                    await drop(stores, row);
                    return null;
                }
                meta.put({ ...row, accessed: Date.now() });
                if (!referencedOnly) refs.put({ chatId, messageId, path });
                return blob;
            }));
        }

        function put(resource, blob) {
            capture(resource);
            const { path, type, chatId, messageId } = resource;
            return run(async (db) => {
                ensureOpen();
                if (!(blob instanceof Blob) || !blob.size || blob.size > policy.capacity) return false;
                let free = await available(policy.reserve);
                const save = async (stores) => {
                    await ensureCurrent(stores, resource);
                    const { meta, blobs, refs } = stores;
                    const row = await read(meta.get(path));
                    ensureOpen();
                    if (!row) {
                        if (!await trim(stores, policy, free, blob.size)) return false;
                        ensureOpen();
                        // File 转为普通 Blob，避免缓存上传时的本地文件名等附加信息。
                        blobs.put(blob.slice(0, blob.size, blob.type), path);
                        stores.bytes += blob.size;
                    }
                    meta.put({ ...(row || { path, type, size: blob.size }), accessed: Date.now() });
                    refs.put({ chatId, messageId, path });
                    return true;
                };
                try {
                    return await transact(db, save);
                } catch (error) {
                    if (error?.name !== 'QuotaExceededError') throw error;
                    // 失败事务的淘汰也会回滚，单独回收并提交后最多重试一次。
                    const freed = await transact(db, async (stores) => {
                        await ensureCurrent(stores, resource);
                        const before = stores.bytes;
                        await trim(stores, policy, Math.min(0, free), blob.size);
                        ensureOpen();
                        return before - stores.bytes;
                    });
                    if (!freed) return false;
                    free += freed;
                    return transact(db, save);
                }
            });
        }

        // 打开分区时固定初始版本，并清理过期和超额副本；维护失败不妨碍后续按需访问。
        run(async (db) => {
            const free = await available(policy.reserve);
            await transact(db, (stores) => maintain(stores, policy, free));
        });

        return {
            capture, get, put,
            removeMessage: (chatId, messageId) => remove({ kind: 'message', chatId, messageId }),
            removeChat: (chatId) => remove({ kind: 'chat', chatId }),
            clear: (type = '') => remove({ kind: 'clear', type }),
            getStats: () => run((db) => transact(db, async ({ meta }) => stats(await read(meta.getAll())), 'readonly')),
            reconcile(chatIds) {
                if (!Array.isArray(chatIds) || chatIds.some((id) => typeof id !== 'string' || !id.trim())) {
                    return Promise.reject(new PlatformError('INVALID_ARGUMENT', '会话列表无效'));
                }
                const allowed = new Set(chatIds);
                return run(async (db) => {
                    const notices = await transact(db, async (stores) => {
                        const changes = [];
                        for (const { chatId, active } of await read(stores.state.getAll(prefix('chat')))) {
                            if (active && !allowed.has(chatId)) {
                                changes.push(await invalidate(stores, { kind: 'chat', chatId }));
                            }
                        }
                        return changes;
                    });
                    notices.forEach(publish);
                });
            },
            close() {
                if (closed) return;
                closed = true;
                // 已排队的清理仍须提交和通知其他页，跨登录串行后再关闭旧分区。
                enqueue(() => {
                    channel.close();
                    db?.close();
                });
            },
        };
    }

    return { open };
}
