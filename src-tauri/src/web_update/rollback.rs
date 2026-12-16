//! 启动时只选一次版本。首个实例负责写状态，后续实例只读稳定版，不消费试用或清理目录。
use super::{assets::WebAssets, manifest::Source, verify, Release};
use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions, TryLockError},
    io::{ErrorKind, Write},
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, OnceLock},
    time::Instant,
};
use tempfile::NamedTempFile;

// Windows 目录联接不一定被识别为普通符号链接，不让更新目录指向其他用户数据。
fn check_directory(path: &Path) -> Result<()> {
    let metadata = fs::symlink_metadata(path)?;
    const REPARSE_POINT: u32 = 0x400;
    ensure!(metadata.is_dir() && metadata.file_attributes() & REPARSE_POINT == 0, "invalid update directory");
    Ok(())
}

#[derive(Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct LocalState {
    current: Option<u64>,
    previous: Option<u64>,
    pending: Option<Release>,
    trial: Option<u64>,
    failed: Option<u64>,
    highest: u64,
}

impl LocalState {
    fn read(root: &Path) -> Result<Self> {
        let file = match File::open(root.join("state.json")) {
            Ok(file) => file,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Self::default()),
            Err(error) => return Err(error.into()),
        };
        // 状态损坏时禁用本次更新，而不是将最高序号重置后接受旧清单。
        let state: Self = serde_json::from_slice(&verify::read_limited(file, 128 * 1024)?)?;
        ensure!(state.referenced().chain(state.failed).all(|id| id > 0 && id <= state.highest),
            "inconsistent release history");
        Ok(state)
    }

    fn referenced(&self) -> impl Iterator<Item = u64> + '_ {
        self.current.into_iter().chain(self.previous).chain(self.trial)
            .chain(self.pending.as_ref().map(|version| version.release_id))
    }

    fn save(&self, root: &Path) -> Result<()> {
        let mut temp = NamedTempFile::new_in(root)?;
        temp.write_all(&serde_json::to_vec(self)?)?;
        temp.as_file().sync_all()?;
        temp.persist(root.join("state.json"))?;
        Ok(())
    }

    fn select(&mut self, root: &Path, source: &Source, baseline: u64, writer: bool) -> Option<(Release, WebAssets)> {
        let load = |id: u64| {
            let dir = root.join("versions").join(id.to_string());
            check_directory(&dir)?;
            verify::load(source, &dir, id)
        };
        self.highest = self.highest.max(baseline);
        self.current = self.current.filter(|id| *id > baseline);
        self.previous = self.previous.filter(|id| *id > baseline);
        if writer {
            // 能拿到独占锁说明旧进程全部退出，遗留 trial 才能判为未确认。
            if let Some(id) = self.trial.take() {
                self.failed = Some(id);
            }
            if let Some(pending) = self.pending.take() {
                let id = pending.release_id;
                if id == self.highest && id > baseline && Some(id) != self.failed {
                    match load(id) {
                        Ok(package) => {
                            self.trial = Some(id);
                            return Some(package);
                        }
                        Err(error) => {
                            self.failed = Some(id);
                            eprintln!("Reject pending web release {id}: {error}");
                        }
                    }
                }
            }
        }
        for id in [self.current, self.previous].into_iter().flatten() {
            if self.failed == Some(id) {
                continue;
            }
            match load(id) {
                Ok(package) => {
                    if self.current != Some(id) {
                        self.current = Some(id);
                        self.previous = None;
                    }
                    return Some(package);
                }
                Err(error) => eprintln!("Skip unusable web release {id}: {error}"),
            }
        }
        self.current = None;
        self.previous = None;
        None
    }

    fn cleanup(&self, root: &Path) {
        // 仅在启动独占期，清理更新器自己生成且无引用的目录，不跟随目录链接。
        for folder in ["staging", "versions"] {
            let Ok(entries) = fs::read_dir(root.join(folder)) else { continue };
            for entry in entries.flatten() {
                let name = entry.file_name();
                let Some(name) = name.to_str() else { continue };
                let obsolete = if folder == "staging" {
                    name.starts_with("download-")
                } else {
                    name.parse::<u64>().is_ok_and(|id| id.to_string() == name && !self.referenced().any(|v| v == id))
                };
                let path = entry.path();
                if obsolete && check_directory(&path).is_ok() {
                    // 不递归删除未知内容；该目录正常只含这两个文件。
                    let _ = fs::remove_file(path.join("web.zip"));
                    let _ = fs::remove_file(path.join("manifest.json"));
                    let _ = fs::remove_dir(path);
                }
            }
        }
    }
}

pub struct Session {
    pub source: Source,
    pub root: PathBuf,
    pub writer: bool,
    pub checking: Mutex<()>,
    pub deadline: OnceLock<Instant>,
    trial: Option<u64>,
    state: Mutex<LocalState>,
    live: File,
    restart_guard: OnceLock<File>,
}

