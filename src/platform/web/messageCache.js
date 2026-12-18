// 每个服务和账号独立建库。消息按 chatSeq 排序，只有顺序同步能在同一事务推进 head 和 count。
import { PlatformError, platformError } from '../errors.js';

function connect(owner) {
    return new Promise((resolve, reject) => {
        if (!globalThis.indexedDB) throw new PlatformError('UNSUPPORTED', '当前环境不支持本地消息缓存');
        const request = globalThis.indexedDB.open(`novartc-history:${owner}`, 1);
        let blocked = false;
        request.onupgradeneeded = () => {
            const db = request.result;
            db.createObjectStore('sync', { keyPath: 'chatId' });
            const messages = db.createObjectStore('messages', { keyPath: ['chatId', 'messageId'] });
            messages.createIndex('page', ['chatId', 'seq']);
            messages.createIndex('reply', ['chatId', 'body.replyMessageId']);
        };
        request.onblocked = () => {
            blocked = true;
            reject(new PlatformError('BUSY', '其他窗口正在占用消息缓存'));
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

function scan(request, visit) {
    return new Promise((resolve, reject) => {
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            try {
                const cursor = request.result;
                if (!cursor || visit(cursor) === false) return resolve();
                cursor.continue();
            } catch (error) {
                reject(error);
            }
        };
    });
}

// 事务内只等待本事务的 IDB 请求。写请求成功后仍可能因配额不足回滚，必须等到提交才返回。
async function transact(db, mode, operation) {
    const tx = db.transaction(['sync', 'messages'], mode, mode === 'readwrite' ? { durability: 'strict' } : {});
    const done = new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error || new PlatformError('IO_ERROR', '消息缓存事务已中止'));
    });
    try {
        const result = await operation(tx.objectStore('sync'), tx.objectStore('messages'));
        await done;
        return result;
    } catch (error) {
        try { tx.abort(); } catch { /* 事务已中止 */ }
        await done.catch(() => {});
        throw error;
    }
}

// 用定宽字符串索引有符号 long 的正数范围，不转换为可能丢失精度的 JS Number。
function sequence(value, allowZero = false) {
    if (typeof value !== 'string' || !(/^[1-9]\d{0,18}$/.test(value) || (allowZero && value === '0'))
        || (value.length === 19 && value > '9223372036854775807')) {
        throw new PlatformError('INVALID_ARGUMENT', '消息序号无效');
    }
    return value.padStart(19, '0');
}

async function progress(sync, chatId) {
    const state = await read(sync.get(chatId));
    if (!state) return { chatId, head: '0', count: 0 };
    sequence(state.head, true);
    if (!Number.isSafeInteger(state.count) || state.count < 0) throw new PlatformError('IO_ERROR', '同步计数无效');
    return state;
}

async function page(sync, messages, chatId, { before, after, limit }) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || (before != null && after != null)) {
        throw new PlatformError('INVALID_ARGUMENT', '消息分页参数无效');
    }
    const lower = after == null ? [chatId] : [chatId, sequence(String(after), true)];
    const upper = before == null ? [chatId, []] : [chatId, sequence(String(before))];
    const range = IDBKeyRange.bound(lower, upper, true, true);
    const records = [];
    const { head, count } = await progress(sync, chatId);
    await scan(messages.index('page').openCursor(range, after == null ? 'prev' : 'next'), (cursor) => {
        records.push(cursor.value.body);
        return records.length < limit;
    });
    return { records, head, count };
}

function redact(body) {
    body.recalled = true;
    delete body.messageText;
    delete body.content;
    delete body.replySummary;
}

// 先到的回执和撤回也写入主键，但没有 seq，不会被分页索引选中。
async function entry(messages, chatId, messageId) {
    return await read(messages.get([chatId, messageId])) || { chatId, messageId, body: {} };
}

async function recall(messages, chatId, messageId) {
    const row = await entry(messages, chatId, messageId);
    redact(row.body);
    messages.put(row);
    await scan(messages.index('reply').openCursor([chatId, messageId]), (cursor) => {
        const reply = cursor.value;
        if (!reply.body.recalled) {
            reply.body.replySummary = { messageId, recalled: true };
            cursor.update(reply);
        }
    });
}

