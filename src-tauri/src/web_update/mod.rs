//! Windows 前端资源独立更新。仅主窗口可发起检查或确认首屏，运行中永不切换资源表。
mod assets;
mod manifest;
mod rollback;
mod updater;
mod verify;

pub use assets::{cache_policy, install};
use manifest::{Manifest, Source};
use rollback::Session;
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};
use tauri::{App, AppHandle, Assets, Manager, WebviewWindow, Wry};

#[derive(Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Release {
    release_id: u64,
    web_version: String,
    #[serde(default)]
    description: String,
}

impl From<Manifest> for Release {
    fn from(manifest: Manifest) -> Self {
        Self { release_id: manifest.release_id, web_version: manifest.web_version, description: manifest.description }
    }
}

pub struct WebUpdate {
    shell_version: String,
    active: Release,
    session: Option<Session>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    enabled: bool,
    can_restart: bool,
    activated: bool,
    shell_version: String,
    #[serde(flatten)]
    active: Release,
    trial: bool,
    pending: Option<Release>,
}

impl WebUpdate {
    fn status(&self) -> Status {
        let (trial, pending) = self.session.as_ref().map(Session::snapshot).unwrap_or_default();
        Status {
            enabled: self.session.as_ref().is_some_and(|session| session.writer),
            can_restart: self.session.as_ref().is_some_and(|session| session.writer) && pending.is_some() && !trial,
            activated: false,
            shell_version: self.shell_version.clone(), active: self.active.clone(), trial, pending,
        }
    }
}

fn prepare(
    app: &App<Wry>,
    data_dir: &std::path::Path,
    builtin_assets: &dyn Assets<Wry>,
) -> (WebUpdate, Option<assets::WebAssets>) {
    let shell = app.package_info().version.clone();
    let mut update = WebUpdate {
        shell_version: shell.to_string(),
        active: Release { release_id: 0, web_version: "未知".into(), description: String::new() },
        session: None,
    };
    if tauri::is_dev() {
        return (update, None);
    }
    // 缺失内置基准时禁止更新，不能猜测为 0 再让历史包覆盖新壳。
    let Some(builtin) = builtin_assets.get(&"web-version.json".into())
        .and_then(|bytes| serde_json::from_slice::<Release>(&bytes).ok()) else {
        eprintln!("Missing embedded web version; using built-in assets only");
        return (update, None);
    };
    update.active = builtin;
    let result = Source::configured(&app.config().identifier, shell).and_then(|source| {
        source.map(|source| Session::start(source, update.active.release_id, data_dir)).transpose()
    });
    match result {
        Ok(Some((session, selected))) => {
            update.session = Some(session);
            if let Some((version, assets)) = selected {
                update.active = version;
                return (update, Some(assets));
            }
        }
        Ok(None) => {}
        Err(error) => eprintln!("Web update disabled; using built-in assets: {error}"),
    }
    (update, None)
}

pub fn watch_trial(app: &AppHandle) {
    let update = app.state::<WebUpdate>();
    let Some(session) = update.session.as_ref().filter(|session| session.snapshot().0) else { return };
    let timeout = Duration::from_secs(30);
    if session.deadline.set(Instant::now() + timeout).is_err() {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(timeout);
        if !app.state::<WebUpdate>().session.as_ref().is_some_and(Session::expire) {
            return;
        }
        // 即使 Vue 完全无法加载，用户仍可从原生提示主动重启。拒绝后不强制退出。
        use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, IDYES, MB_DEFBUTTON2, MB_ICONWARNING, MB_YESNO};
        let text = "新版界面未能正常启动。是否立即重启 NovaRTC 恢复稳定版本？\0".encode_utf16().collect::<Vec<_>>();
        let title = "NovaRTC 界面更新\0".encode_utf16().collect::<Vec<_>>();
        // 两个缓冲区均以 NUL 结尾，在同步调用返回前一直有效。
        let answer = unsafe {
            MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_ICONWARNING | MB_YESNO | MB_DEFBUTTON2)
        };
        if answer == IDYES {
            app.request_restart();
        }
    });
}

fn main_only(window: &WebviewWindow) -> Result<(), &'static str> {
    if window.label() != "main" {
        return Err("FORBIDDEN");
    }
    Ok(())
}

#[tauri::command]
pub fn web_update_status(window: WebviewWindow) -> Result<Status, &'static str> {
    main_only(&window)?;
    Ok(window.state::<WebUpdate>().status())
}

#[tauri::command]
pub async fn web_update_ready(window: WebviewWindow) -> Result<Status, &'static str> {
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let update = window.state::<WebUpdate>();
        let activated = if let Some(session) = &update.session {
            session.confirm(update.active.release_id).map_err(|error| {
                eprintln!("Confirm web release: {error}");
                "UPDATE_FAILED"
            })?
        } else { false };
        Ok(Status { activated, ..update.status() })
    }).await.map_err(|_| "UPDATE_FAILED")?
}

// 只能重启到用户刚刚看到的待更新包，不能从 IPC 指定路径或选择历史版本。
#[tauri::command]
pub fn web_update_restart(window: WebviewWindow, release_id: u64) -> Result<(), &'static str> {
    main_only(&window)?;
    let update = window.state::<WebUpdate>();
    let session = update.session.as_ref().ok_or("UPDATE_DISABLED")?;
    session.prepare_restart(release_id)?;
    window.app_handle().request_restart();
    Ok(())
}

#[tauri::command]
pub async fn web_update_check(window: WebviewWindow) -> Result<Status, &'static str> {
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let update = window.state::<WebUpdate>();
        if let Some(session) = update.session.as_ref().filter(|session| session.writer) {
            updater::check(session).map_err(|error| {
                eprintln!("Check web release: {error}");
                if error.is::<updater::Network>() { "NETWORK" } else { "UPDATE_FAILED" }
            })?;
        }
        Ok(update.status())
    }).await.map_err(|_| "UPDATE_FAILED")?
}
