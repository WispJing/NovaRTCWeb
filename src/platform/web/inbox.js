// 每个服务和账号独立建库。正文与待确认索引同步提交，撤回只保留键，迟到的保存不能覆盖墓碑。
import { PlatformError } from '../errors.js';

function connect(owner) {
    return new Promise((resolve, reject) => {
        if (!globalThis.indexedDB) throw new PlatformError('UNSUPPORTED', '当前环境不支持收件箱');
        const request = globalThis.indexedDB.open(`novartc-inbox:${owner}`, 2);
        let blocked = false;
        request.onupgradeneeded = ({ oldVersion }) => {
            request.result.createObjectStore('metadata');
            if (!oldVersion) {
                const store = request.result.createObjectStore('messages', { keyPath: ['chatId', 'messageId'] });
                store.createIndex('pending', 'queuedAt');
                store.createIndex('confirmed', 'confirmedAt');
                return;
            }
            // 旧 ACK 只确认账号。仅重排仍有正文的已确认收件，不碰待确认记录及撤回墓碑。
            const store = request.transaction.objectStore('messages');
            const confirmed = store.index('confirmed').getAll();
            confirmed.onsuccess = () => {
                const queuedAt = Date.now();
                for (const entry of confirmed.result) {
                    if (!entry.body) continue;
                    delete entry.confirmedAt;
                    store.put({ ...entry, queuedAt });
                }
            };
        };
        request.onblocked = () => {
            blocked = true;
            reject(new PlatformError('BUSY', '其他窗口正在占用收件箱'));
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

function trimConfirmed(store) {
    const index = store.index('confirmed');
    const count = index.count();
    count.onsuccess = () => {
        const excess = count.result - 500;
        if (excess <= 0) return;
        const keys = index.getAllKeys(undefined, excess);
        keys.onsuccess = () => keys.result.forEach((key) => store.delete(key));
    };
}

function transact(db, { op, chatId, records, messageId, messageIds, limit, candidate, deviceId }) {
    return new Promise((resolve, reject) => {
        const stores = op === 'pending' || op === 'confirm' ? ['messages', 'metadata'] : ['messages'];
        const tx = db.transaction(stores, 'readwrite', { durability: 'strict' });
        const store = tx.objectStore('messages');
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error || new PlatformError('IO_ERROR', '收件事务已中止'));
        if (op === 'pending') {
            // 读写事务在多标签页间串行，竞争建档时只有第一个候选值会落盘。
            result = {};
            const metadata = tx.objectStore('metadata');
            const identity = metadata.get('deviceId');
            identity.onsuccess = () => {
                if (identity.result === undefined) metadata.add(candidate, 'deviceId');
                result.deviceId = identity.result === undefined ? candidate : identity.result;
            };
            const request = store.index('pending').getAllKeys(undefined, limit);
            request.onsuccess = () => {
                result.pending = request.result.map(([chatId, messageId]) => ({ chatId, messageId }));
            };
        } else if (op === 'recall') {
            store.put({ chatId, messageId });
        } else if (op === 'save') {
            const queuedAt = Date.now();
            for (const [id, body] of new Map(records.map((record) => [record.messageId, record]))) {
                const request = store.getKey([chatId, id]);
                request.onsuccess = () => {
                    if (!request.result) store.add({ chatId, messageId: id, body, queuedAt });
                };
            }
        } else if (op === 'confirm') {
            const identity = tx.objectStore('metadata').get('deviceId');
            identity.onsuccess = () => {
                if (identity.result !== deviceId) tx.abort();
            };
            const confirmedAt = Date.now();
            let remaining = messageIds.length;
            for (const id of messageIds) {
                const request = store.get([chatId, id]);
                request.onsuccess = () => {
                    const entry = request.result;
                    if (entry?.queuedAt !== undefined) {
                        delete entry.queuedAt;
                        store.put({ ...entry, confirmedAt });
                    }
                    // 所有 put 入队后再统计；只淘汰已确认正文，不删除待确认或撤回标记。
                    if (--remaining === 0) trimConfirmed(store);
                };
            }
        }
    });
}

export function openInbox(owner) {
    let db;
    return {
        async run(operation) {
            db ??= await connect(owner);
            try {
                return await transact(db, operation);
            } catch (error) {
                db.close();
                db = null;
                throw error;
            }
        },
        close() { db?.close(); },
    };
}