async function save(sync, messages, chatId, records, { after = null, count = 0 }) {
    const state = await progress(sync, chatId);
    if (after !== null && (state.head !== after || state.count !== count)) return false;
    if (!Array.isArray(records) || records.length > 100
        || (after !== null && !Number.isSafeInteger(count + records.length))) {
        throw new PlatformError('INVALID_ARGUMENT', '消息页大小或计数无效');
    }
    const ids = new Set();
    const recalls = new Set();
    let previous = after === null ? null : sequence(after, true);
    for (const record of records) {
        const { messageId, chatSeq, replyMessageId } = record;
        const seq = sequence(chatSeq);
        if (chatId !== record.chatId || typeof messageId !== 'string' || !messageId || ids.has(messageId)
            || (after !== null && seq <= previous)) {
            throw new PlatformError('INVALID_ARGUMENT', '消息页内容或顺序无效');
        }
        previous = seq;
        ids.add(messageId);
        if (record.recalled) recalls.add(messageId);
        if (replyMessageId && record.replySummary?.recalled) recalls.add(replyMessageId);
    }
    // 串行处理整页墓碑：若两条撤回消息互相引用，摘要更新不能覆盖另一条消息刚写入的墓碑。
    for (const id of recalls) await recall(messages, chatId, id);
    await Promise.all(records.map(async (record) => {
        const { messageId, chatSeq, replyMessageId } = record;
        const { body: old } = await entry(messages, chatId, messageId);
        const body = { ...record, read: !!(old.read || record.read), recalled: !!(old.recalled || record.recalled) };
        if (old.delivered) body.delivered = true;
        if (body.recalled) redact(body);
        else if (replyMessageId && (await entry(messages, chatId, replyMessageId)).body.recalled) {
            body.replySummary = { messageId: replyMessageId, recalled: true };
        }
        messages.put({ chatId, messageId, seq: sequence(chatSeq), body });
    }));
    if (after !== null && records.length) {
        state.head = records.at(-1).chatSeq;
        state.count += records.length;
    }
    sync.put(state);
    return true;
}

function remove(sync, messages, chatId) {
    sync.delete(chatId);
    messages.delete(IDBKeyRange.bound([chatId], [chatId, []]));
}

export function createMessageCache() {
    let queue = Promise.resolve();

    function open(userId) {
        const owner = JSON.stringify([import.meta.env.VITE_API_BASE || window.location.origin, userId]);
        let db;
        let closed = false;

        function run(operation, mode = 'readwrite') {
            if (closed) return Promise.reject(new PlatformError('UNAVAILABLE', '消息存储已关闭'));
            const task = queue.then(async () => {
                db ??= await connect(owner);
                return transact(db, mode, operation);
            }).catch((error) => { throw platformError(error, 'IO_ERROR'); });
            queue = task.catch(() => {});
            return task;
        }

        function mark(chatId, ids, field) {
            const unique = [...new Set(ids)];
            return run(async (sync, messages) => {
                sync.put(await progress(sync, chatId));
                await Promise.all(unique.map(async (id) => {
                    const row = await entry(messages, chatId, id);
                    if (field === 'delivered' && row.body.recalled) return;
                    row.body[field] = true;
                    messages.put(row);
                }));
            });
        }

        return {
            page: (chat, options) => run((sync, messages) => page(sync, messages, chat, options), 'readonly'),
            save: (chat, records, options = {}) => run((sync, messages) => save(sync, messages, chat, records, options)),
            reset: (chatId, after, count) => run(async (sync) => {
                const state = await progress(sync, chatId);
                if (state.head !== after || state.count !== count) return false;
                sync.put({ chatId, head: '0', count: 0 });
                return true;
            }),
            heads: (chats) => run(async (sync, messages) => {
                if (!Array.isArray(chats) || chats.some((id) => typeof id !== 'string' || !id)) {
                    throw new PlatformError('INVALID_ARGUMENT', '会话列表无效');
                }
                const allowed = new Set(chats);
                const heads = new Map();
                for (const { chatId, head } of await read(sync.getAll())) {
                    if (!allowed.has(chatId)) remove(sync, messages, chatId);
                    else if (head !== '0') heads.set(chatId, head);
                }
                return Object.fromEntries(heads);
            }),
            markRead: (chat, ids) => mark(chat, ids, 'read'),
            markDelivered: (chat, ids) => mark(chat, ids, 'delivered'),
            recall: (chat, id) => run(async (sync, messages) => {
                sync.put(await progress(sync, chat));
                await recall(messages, chat, id);
            }),
            remove: (chat) => run((sync, messages) => remove(sync, messages, chat)),
            close() {
                // 跨登录串行，已入队的撤回和清除提交后再释放旧连接。
                closed = true;
                queue = queue.then(() => db?.close());
            },
        };
    }

    return { open };
}
