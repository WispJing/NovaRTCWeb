//! 仅主窗口可用的 SQLite 消息缓存。按服务端和用户分区，消息与正向游标同事务提交。
use rusqlite::{params, Connection, Transaction};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{Manager, WebviewWindow};

#[cfg(desktop)]
pub mod inbox;
#[cfg(desktop)]
pub mod outbox;

#[derive(Default)]
pub struct MessageStore(Mutex<Option<Connection>>);

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum Operation {
    Heads { chats: Vec<String> },
    Page { before: Option<String>, after: Option<String>, limit: u32 },
    Save { records: Vec<Value>, latest: bool, after: Option<String> },
    Read { ids: Vec<String> },
    Delivered { ids: Vec<String> },
    Recall { id: String },
    Remove,
}

type StoreResult<T> = Result<T, Box<dyn std::error::Error + Send + Sync>>;

fn open(app: &tauri::AppHandle) -> StoreResult<Connection> {
    let dir = app.path().app_local_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    let conn = Connection::open(dir.join("messages.sqlite3"))?;
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA foreign_keys=ON;
         CREATE TABLE IF NOT EXISTS chat_sync (
             owner TEXT NOT NULL, chat TEXT NOT NULL, head INTEGER NOT NULL DEFAULT 0,
             PRIMARY KEY(owner, chat)
         );
         CREATE TABLE IF NOT EXISTS messages (
             owner TEXT NOT NULL, chat TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER,
             reply TEXT, body TEXT, seen INTEGER NOT NULL DEFAULT 0, recalled INTEGER NOT NULL DEFAULT 0,
             PRIMARY KEY(owner, chat, id),
             FOREIGN KEY(owner, chat) REFERENCES chat_sync(owner, chat) ON DELETE CASCADE
         );
         CREATE INDEX IF NOT EXISTS messages_page ON messages(owner, chat, seq DESC);
         CREATE INDEX IF NOT EXISTS messages_reply ON messages(owner, chat, reply) WHERE reply IS NOT NULL;
         CREATE TABLE IF NOT EXISTS message_inbox (
             owner TEXT NOT NULL, chat TEXT NOT NULL, id TEXT NOT NULL, body TEXT,
             queued_at INTEGER, confirmed_at INTEGER, PRIMARY KEY(owner, chat, id)
         );
         CREATE INDEX IF NOT EXISTS inbox_pending ON message_inbox(owner, queued_at) WHERE queued_at IS NOT NULL;
         CREATE INDEX IF NOT EXISTS inbox_confirmed ON message_inbox(owner, confirmed_at) WHERE confirmed_at IS NOT NULL;
         CREATE TABLE IF NOT EXISTS message_outbox (
             owner TEXT NOT NULL, local_id TEXT NOT NULL, body TEXT NOT NULL, frame BLOB,
             lease_owner TEXT, lease_until INTEGER NOT NULL DEFAULT 0,
             PRIMARY KEY(owner, local_id)
         );"
    )?;
    Ok(conn)
}

// 回执和撤回可以先于历史页到达。保留无序号的状态行，避免旧响应使正文或引用复活。
fn recall(tx: &Transaction<'_>, owner: &str, chat: &str, id: &str) -> StoreResult<()> {
    tx.execute(
        "INSERT INTO messages(owner,chat,id,recalled) VALUES(?1,?2,?3,1)
         ON CONFLICT(owner,chat,id) DO UPDATE SET recalled=1,
             body=json_remove(body,'$.messageText','$.content','$.replySummary')",
        params![owner, chat, id],
    )?;
    tx.execute(
        "UPDATE messages SET body=json_set(body,'$.replySummary',json_object('messageId',?3,'recalled',json('true')))
         WHERE owner=?1 AND chat=?2 AND reply=?3 AND recalled=0",
        params![owner, chat, id],
    )?;
    Ok(())
}

