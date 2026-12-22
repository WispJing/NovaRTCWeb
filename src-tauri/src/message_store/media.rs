//! Windows 主窗媒体缓存。只接收代理对象标识和完整字节，不接受本地路径，也不代发网络请求。
//! 用独立锁串行化文件与索引的两阶段操作；仅在访问 SQLite 时短暂借用消息库连接。
mod crypto;
use self::crypto::{Cipher, OVERHEAD};
use super::{open, MessageStore, StoreResult};
use rusqlite::{params, Connection, OptionalExtension, Params, Transaction};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap, fs::{self, File, Metadata}, io::{self, Read, Write},
    os::windows::{ffi::OsStrExt, fs::{MetadataExt, OpenOptionsExt}}, path::{Path, PathBuf},
    ptr::null_mut, sync::Mutex, time::{SystemTime, UNIX_EPOCH},
};
use tauri::{ipc::{InvokeBody, Request, Response}, AppHandle, Manager, WebviewWindow};
use windows_sys::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT,
};

const MAX_FILE: usize = 20 * 1024 * 1024;
const MAX_STORED: usize = MAX_FILE + OVERHEAD;
const MAX_HEADER: usize = 16 * 1024;
const CAPACITY: u64 = 5 * 1024 * 1024 * 1024;
const EXPIRES: i64 = 90 * 24 * 60 * 60 * 1000;
const RESERVE: u64 = 32 * 1024 * 1024; // 不让缓存占用消息库、待发队列所需的最后一点空间。

