//! 桌面主窗口待发队列。账号分区沿用历史缓存键，原始消息帧作为 BLOB，不随重试预算更新而改写。
use super::{with_store, StoreResult};
use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::WebviewWindow;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Operation {
    List,
    Add { record: Map<String, Value> },
    Claim { local_id: String, lease_owner: String, lease_ms: i64 },
    Update { local_id: String, lease_owner: String, patch: Map<String, Value> },
    Release { local_id: String, lease_owner: String },
    Confirm { local_id: String, message_id: String, status: String },
    Remove { local_id: String },
}

// 只允许重试元数据，不接受连接对象、凭据、嵌套任意数据或修改原始帧的补丁。
fn validate_metadata(fields: &Map<String, Value>) -> StoreResult<()> {
    for (key, value) in fields {
        let valid = match key.as_str() {
            "attempts" => value.is_u64(),
            "deadline" | "nextRetryAt" => value.is_null() || value.is_u64(),
            "status" | "lastError" => value.is_null() || value.is_string(),
            "safe" => value.is_boolean(),
            _ => false,
        };
        if !valid { return Err("Invalid outbox field".into()); }
    }
    Ok(())
}

fn read_record(row: &Row<'_>) -> StoreResult<Value> {
    let mut value: Value = serde_json::from_str(&row.get::<_, String>(0)?)?;
    if let Some(frame) = row.get::<_, Option<Vec<u8>>>(1)? {
        value["frame"] = Value::from(frame);
    }
    value["leaseOwner"] = Value::from(row.get::<_, Option<String>>(2)?);
    value["leaseUntil"] = Value::from(row.get::<_, i64>(3)?);
    Ok(value)
}

fn execute(db: &mut Connection, owner: &str, operation: Operation) -> StoreResult<Value> {
    let (server, user_id): (String, String) = serde_json::from_str(owner)?;
    if server.trim().is_empty() || user_id.trim().is_empty() { return Err("Invalid partition".into()); }
    // 对读写操作先获取 SQLite 写锁再取时间。不同进程同时启动时也不能重复抢占同一租约。
    let behavior = if matches!(operation, Operation::List) {
        TransactionBehavior::Deferred
    } else {
        TransactionBehavior::Immediate
    };
    let tx = db.transaction_with_behavior(behavior)?;
    let now = i64::try_from(SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis())?;
    let result = match operation {
        Operation::List => {
            let mut query = tx.prepare(
                "SELECT body,frame,lease_owner,lease_until FROM message_outbox WHERE owner=?1"
            )?;
            let mut rows = query.query([owner])?;
            let mut records = Vec::new();
            while let Some(row) = rows.next()? { records.push(read_record(row)?); }
            Value::Array(records)
        }
        Operation::Add { mut record } => {
            let local_id = record.remove("localId").ok_or("Missing local ID")?;
            let chat_id = record.remove("chatId").ok_or("Missing chat ID")?;
            let frame: Vec<u8> = serde_json::from_value(record.remove("frame").ok_or("Missing frame")?)?;
            let created_at = record.remove("createdAt").ok_or("Missing creation time")?;
            if local_id.as_str().unwrap_or_default().trim().is_empty()
                || chat_id.as_str().unwrap_or_default().trim().is_empty()
                || frame.is_empty() || !created_at.is_u64()
                || record.remove("userId").is_some_and(|id| id != user_id) {
                return Err("Invalid outbox record".into());
            }
            validate_metadata(&record)?;
            let mut body = Value::Object(record);
            body["localId"] = local_id;
            body["chatId"] = chat_id;
            body["userId"] = Value::String(user_id);
            body["createdAt"] = created_at;
            tx.execute(
                "INSERT INTO message_outbox(owner,local_id,body,frame) VALUES(?1,?2,?3,?4)",
                params![owner, body["localId"].as_str(), body.to_string(), frame],
            )?;
            Value::Null
        }
        Operation::Claim { local_id, lease_owner, lease_ms } => {
            if lease_ms <= 0 || lease_owner.trim().is_empty() { return Err("Invalid lease".into()); }
            let until = now.checked_add(lease_ms).ok_or("Invalid lease duration")?;
            let mut query = tx.prepare(
                "UPDATE message_outbox SET lease_owner=?3,lease_until=?4
                 WHERE owner=?1 AND local_id=?2 AND frame IS NOT NULL AND (lease_owner=?3 OR lease_until<=?5)
                 RETURNING body,frame,lease_owner,lease_until"
            )?;
            let mut rows = query.query(params![owner, local_id, lease_owner, until, now])?;
            rows.next()?.map(read_record).transpose()?.unwrap_or(Value::Null)
        }
        Operation::Update { local_id, lease_owner, patch } => {
            validate_metadata(&patch)?;
            let body: Option<String> = tx.query_row(
                "SELECT body FROM message_outbox WHERE owner=?1 AND local_id=?2 AND frame IS NOT NULL
                 AND lease_owner=?3 AND lease_until>?4",
                params![owner, local_id, lease_owner, now], |row| row.get(0),
            ).optional()?;
            if let Some(body) = body {
                let mut fields: Map<String, Value> = serde_json::from_str(&body)?;
                fields.extend(patch);
                tx.execute("UPDATE message_outbox SET body=?3 WHERE owner=?1 AND local_id=?2",
                           params![owner, local_id, serde_json::to_string(&fields)?])?;
                Value::Bool(true)
            } else {
                Value::Bool(false)
            }
        }
        Operation::Release { local_id, lease_owner } => Value::Bool(tx.execute(
            "UPDATE message_outbox SET lease_owner=NULL,lease_until=0
             WHERE owner=?1 AND local_id=?2 AND frame IS NOT NULL AND lease_owner=?3 AND lease_until>?4",
            params![owner, local_id, lease_owner, now],
        )? == 1),
        Operation::Confirm { local_id, message_id, status } => {
            if message_id.trim().is_empty() || !matches!(status.as_str(), "SENT" | "RECALLED") {
                return Err("Invalid confirmation".into());
            }
            // 确认不要求持有租约；仅保留标识与最终状态，已撤回消息不能被迟到的回显覆盖。
            let marker = json!({"localId": local_id, "userId": user_id, "messageId": message_id});
            Value::Bool(tx.execute(
                "UPDATE message_outbox SET frame=NULL,lease_owner=NULL,lease_until=0,
                     body=json_set(?3,'$.chatId',json_extract(body,'$.chatId'),'$.status',
                         CASE WHEN json_extract(body,'$.status')='RECALLED' THEN 'RECALLED' ELSE ?4 END)
                 WHERE owner=?1 AND local_id=?2 AND (frame IS NOT NULL OR json_extract(body,'$.messageId')=?5)",
                params![owner, local_id, marker.to_string(), status, message_id],
            )? == 1)
        }
        Operation::Remove { local_id } => {
            tx.execute("DELETE FROM message_outbox WHERE owner=?1 AND local_id=?2", params![owner, local_id])?;
            Value::Null
        }
    };
    tx.commit()?;
    Ok(result)
}

#[tauri::command]
pub async fn message_outbox(window: WebviewWindow, owner: String, operation: Operation) -> Result<Value, String> {
    with_store(window, move |db| execute(db, &owner, operation)).await
}