fn sequence(value: &str) -> StoreResult<i64> {
    let seq = value.parse::<i64>()?;
    if seq <= 0 { return Err("Invalid sequence".into()); }
    Ok(seq)
}

fn save(tx: &Transaction<'_>, owner: &str, chat: &str, records: Vec<Value>, latest: bool,
        after: Option<String>) -> StoreResult<()> {
    if records.len() > 100 { return Err("Page too large".into()); }
    let boundary = after.as_deref().map(sequence).transpose()?;
    let mut high = boundary.unwrap_or(0);
    let mut insert = tx.prepare(
        "INSERT INTO messages(owner,chat,id,seq,reply,body,seen) VALUES(?1,?2,?3,?4,?5,?6,?7)
         ON CONFLICT(owner,chat,id) DO UPDATE SET seq=excluded.seq, reply=excluded.reply,
             seen=max(messages.seen,excluded.seen),
             body=CASE WHEN messages.recalled THEN json_remove(excluded.body,'$.messageText','$.content','$.replySummary')
                       WHEN json_extract(messages.body,'$.delivered')=1 THEN json_set(excluded.body,'$.delivered',json('true'))
                       ELSE excluded.body END"
    )?;
    for mut record in records {
        if record["chatId"].as_str() != Some(chat) { return Err("Invalid chat".into()); }
        let seq = sequence(record["chatSeq"].as_str().ok_or("Missing sequence")?)?;
        if boundary.is_some() && seq <= high { return Err("Unordered delta".into()); }
        high = high.max(seq);
        let id = record["messageId"].as_str().filter(|s| !s.is_empty()).ok_or("Missing id")?.to_owned();
        let reply = record["replyMessageId"].as_str().filter(|s| !s.is_empty()).map(str::to_owned);
        if record["recalled"] == true {
            recall(tx, owner, chat, &id)?;
        } else if let Some(source) = &reply {
            if record["replySummary"]["recalled"] == true {
                recall(tx, owner, chat, source)?;
            } else if tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM messages WHERE owner=?1 AND chat=?2 AND id=?3 AND recalled=1)",
                params![owner, chat, source], |row| row.get::<_, bool>(0),
            )? {
                record["replySummary"] = json!({"messageId": source, "recalled": true});
            }
        }
        insert.execute(params![owner, chat, id, seq, reply, record.to_string(), record["read"] == true])?;
    }
    // 首屏只负责初始化；之后即使定位、上拉或实时帧先拿到更高序号，也不能越过未提交的页。
    if latest || boundary.is_some() {
        tx.execute("UPDATE chat_sync SET head=?3 WHERE owner=?1 AND chat=?2 AND head=?4",
                   params![owner, chat, high, boundary.unwrap_or(0)])?;
    }
    Ok(())
}