// 独立懒初始化。媒体表异常时，不让消息库的 open、收件箱或历史同步一起失效。
const SCHEMA: &str = "
    CREATE TABLE IF NOT EXISTS media_cache_keys (
        owner TEXT PRIMARY KEY NOT NULL, wrapped_key BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS media_cache (
        owner TEXT NOT NULL, cache_key TEXT NOT NULL, remote_path TEXT NOT NULL,
        media_type TEXT NOT NULL, file_size INTEGER NOT NULL CHECK(file_size > 0),
        content_type TEXT NOT NULL, content_hash TEXT NOT NULL,
        cipher_version INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, last_access_at INTEGER NOT NULL,
        PRIMARY KEY(owner, cache_key)
    );
    CREATE INDEX IF NOT EXISTS media_cache_lru ON media_cache(owner, last_access_at);
    CREATE TABLE IF NOT EXISTS media_message_ref (
        owner TEXT NOT NULL, chat_id TEXT NOT NULL, message_id TEXT NOT NULL, cache_key TEXT NOT NULL,
        PRIMARY KEY(owner, chat_id, message_id, cache_key),
        FOREIGN KEY(owner, cache_key) REFERENCES media_cache(owner, cache_key) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS media_ref_by_key ON media_message_ref(owner, cache_key);";

fn initialize(db: &mut Connection) -> StoreResult<()> {
    let tx = db.transaction()?;
    tx.execute_batch(SCHEMA)?;
    let versioned: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('media_cache') WHERE name='cipher_version')",
        [], |row| row.get(0),
    )?;
    if !versioned {
        tx.execute_batch("ALTER TABLE media_cache ADD COLUMN cipher_version INTEGER NOT NULL DEFAULT 0")?;
    }
    Ok(tx.commit()?)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Resource {
    chat_id: String,
    message_id: String,
    path: String,
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    referenced_only: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Header {
    owner: String,
    resource: Resource,
    content_type: String,
    size: usize,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Operation {
    Maintain,
    RemoveMessage { chat_id: String, message_id: String },
    RemoveChat { chat_id: String },
    Reconcile { chat_ids: Vec<String> },
    Clear { kind: String },
    GetStats,
}

fn digest(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn valid_key(key: &str) -> bool {
    key.len() == 64 && key.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn valid_kind(kind: &str) -> bool {
    matches!(kind, "image" | "video" | "audio" | "file")
}

fn valid_mime(mime: &str) -> bool {
    mime.len() <= u8::MAX as usize && mime.bytes().all(|b| (32..=126).contains(&b))
}

impl Resource {
    fn key(&self, owner: &str) -> StoreResult<String> {
        let object = self.path.strip_prefix("/api/file/object/").ok_or("Invalid media path")?;
        if !valid_kind(&self.kind) || self.chat_id.trim().is_empty() || self.message_id.trim().is_empty()
            || self.path.len() > 1024 || !object.contains('/') || !object.split('/').all(|part| {
                !matches!(part, "" | "." | "..")
                    && part.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
            }) {
            return Err("Invalid media resource".into());
        }
        Ok(digest(&serde_json::to_vec(&(owner, &self.path))?))
    }

    fn attach(&self, tx: &Transaction<'_>, owner: &str, key: &str) -> StoreResult<()> {
        tx.execute(
            "INSERT OR IGNORE INTO media_message_ref(owner,chat_id,message_id,cache_key) VALUES(?1,?2,?3,?4)",
            params![owner, self.chat_id, self.message_id, key],
        )?;
        Ok(())
    }
}

struct Cache {
    app: AppHandle,
    owner: String,
    root: PathBuf,
    now: i64,
}

fn regular(metadata: &Metadata) -> bool {
    metadata.is_file() && metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
}

fn available(dir: &Path) -> io::Result<u64> {
    let path: Vec<u16> = dir.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut bytes = 0;
    // 目录是已验证的本地分区，UTF-16 缓冲区与输出在整个同步调用期间有效。
    if unsafe { GetDiskFreeSpaceExW(path.as_ptr(), &mut bytes, null_mut(), null_mut()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(bytes)
}

fn persist(dir: &Path, key: &str, bytes: &[u8]) -> io::Result<()> {
    let mut temp = tempfile::Builder::new().prefix("media-").suffix(".part").tempfile_in(dir)?;
    temp.write_all(bytes)?;
    temp.as_file().sync_all()?;
    temp.persist(dir.join(key)).map_err(|e| e.error)?;
    Ok(())
}

fn deleted_keys(db: &Connection, sql: &str, values: impl Params) -> StoreResult<Vec<String>> {
    let mut query = db.prepare(sql)?;
    let rows = query.query_map(values, |row| row.get(0))?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

impl Cache {
    // MEDIA_IO 已串行化本地命令。密钥只在本次原生操作中使用，DPAPI 调用不占用消息库锁。
    fn cipher(&self, create: bool) -> StoreResult<Cipher> {
        let wrapped = self.db(|db| Ok(db.query_row(
            "SELECT wrapped_key FROM media_cache_keys WHERE owner=?1", [&self.owner],
            |row| row.get::<_, Vec<u8>>(0),
        ).optional()?))?;
        if let Some(mut bytes) = wrapped {
            // 解封失败可能只是当前 Windows 身份不匹配，不能覆盖原密钥或删除整批缓存。
            return Cipher::unlock(&self.owner, &mut bytes);
        }
        if !create { return Err("Missing media key".into()); }
        let (cipher, protected) = Cipher::generate(&self.owner)?;
        self.db(|db| {
            let inserted = db.execute(
                "INSERT INTO media_cache_keys(owner,wrapped_key) SELECT ?1,?2 WHERE NOT EXISTS (
                     SELECT 1 FROM media_cache WHERE owner=?1 AND cipher_version<>0)",
                params![self.owner, &protected[..]],
            )?;
            if inserted != 1 { return Err("Missing key for existing media".into()); }
            Ok(())
        })?;
        Ok(cipher)
    }

    fn db<T>(&self, run: impl FnOnce(&mut Connection) -> StoreResult<T>) -> StoreResult<T> {
        let state = self.app.state::<MessageStore>();
        let mut db = state.0.lock().map_err(|_| "Message store unavailable")?;
        if db.is_none() { *db = Some(open(&self.app)?); }
        run(db.as_mut().ok_or("Message store unavailable")?)
    }

    // 不信任 SQLite 中的路径；从固定目录和重新计算的哈希逐级构造，拒绝符号链接和目录联接。
    fn directory(&self, create: bool) -> StoreResult<PathBuf> {
        let mut dir = self.root.clone();
        for part in ["", "caches", "media", &digest(self.owner.as_bytes())] {
            if !part.is_empty() { dir.push(part); }
            if create && !part.is_empty() {
                if let Err(err) = fs::create_dir(&dir) {
                    if err.kind() != io::ErrorKind::AlreadyExists { return Err(err.into()); }
                }
            }
            let meta = fs::symlink_metadata(&dir)?;
            if !meta.is_dir() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
                return Err("Unsafe media directory".into());
            }
        }
        Ok(dir)
    }

    // 先删索引再删实体。文件被占用时留给下次登录维护，不影响本次失效。
    fn unlink(&self, keys: &[String]) {
        if keys.is_empty() { return; }
        let Ok(dir) = self.directory(false) else { return; };
        for key in keys.iter().filter(|key| valid_key(key)) {
            let path = dir.join(key);
            if fs::symlink_metadata(&path).is_ok_and(|meta| regular(&meta)) {
                let _ = fs::remove_file(path);
            }
        }
    }

    fn discard(&self, keys: &[String]) -> StoreResult<()> {
        if keys.is_empty() { return Ok(()); }
        let list = serde_json::to_string(keys)?;
        self.db(|db| {
            db.execute("DELETE FROM media_cache WHERE owner=?1 AND cache_key IN (SELECT value FROM json_each(?2))",
                       params![self.owner, list])?;
            Ok(())
        })?;
        self.unlink(keys);
        Ok(())
    }

    fn evict(&self, protected: &str, mut needed: u64) -> StoreResult<()> {
        while needed > 0 {
            let keys = self.db(|db| {
                let mut query = db.prepare(
                    "SELECT cache_key,file_size FROM media_cache WHERE owner=?1 AND cache_key<>?2
                     ORDER BY last_access_at LIMIT 128"
                )?;
                let mut rows = query.query(params![self.owner, protected])?;
                let mut keys = Vec::new();
                while let Some(row) = rows.next()? {
                    keys.push(row.get::<_, String>(0)?);
                    needed = needed.saturating_sub(row.get(1)?);
                    if needed == 0 { break; }
                }
                Ok(keys)
            })?;
            if keys.is_empty() { break; }
            self.discard(&keys)?;
        }
        Ok(())
    }

    fn excess(&self, key: &str, size: u64) -> StoreResult<u64> {
        self.db(|db| {
            let used: u64 = db.query_row(
                "SELECT coalesce(sum(file_size),0) FROM media_cache WHERE owner=?1 AND cache_key<>?2",
                params![self.owner, key], |row| row.get(0),
            )?;
            Ok(used.saturating_add(size).saturating_sub(CAPACITY))
        })
    }

    // 只转换 SQLite 明确标为旧版、且与原始摘要相符的副本。先完成密文替换，后提交版本。
    fn migrate(&self, cipher: &Cipher, dir: &Path, key: &str, size: usize, mime: &str, hash: &str) -> StoreResult<bool> {
        let path = dir.join(key);
        let mut file = File::options().read(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(&path)?;
        let meta = file.metadata()?;
        if !regular(&meta) || (meta.len() != size as u64 && meta.len() != (size + OVERHEAD) as u64) {
            return Ok(false);
        }
        let mut data = vec![0; meta.len() as usize];
        file.read_exact(&mut data)?;
        drop(file);
        let encrypted_hash = if data.len() == size {
            if digest(&data) != hash { return Ok(false); }
            let encrypted = cipher.seal(key, mime, &data)?;
            if available(dir)? < encrypted.len() as u64 + RESERVE { return Err("Insufficient space".into()); }
            persist(dir, key, &encrypted)?;
            digest(&encrypted)
        } else {
            // 上次原子替换已完成但索引还没提交：认证后恢复索引，不进行二次加密。
            let encrypted_hash = digest(&data);
            let Ok(plain) = cipher.open(key, mime, &mut data) else { return Ok(false); };
            if plain != size || digest(&data[..plain]) != hash { return Ok(false); }
            encrypted_hash
        };
        self.db(|db| {
            let updated = db.execute("UPDATE media_cache SET cipher_version=1, file_size=?3, content_hash=?4
                        WHERE owner=?1 AND cache_key=?2 AND cipher_version=0",
                       params![self.owner, key, size + OVERHEAD, encrypted_hash])?;
            if updated != 1 { return Err("Media index changed".into()); }
            Ok(true)
        })
    }

    fn maintain(&self) -> StoreResult<()> {
        let dir = self.directory(true)?;
        let mut files = HashMap::new();
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let Ok(name) = entry.file_name().into_string() else { continue; };
            let meta = entry.metadata()?;
            if !regular(&meta) { continue; }
            if name.starts_with("media-") && name.ends_with(".part") {
                let _ = fs::remove_file(entry.path());
            } else if valid_key(&name) {
                files.insert(name, meta.len());
            }
        }
        // 只有旧版缓存需要读取内容。迁移过程中也按页释放消息库锁。
        let mut cipher = None;
        let mut after = String::new();
        loop {
            let rows = self.db(|db| {
                let mut query = db.prepare(
                    "SELECT cache_key,file_size,last_access_at,cipher_version,content_type,content_hash,remote_path FROM media_cache
                     WHERE owner=?1 AND cache_key>?2 ORDER BY cache_key LIMIT 256"
                )?;
                let rows = query.query_map(params![self.owner, after], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, u64>(1)?, row.get::<_, i64>(2)?,
                        row.get::<_, i64>(3)?, row.get::<_, String>(4)?, row.get::<_, String>(5)?, row.get::<_, String>(6)?))
                })?;
                Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
            })?;
            if rows.is_empty() { break; }
            let mut stale = Vec::new();
            for (key, size, access, version, mime, hash, path) in rows {
                after.clone_from(&key);
                let actual = files.remove(&key);
                if actual.is_none() || !valid_key(&key) || !valid_mime(&mime) || access < self.now - EXPIRES {
                    stale.push(key);
                } else if version == 0 && (1..=MAX_FILE as u64).contains(&size)
                    && key == digest(&serde_json::to_vec(&(&self.owner, path))?) {
                    // 损坏的旧副本可淘汰；密钥、空间或临时 I/O 故障则保留旧索引，下次再试。
                    // 单个文件不可写不能阻断其余文件转换，设置页按未转换记录数提示。
                    if let Ok(cipher) = cipher.get_or_insert_with(|| self.cipher(true)) {
                        if let Ok(false) = self.migrate(cipher, &dir, &key, size as usize, &mime, &hash) {
                            stale.push(key);
                        }
                    }
                } else if version != 1 || actual != Some(size) || size <= OVERHEAD as u64 || size > MAX_STORED as u64 {
                    stale.push(key);
                }
            }
            self.discard(&stale)?;
        }
        self.unlink(&files.into_keys().collect::<Vec<_>>());
        self.evict("", self.excess("", 0)?)
    }

    // 读取帧：[一字节 MIME 长度][ASCII MIME][完整文件]；单个零字节表示未命中。
    fn read_frame(&self, cipher: &Cipher, key: &str, size: usize, mime: &str, hash: &str) -> StoreResult<Vec<u8>> {
        if size <= OVERHEAD || size > MAX_STORED || !valid_mime(mime) { return Err("Invalid metadata".into()); }
        let path = self.directory(false)?.join(key);
        let mut file = File::options().read(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(path)?;
        let meta = file.metadata()?;
        if !regular(&meta) || meta.len() != size as u64 { return Err("Invalid media file".into()); }
        let offset = 1 + mime.len();
        let mut result = vec![0; offset + size];
        result[0] = mime.len() as u8;
        result[1..offset].copy_from_slice(mime.as_bytes());
        file.read_exact(&mut result[offset..])?;
        if digest(&result[offset..]) != hash { return Err("Damaged media file".into()); }
        let plain = cipher.open(key, mime, &mut result[offset..])?;
        result.truncate(offset + plain);
        Ok(result)
    }

    fn get(&self, resource: Resource) -> StoreResult<Vec<u8>> {
        let key = resource.key(&self.owner)?;
        let record = self.db(|db| Ok(db.query_row(
            "SELECT file_size,content_type,content_hash,last_access_at,remote_path FROM media_cache
             WHERE owner=?1 AND cache_key=?2 AND cipher_version=1
               AND (NOT ?3 OR (media_type=?4 AND EXISTS (
                   SELECT 1 FROM media_message_ref WHERE owner=?1 AND cache_key=?2 AND chat_id=?5 AND message_id=?6
               )))",
            params![self.owner, key, resource.referenced_only, resource.kind, resource.chat_id, resource.message_id],
            |row| Ok((row.get::<_, usize>(0)?, row.get::<_, String>(1)?,
                row.get::<_, String>(2)?, row.get::<_, i64>(3)?, row.get::<_, String>(4)?)),
        ).optional()?))?;
        let Some((size, mime, hash, access, path)) = record else { return Ok(vec![0]); };
        if access >= self.now - EXPIRES && path == resource.path {
            let cipher = self.cipher(false)?;
            if let Ok(result) = self.read_frame(&cipher, &key, size, &mime, &hash) {
                self.db(|db| {
                    let tx = db.transaction()?;
                    tx.execute("UPDATE media_cache SET last_access_at=?3 WHERE owner=?1 AND cache_key=?2",
                               params![self.owner, key, self.now])?;
                    // 离线只消费原有引用，不能凭同路径其他消息的副本重新建立授权。
                    if !resource.referenced_only { resource.attach(&tx, &self.owner, &key)?; }
                    Ok(tx.commit()?)
                })?;
                return Ok(result);
            }
        }
        self.discard(&[key])?;
        Ok(vec![0])
    }

    fn put(&self, resource: Resource, mime: String, bytes: &[u8]) -> StoreResult<()> {
        let key = resource.key(&self.owner)?;
        let dir = self.directory(true)?;
        let encrypted = self.cipher(true)?.seal(&key, &mime, bytes)?;
        let size = encrypted.len() as u64;
        let required = size + RESERVE;
        let shortage = required.saturating_sub(available(&dir)?);
        self.evict(&key, self.excess(&key, size)?.max(shortage))?;
        if shortage > 0 && available(&dir)? < required { return Err("Insufficient space".into()); }
        let hash = digest(&encrypted);
        if let Err(err) = persist(&dir, &key, &encrypted) {
            // 预检后也可能被其它应用抢占；只对磁盘空间不足再回收并重试一次。
            if !matches!(err.raw_os_error(), Some(39 | 112)) { return Err(err.into()); }
            self.evict(&key, required.saturating_sub(available(&dir)?))?;
            if available(&dir)? < required { return Err(err.into()); }
            persist(&dir, &key, &encrypted)?;
        }
        // 不用 INSERT OR REPLACE：它会级联删除同一对象已有的其它消息引用。
        // 若提交失败，孤立文件下次维护回收；旧索引若仍存在，读取时会核对摘要。
        self.db(|db| {
            let tx = db.transaction()?;
            tx.execute(
                "INSERT INTO media_cache(owner,cache_key,remote_path,media_type,file_size,content_type,
                                         content_hash,created_at,last_access_at,cipher_version) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?8,1)
                 ON CONFLICT(owner,cache_key) DO UPDATE SET file_size=excluded.file_size, cipher_version=1,
                     content_type=excluded.content_type, content_hash=excluded.content_hash,
                     last_access_at=excluded.last_access_at",
                params![self.owner, key, resource.path, resource.kind, size, mime, hash, self.now],
            )?;
            resource.attach(&tx, &self.owner, &key)?;
            Ok(tx.commit()?)
        })
    }

    fn control(&self, operation: Operation) -> StoreResult<Value> {
        if matches!(operation, Operation::Maintain) {
            self.maintain()?;
            return Ok(Value::Null);
        }
        if matches!(operation, Operation::GetStats) {
            let (mut stats, has_key) = self.db(|db| {
                let mut stats = json!({"total":0,"byType":{"image":0,"video":0,"audio":0,"file":0}});
                let mut query = db.prepare(
                    "SELECT media_type,sum(file_size) FROM media_cache WHERE owner=?1 GROUP BY media_type"
                )?;
                let mut rows = query.query([&self.owner])?;
                let mut total = 0_u64;
                while let Some(row) = rows.next()? {
                    let kind: String = row.get(0)?;
                    let size: u64 = row.get(1)?;
                    if !valid_kind(&kind) { return Err("Invalid media type".into()); }
                    stats["byType"][kind] = Value::from(size);
                    total = total.checked_add(size).ok_or("Invalid media size")?;
                }
                stats["total"] = Value::from(total);
                let (legacy, needs_key): (u64, bool) = db.query_row(
                    "SELECT count(*) FILTER (WHERE cipher_version=0), count(*) FILTER (WHERE cipher_version=1)>0
                         OR EXISTS(SELECT 1 FROM media_cache_keys WHERE owner=?1) FROM media_cache WHERE owner=?1",
                    [&self.owner], |row| Ok((row.get(0)?, row.get(1)?)),
                )?;
                stats["legacyCount"] = Value::from(legacy);
                Ok((stats, needs_key))
            })?;
            stats["keyUnavailable"] = Value::Bool(has_key && self.cipher(false).is_err());
            return Ok(stats);
        }
        if let Operation::Clear { kind } = &operation {
            if !kind.is_empty() && !valid_kind(kind) { return Err("Invalid media type".into()); }
            let keys = self.db(|db| {
                let tx = db.transaction()?;
                let keys = deleted_keys(&tx,
                    "DELETE FROM media_cache WHERE owner=?1 AND (?2='' OR media_type=?2) RETURNING cache_key",
                    params![self.owner, kind],
                )?;
                if kind.is_empty() {
                    tx.execute("DELETE FROM media_cache_keys WHERE owner=?1", [&self.owner])?;
                }
                tx.commit()?;
                Ok(keys)
            })?;
            self.unlink(&keys);
            return Ok(Value::Null);
        }
        let keys = self.db(|db| {
            let tx = db.transaction()?;
            let removed = match operation {
                Operation::RemoveMessage { chat_id, message_id } => deleted_keys(&tx,
                    "DELETE FROM media_message_ref WHERE owner=?1 AND chat_id=?2 AND message_id=?3 RETURNING cache_key",
                    params![self.owner, chat_id, message_id],
                )?,
                Operation::RemoveChat { chat_id } => deleted_keys(&tx,
                    "DELETE FROM media_message_ref WHERE owner=?1 AND chat_id=?2 RETURNING cache_key",
                    params![self.owner, chat_id],
                )?,
                Operation::Reconcile { chat_ids } => deleted_keys(&tx,
                    "DELETE FROM media_message_ref WHERE owner=?1 AND chat_id NOT IN (SELECT value FROM json_each(?2))
                     RETURNING cache_key",
                    params![self.owner, serde_json::to_string(&chat_ids)?],
                )?,
                _ => return Err("Invalid cache operation".into()),
            };
            // 只检查本次解除的引用；撤回一条消息时不扫描整个账号的媒体索引。
            let keys = deleted_keys(&tx,
                "DELETE FROM media_cache WHERE owner=?1 AND cache_key IN (SELECT value FROM json_each(?2))
                 AND NOT EXISTS (SELECT 1 FROM media_message_ref r WHERE r.owner=?1 AND r.cache_key=media_cache.cache_key)
                 RETURNING cache_key",
                params![self.owner, serde_json::to_string(&removed)?],
            )?;
            tx.commit()?;
            Ok(keys)
        })?;
        self.unlink(&keys);
        Ok(Value::Null)
    }
}

async fn run<T: Send + 'static>(window: WebviewWindow, owner: String,
    work: impl FnOnce(&Cache) -> StoreResult<T> + Send + 'static) -> Result<T, String> {
    if window.label() != "main" { return Err("Invalid media caller".into()); }
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || -> StoreResult<T> {
        // 所有命令共享同一把锁（包括 raw IPC），避免重载主窗时维护任务撞上未提交的临时文件。
        static MEDIA_IO: Mutex<bool> = Mutex::new(false);
        let mut ready = MEDIA_IO.lock().map_err(|_| "Media store unavailable")?;
        let (server, user): (String, String) = serde_json::from_str(&owner)?;
        if server.trim().is_empty() || user.trim().is_empty() { return Err("Invalid media owner".into()); }
        let root = app.path().app_local_data_dir()?;
        let now = i64::try_from(SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis())?;
        let cache = Cache { app, owner, root, now };
        if !*ready {
            cache.db(initialize)?;
            *ready = true;
        }
        work(&cache)
    }).await.map_err(|_| "Media cache task failed".to_string())?
        .map_err(|_| "Media cache unavailable".to_string())
}