impl Session {
    pub fn start(source: Source, baseline: u64) -> Result<(Self, Option<(Release, WebAssets)>)> {
        let root = dirs::data_local_dir().context("missing local data directory")?
            .join(&source.app_id).join("web-resources");
        for dir in [root.clone(), root.join("versions"), root.join("staging")] {
            fs::create_dir_all(&dir)?;
            check_directory(&dir)?;
        }
        let open = |name: &str| OpenOptions::new().read(true).write(true).create(true).truncate(false).open(root.join(name));
        // 用单独的启动锁保护独占转共享的间隙；网络下载永远不持有启动锁。
        let boot = open("boot.lock")?;
        boot.lock()?;
        let live = open("live.lock")?;
        let mut writer = match live.try_lock() {
            Ok(()) => true,
            Err(TryLockError::WouldBlock) => false,
            Err(TryLockError::Error(error)) => return Err(error.into()),
        };
        let mut state = LocalState::read(&root)?;
        let before = state.clone();
        let mut selected = state.select(&root, &source, baseline, writer);
        if writer {
            if state != before {
                if let Err(error) = state.save(&root) {
                    // 如磁盘已满，不运行无法记录试用的新版，也不因此丢弃可用的稳定版。
                    eprintln!("Cannot persist web startup, using stable assets: {error}");
                    writer = false;
                    state = before;
                    selected = state.select(&root, &source, baseline, false);
                }
            }
            if writer {
                state.cleanup(&root);
            }
            live.unlock()?;
        }
        live.lock_shared()?;
        let trial = if writer { state.trial } else { None };
        let session = Self {
            root, source, writer, trial, live, state: Mutex::new(state), restart_guard: OnceLock::new(),
            deadline: OnceLock::new(), checking: Mutex::new(()),
        };
        Ok((session, selected))
    }

    fn lock(&self) -> MutexGuard<'_, LocalState> {
        self.state.lock().unwrap_or_else(|error| error.into_inner())
    }

    pub fn snapshot(&self) -> (bool, Option<Release>) {
        let state = self.lock();
        (self.trial.is_some() && self.trial == state.trial, state.pending.clone())
    }

    pub fn accept_after(&self) -> Result<u64> {
        let state = self.lock();
        ensure!(self.writer && self.restart_guard.get().is_none() && state.trial.is_none() && (self.trial.is_none() || state.current == self.trial),
            "not a confirmed writer");
        Ok(state.highest)
    }

    pub fn stage(&self, dir: &Path, release: Release) -> Result<()> {
        let mut state = self.lock();
        ensure!(self.writer && state.trial.is_none() && release.release_id > state.highest, "stale release");
        let target = self.root.join("versions").join(release.release_id.to_string());
        let mut next = state.clone();
        next.highest = release.release_id;
        next.pending = Some(release);
        fs::rename(dir, &target)?;
        if let Err(error) = next.save(&self.root) {
            // 临时目录由下载任务负责释放；若回移也失败，下次独占启动再清理孤立版本。
            let _ = fs::rename(target, dir);
            return Err(error);
        }
        *state = next;
        Ok(())
    }

    pub fn prepare_restart(&self, id: u64) -> Result<(), &'static str> {
        let _request = self.checking.try_lock().map_err(|_| "UPDATE_BUSY")?;
        let highest = self.accept_after().map_err(|_| "UPDATE_DISABLED")?;
        if highest != id || self.snapshot().1.is_none_or(|pending| pending.release_id != id) {
            return Err("UPDATE_CHANGED");
        }
        // 持有启动锁直到旧进程退出，避免新进程抢先按只读实例启动而跳过激活。
        let boot = OpenOptions::new().read(true).write(true).open(self.root.join("boot.lock"))
            .map_err(|_| "UPDATE_FAILED")?;
        boot.try_lock().map_err(|_| "UPDATE_BUSY")?;
        self.live.unlock().map_err(|_| "UPDATE_FAILED")?;
        if self.live.try_lock().is_err() {
            self.live.lock_shared().map_err(|_| "UPDATE_FAILED")?;
            return Err("OTHER_INSTANCE");
        }
        self.live.unlock().map_err(|_| "UPDATE_FAILED")?;
        self.restart_guard.set(boot).map_err(|_| "UPDATE_BUSY")
    }

    // 只有本次调用真正完成试用转正并落盘时，才允许前端展示更新成功。
    pub fn confirm(&self, active: u64) -> Result<bool> {
        let Some(id) = self.trial else { return Ok(false) };
        let mut state = self.lock();
        if state.current == Some(id) && state.trial.is_none() {
            return Ok(false);
        }
        ensure!(id == active && state.trial == Some(id)
            && self.deadline.get().is_some_and(|deadline| Instant::now() < *deadline), "trial expired");
        let mut next = state.clone();
        next.previous = state.current;
        next.current = next.trial.take();
        next.save(&self.root)?;
        *state = next;
        Ok(true)
    }

    pub fn expire(&self) -> bool {
        let mut state = self.lock();
        if self.trial.is_none() || self.trial != state.trial {
            return false;
        }
        state.failed = state.trial.take();
        // 落盘失败时，磁盘仍有未确认的 trial，下次启动会走同一条回滚路径。
        if let Err(error) = state.save(&self.root) {
            eprintln!("Save expired web trial: {error}");
        }
        true
    }
}