fn execute(conn: &mut Connection, owner: &str, chat: &str, operation: Operation) -> StoreResult<Value> {
    let tx = conn.transaction()?;
    if matches!(&operation, Operation::Save { .. } | Operation::Recall { .. } | Operation::Read { .. }
        | Operation::Delivered { .. }) {
        tx.execute("INSERT OR IGNORE INTO chat_sync(owner,chat) VALUES(?1,?2)", params![owner, chat])?;
    }
    let mut result = Value::Null;
    match operation {
        Operation::Heads { chats } => {
            // 仅在完整会话列表成功返回后清理离群或已失去访问权的记录。
            tx.execute("DELETE FROM chat_sync WHERE owner=?1 AND chat NOT IN (SELECT value FROM json_each(?2))",
                       params![owner, serde_json::to_string(&chats)?])?;
            let mut query = tx.prepare("SELECT chat,head FROM chat_sync WHERE owner=?1 AND head>0")?;
            let mut heads = serde_json::Map::new();
            let mut rows = query.query([owner])?;
            while let Some(row) = rows.next()? {
                heads.insert(row.get(0)?, Value::String(row.get::<_, i64>(1)?.to_string()));
            }
            result = Value::Object(heads);
        }
        Operation::Page { before, after, limit } => {
            if !(1..=100).contains(&limit) { return Err("Invalid page size".into()); }
            // 两个方向都使用 messages_page 索引；只读翻页不改变 chat_sync.head。
            let (sql, boundary) = if let Some(after) = after {
                if before.is_some() { return Err("Conflicting page cursors".into()); }
                ("SELECT body,seen,recalled FROM messages WHERE owner=?1 AND chat=?2
                  AND seq>?3 ORDER BY seq ASC LIMIT ?4", sequence(&after)?)
            } else {
                let before = before.as_deref().map(sequence).transpose()?;
                ("SELECT body,seen,recalled FROM messages WHERE owner=?1 AND chat=?2
                  AND seq<=?3 ORDER BY seq DESC LIMIT ?4", before.map_or(i64::MAX, |seq| seq - 1))
            };
            let mut query = tx.prepare(sql)?;
            let mut rows = query.query(params![owner, chat, boundary, limit])?;
            let mut records = Vec::new();
            while let Some(row) = rows.next()? {
                let mut record: Value = serde_json::from_str(&row.get::<_, String>(0)?)?;
                record["read"] = Value::Bool(row.get(1)?);
                record["recalled"] = Value::Bool(row.get(2)?);
                records.push(record);
            }
            let head = tx.query_row("SELECT coalesce(max(head),0) FROM chat_sync WHERE owner=?1 AND chat=?2",
                                    params![owner, chat], |row| row.get::<_, i64>(0))?;
            result = json!({"records": records, "head": head.to_string()});
        }
        Operation::Remove => {
            tx.execute("DELETE FROM chat_sync WHERE owner=?1 AND chat=?2", params![owner, chat])?;
        }
        Operation::Save { records, latest, after } => save(&tx, owner, chat, records, latest, after)?,
        Operation::Recall { id } => recall(&tx, owner, chat, &id)?,
        Operation::Delivered { ids } => {
            // 先到的回执无序号，不参与分页；历史页写入时保留已送达标记。
            let mut update = tx.prepare(
                "INSERT INTO messages(owner,chat,id,body) VALUES(?1,?2,?3,json_object('delivered',json('true')))
                 ON CONFLICT(owner,chat,id) DO UPDATE SET body=json_set(coalesce(body,'{}'),'$.delivered',json('true'))
                 WHERE recalled=0"
            )?;
            for id in ids { update.execute(params![owner, chat, id])?; }
        }
        Operation::Read { ids } => {
            let mut update = tx.prepare(
                "INSERT INTO messages(owner,chat,id,seen) VALUES(?1,?2,?3,1)
                 ON CONFLICT(owner,chat,id) DO UPDATE SET seen=1"
            )?;
            for id in ids { update.execute(params![owner, chat, id])?; }
        }
    }
    tx.commit()?;
    Ok(result)
}

// 共用连接与串行锁，但待发记录独立于可清理的历史缓存，不能被会话列表刷新级联删除。
async fn with_store(window: WebviewWindow, run: impl FnOnce(&mut Connection) -> StoreResult<Value> + Send + 'static)
    -> Result<Value, String> {
    if window.label() != "main" { return Err("Invalid message store caller".into()); }
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || -> StoreResult<Value> {
        let state = app.state::<MessageStore>();
        let mut db = state.0.lock().map_err(|_| "Message store unavailable")?;
        if db.is_none() { *db = Some(open(&app)?); }
        run(db.as_mut().ok_or("Message store unavailable")?)
    }).await.map_err(|_| "Message store task failed".to_string())?
        .map_err(|_| "Message store unavailable".to_string())
}

#[tauri::command]
pub async fn message_cache(window: WebviewWindow, owner: String, chat: String, operation: Operation)
    -> Result<Value, String> {
    if owner.is_empty() { return Err("Invalid message cache caller".into()); }
    with_store(window, move |db| execute(db, &owner, &chat, operation)).await
}
