//! 主窗口单聊收件箱。正文和待确认标志同事务写入，不推进历史同步游标。
use super::{with_store, StoreResult};
use rusqlite::{params, Connection};
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::WebviewWindow;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Operation {
    Save { chat_id: String, records: Vec<Value> },
    Pending { limit: u32 },
    Confirm { chat_id: String, message_ids: Vec<String> },
    Recall { chat_id: String, message_id: String },
}

fn validate(record: &Value, chat: &str, user: &str) -> StoreResult<()> {
    if chat.trim().is_empty() || record["chatId"].as_str() != Some(chat)
        || record["messageId"].as_str().unwrap_or_default().trim().is_empty()
        || record["senderId"].as_str() == Some(user) {
        return Err("Invalid incoming message".into());
    }
    // 不接受任意嵌套对象、凭据或引用摘要。
    for (key, value) in record.as_object().ok_or("Invalid record")? {
        if !matches!(key.as_str(), "chatId" | "messageId" | "senderId" | "chatSeq" | "clientMessageId"
            | "type" | "timestamp" | "replyMessageId" | "forwardMessageId" | "text" | "imageUrl"
            | "imageDescription" | "fileUrl" | "fileName" | "fileSize" | "contentType" | "duration")
            || !(value.is_string() || value.is_number()) {
            return Err("Invalid inbox field".into());
        }
    }
    Ok(())
}

fn execute(db: &mut Connection, owner: &str, operation: Operation) -> StoreResult<Value> {
    let (server, user): (String, String) = serde_json::from_str(owner)?;
    if server.trim().is_empty() || user.trim().is_empty() { return Err("Invalid partition".into()); }
    let tx = db.transaction()?;
    let now = i64::try_from(SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis())?;
    let mut result = Value::Null;
    match operation {
        Operation::Save { chat_id, records } => {
            let mut insert = tx.prepare(
                "INSERT INTO message_inbox(owner,chat,id,body,queued_at) VALUES(?1,?2,?3,?4,?5)
                 ON CONFLICT(owner,chat,id) DO NOTHING"
            )?;
            for record in records {
                validate(&record, &chat_id, &user)?;
                insert.execute(params![owner, chat_id, record["messageId"].as_str(), record.to_string(), now])?;
            }
        }
        Operation::Pending { limit } => {
            if !(1..=100).contains(&limit) { return Err("Invalid inbox limit".into()); }
            let mut query = tx.prepare(
                "SELECT chat,id FROM message_inbox WHERE owner=?1 AND queued_at IS NOT NULL
                 ORDER BY queued_at,rowid LIMIT ?2"
            )?;
            let mut rows = query.query(params![owner, limit])?;
            let mut pending = Vec::new();
            while let Some(row) = rows.next()? {
                pending.push(json!({"chatId": row.get::<_, String>(0)?, "messageId": row.get::<_, String>(1)?}));
            }
            result = Value::Array(pending);
        }
        Operation::Confirm { chat_id, message_ids } => {
            let mut update = tx.prepare(
                "UPDATE message_inbox SET queued_at=NULL,confirmed_at=?4
                 WHERE owner=?1 AND chat=?2 AND id=?3 AND queued_at IS NOT NULL"
            )?;
            for id in message_ids { update.execute(params![owner, chat_id, id, now])?; }
            // 只清理已确认的旧正文，待确认记录与无正文的撤回墓碑均不参与淘汰。
            tx.execute(
                "DELETE FROM message_inbox WHERE rowid IN (
                    SELECT rowid FROM message_inbox WHERE owner=?1 AND confirmed_at IS NOT NULL
                    ORDER BY confirmed_at DESC,rowid DESC LIMIT -1 OFFSET 500)", [owner],
            )?;
        }
        Operation::Recall { chat_id, message_id } => {
            if chat_id.trim().is_empty() || message_id.trim().is_empty() { return Err("Invalid recall".into()); }
            tx.execute(
                "INSERT INTO message_inbox(owner,chat,id) VALUES(?1,?2,?3)
                 ON CONFLICT(owner,chat,id) DO UPDATE SET body=NULL,queued_at=NULL,confirmed_at=NULL",
                params![owner, chat_id, message_id],
            )?;
        }
    }
    tx.commit()?;
    Ok(result)
}

#[tauri::command]
pub async fn message_inbox(window: WebviewWindow, owner: String, operation: Operation) -> Result<Value, String> {
    with_store(window, move |db| execute(db, &owner, operation)).await
}