#[tauri::command]
pub fn media_cache_supported(window: WebviewWindow) -> u8 {
    if window.label() == "main" { 3 } else { 0 }
}

#[tauri::command]
pub async fn media_cache(window: WebviewWindow, owner: String, operation: Operation) -> Result<Value, String> {
    run(window, owner, move |cache| cache.control(operation)).await
}

#[tauri::command]
pub async fn media_cache_get(window: WebviewWindow, owner: String, resource: Resource) -> Result<Response, String> {
    run(window, owner, move |cache| cache.get(resource)).await.map(Response::new)
}

#[tauri::command]
pub async fn media_cache_put(window: WebviewWindow, request: Request<'_>) -> Result<(), String> {
    if window.label() != "main" { return Err("Invalid media caller".into()); }
    // 写入帧：[四字节小端元数据长度][UTF-8 JSON 元数据][完整文件]。二进制不经过 JSON。
    let InvokeBody::Raw(frame) = request.body() else { return Err("Expected binary media".into()); };
    let prefix: [u8; 4] = frame.get(..4).ok_or("Missing media header")?.try_into().map_err(|_| "Invalid header")?;
    let len = u32::from_le_bytes(prefix) as usize;
    if len > MAX_HEADER || frame.len() <= 4 + len || frame.len() > 4 + len + MAX_FILE {
        return Err("Invalid media size".into());
    }
    let header: Header = serde_json::from_slice(&frame[4..4 + len]).map_err(|_| "Invalid media header")?;
    let data = &frame[4 + len..];
    if data.len() != header.size || !valid_mime(&header.content_type) { return Err("Invalid media".into()); }
    let bytes = data.to_vec();
    run(window, header.owner, move |cache| cache.put(header.resource, header.content_type, &bytes)).await
}
