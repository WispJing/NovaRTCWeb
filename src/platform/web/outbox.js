// 浏览器按服务与账号独立建库，消息帧通过结构化克隆保存，不持久化连接凭据。
import { PlatformError, platformError } from '../errors.js';

function requireId(value) {
    if (typeof value !== 'string' || !value.trim()) {
        throw new PlatformError('INVALID_ARGUMENT', '待发队列标识不能为空');
    }
}

function prepareFields(fields, userId) {
    if (!fields || typeof fields !== 'object' || (fields.userId !== undefined && fields.userId !== userId)) {
        throw new PlatformError('INVALID_ARGUMENT', '待发记录与当前账号不匹配');
    }
    const data = { ...fields };
    // 仅接受普通消息数据，避免调用方误把内存中的连接状态一并传入。
    const seen = new Set();
    function check(value) {
        if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || seen.has(value)) return;
        seen.add(value);
        for (const [key, item] of Object.entries(value)) {
            if (/token$|^authorization$|^password$/i.test(key)) {
                throw new PlatformError('INVALID_ARGUMENT', '待发记录不能包含认证凭据');
            }
            check(item);
        }
    }
    check(data);
    // 子视图的底层缓冲区可能含有其他帧，只保存当前消息对应的字节。
    if (data.frame instanceof Uint8Array) data.frame = new Uint8Array(data.frame);
    return data;
}

function openDatabase(userId) {
    return new Promise((resolve, reject) => {
        if (!globalThis.indexedDB) throw new PlatformError('UNSUPPORTED', '当前环境不支持待发消息存储');
        const partitionKey = JSON.stringify([import.meta.env.VITE_API_BASE || window.location.origin, userId]);
        const request = globalThis.indexedDB.open(`novartc-outbox:${partitionKey}`, 1);
        let blocked = false;
        request.onupgradeneeded = () => {
            request.result.createObjectStore('messages', { keyPath: 'localId' });
        };
        request.onblocked = () => {
            blocked = true;
            reject(new PlatformError('BUSY', '其他窗口正在占用待发队列'));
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

// request 成功后仍可能因配额等原因回滚，只有事务提交才允许业务层继续发送。
function transact(db, mode, run) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('messages', mode, mode === 'readwrite' ? { durability: 'strict' } : {});
        let result;
        let failure;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure || tx.error || new PlatformError('UNAVAILABLE', '待发队列事务已中止'));
        const store = tx.objectStore('messages');
        const { request, apply } = run(store);
        request.onsuccess = () => {
            try {
                result = apply ? apply(request.result, store) : request.result;
            } catch (error) {
                failure = error;
                tx.abort();
            }
        };
    }).catch((error) => { throw platformError(error); });
}

function partition(db, userId) {
    // 读取、判断租约及写回在同一读写事务内完成，不能跨 await 后再开事务更新。
    function change(localId, owner, apply) {
        requireId(localId);
        requireId(owner);
        return transact(db, 'readwrite', (store) => ({ request: store.get(localId), apply }));
    }

    function updateOwned(localId, owner, patch, release) {
        return change(localId, owner, (record, store) => {
            if (!record || record.messageId || record.leaseOwner !== owner || record.leaseUntil <= Date.now()) return false;
            store.put({ ...record, ...patch, userId, localId,
                leaseOwner: release ? null : owner, leaseUntil: release ? 0 : record.leaseUntil });
            return true;
        });
    }

    return {
        async add(record) {
            requireId(record?.localId);
            const fields = prepareFields(record, userId);
            await transact(db, 'readwrite', (store) => ({
                request: store.add({ ...fields, userId, leaseOwner: null, leaseUntil: 0 }),
            }));
        },
        async list() {
            return transact(db, 'readonly', (store) => ({ request: store.getAll() }));
        },
        async claim(localId, owner, leaseMs) {
            if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0) {
                throw new PlatformError('INVALID_ARGUMENT', '待发队列租约时长无效');
            }
            return change(localId, owner, (record, store) => {
                const now = Date.now();
                if (!record || record.messageId || (record.leaseOwner !== owner && record.leaseUntil > now)) return null;
                record.leaseOwner = owner;
                record.leaseUntil = now + leaseMs;
                store.put(record);
                return record;
            });
        },
        async update(localId, owner, patch) {
            return updateOwned(localId, owner, prepareFields(patch, userId), false);
        },
        async release(localId, owner) {
            return updateOwned(localId, owner, {}, true);
        },
        async confirm(localId, messageId, status) {
            requireId(localId);
            requireId(messageId);
            if (status !== 'SENT' && status !== 'RECALLED') {
                throw new PlatformError('INVALID_ARGUMENT', '待发消息确认状态无效');
            }
            // 先提交不含正文的确认记录，再由调用方删除。即便中途退出也不会重发或恢复撤回原文。
            return transact(db, 'readwrite', (store) => ({
                request: store.get(localId),
                apply(record, target) {
                    if (!record || (record.messageId && record.messageId !== messageId)) return false;
                    target.put({
                        localId, userId, chatId: record.chatId, messageId,
                        status: record.status === 'RECALLED' ? 'RECALLED' : status,
                        leaseOwner: null, leaseUntil: 0,
                    });
                    return true;
                },
            }));
        },
        async remove(localId) {
            // 其他窗口也可能先收到服务端确认，删除不要求持有发送租约。
            requireId(localId);
            await transact(db, 'readwrite', (store) => ({ request: store.delete(localId) }));
        },
        close() {
            db.close();
        },
    };
}

export function createOutbox() {
    return {
        async open(userId) {
            requireId(userId);
            try {
                return partition(await openDatabase(userId), userId);
            } catch (error) {
                throw platformError(error);
            }
        },
    };
}
