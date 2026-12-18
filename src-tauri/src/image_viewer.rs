//! 全局图片预览窗：主窗持有图片快照，原生层只记录窗口会话和待确认的版本。
use serde::{Deserialize, Serialize};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;
use tauri::{window::{Color, Effect, EffectsBuilder}, AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent};

const MAIN: &str = "main";
const VIEWER: &str = "image-viewer";

#[derive(Default)]
pub struct ImageViewerState {
    lifecycle: tokio::sync::Mutex<()>,
    session: Mutex<Option<Session>>,
    destroyed: tokio::sync::Notify,
}

#[derive(PartialEq)]
enum Phase {
    Active,
    Closing,
    Failed,
}

struct Session {
    id: String,
    revision: u64,
    applied: u64,
    focus: bool,
    phase: Phase,
}

impl ImageViewerState {
    fn session(&self) -> MutexGuard<'_, Option<Session>> {
        self.session.lock().unwrap_or_else(|error| error.into_inner())
    }
}

// 使用明确字段，避免把聊天消息、用户信息等无关数据转发给预览窗。
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Image {
    key: String,
    image_url: tauri::Url,
    image_description: String,
    width: f64,
    height: f64,
    file_size: f64,
    timestamp: f64,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Snapshot {
    session_id: String,
    revision: u64,
    // 显式点击带选中项；后台撤回不指定选中项，不可抢前台焦点。
    selected_key: Option<String>,
    images: Vec<Image>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Closed {
    session_id: String,
    revision: u64,
    failed: bool,
}

fn main_available(app: &AppHandle) -> bool {
    #[cfg(target_os = "windows")]
    if crate::tray::main_is_hidden(app) {
        return false;
    }
    app.get_webview_window(MAIN).is_some()
}

// 启动或后续更新一直未确认时销毁窗口，尤其不能让失联的子窗一直显示已撤回的图片。
fn watch_ack(app: AppHandle, id: String, revision: u64) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(15)).await;
        let state = app.state::<ImageViewerState>();
        let _guard = state.lifecycle.lock().await;
        {
            let mut session = state.session();
            let Some(current) = session.as_mut().filter(|current| {
                current.id == id && current.phase == Phase::Active && current.revision == revision
                    && (revision == 0 || current.applied < revision)
            }) else { return };
            current.phase = Phase::Failed;
        }
        if let Some(viewer) = app.get_webview_window(VIEWER) {
            let _ = viewer.hide();
            let _ = viewer.destroy();
        }
    });
}

#[tauri::command]
pub fn image_viewer_supported(window: WebviewWindow) -> bool {
    window.label() == MAIN
}

#[tauri::command]
pub async fn open_image_viewer(window: WebviewWindow, session_id: String) -> Result<(), String> {
    if window.label() != MAIN || session_id.len() != 32
        || !session_id.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
    {
        return Err("Invalid image viewer request".into());
    }
    let app = window.app_handle();
    let state = app.state::<ImageViewerState>();
    let _guard = state.lifecycle.lock().await;
    // destroy 返回时旧标签可能还未释放。先登记通知再读状态，避免错过 Destroyed。
    let destroyed = state.destroyed.notified();
    let closing = state.session().as_ref().is_some_and(|s| s.phase != Phase::Active);
    if closing {
        tokio::time::timeout(Duration::from_secs(2), destroyed).await.map_err(|_| "Image viewer busy")?;
    }
    if !main_available(app) || state.session().is_some() || app.get_webview_window(VIEWER).is_some() {
        return Err("Image viewer unavailable or busy".into());
    }

    let url = WebviewUrl::App(format!("index.html?imageViewer={session_id}").into());
    let mut builder = WebviewWindowBuilder::new(app, VIEWER, url)
        .title("图片预览 - NovaRTC")
        .decorations(false)
        .resizable(true)
        .visible(false)
        // WebView 的 backdrop-filter 无法模糊其他窗口，交由系统合成桌面背景。
        .transparent(true)
        .background_color(Color(0, 0, 0, 0))
        .effects(EffectsBuilder::new()
            .effect(Effect::Acrylic)
            .effect(Effect::UnderWindowBackground)
            .color(Color(65, 72, 82, 42))
            .build());
    // 首开跟随主窗口所在显示器，后续换图不再设置位置或尺寸。
    let (mut width, mut height) = (960.0_f64, 720.0_f64);
    if let Ok(Some(monitor)) = window.current_monitor() {
        let area = monitor.work_area();
        let scale = monitor.scale_factor();
        let size = area.size.to_logical::<f64>(scale);
        width = width.min(size.width);
        height = height.min(size.height);
        builder = builder.position(
            area.position.x as f64 / scale + (size.width - width) / 2.0,
            area.position.y as f64 / scale + (size.height - height) / 2.0,
        );
    } else {
        builder = builder.center();
    }
    #[cfg(target_os = "windows")]
    let builder = builder.on_download(crate::download::on_download)
        .on_web_resource_request(crate::web_update::cache_policy);

    *state.session() = Some(Session {
        id: session_id.clone(), revision: 0, applied: 0, focus: false, phase: Phase::Active,
    });
    if let Err(error) = builder.inner_size(width, height).min_inner_size(width.min(480.0), height.min(360.0)).build() {
        state.session().take();
        return Err(error.to_string());
    }
    watch_ack(app.clone(), session_id, 0);
    Ok(())
}

#[tauri::command]
pub async fn image_viewer_ready(window: WebviewWindow, session_id: String) -> Result<(), String> {
    let app = window.app_handle();
    let state = app.state::<ImageViewerState>();
    let _guard = state.lifecycle.lock().await;
    if window.label() != VIEWER || !state.session().as_ref().is_some_and(|s| s.id == session_id && s.phase == Phase::Active) {
        return Err("Invalid image viewer session".into());
    }
    app.emit_to(MAIN, "image-viewer:ready", session_id).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn publish_image_viewer(window: WebviewWindow, snapshot: Snapshot) -> Result<(), String> {
    let app = window.app_handle();
    if window.label() != MAIN || snapshot.revision == 0 || snapshot.revision > 9_007_199_254_740_991
        || snapshot.images.is_empty() || snapshot.images.iter().any(|image| {
            let url = &image.image_url;
            !matches!(url.scheme(), "http" | "https") || !url.username().is_empty() || url.password().is_some()
                || !url.path().starts_with("/api/file/object/") || image.key.is_empty()
        }) || snapshot.selected_key.as_ref().is_some_and(|key| !snapshot.images.iter().any(|image| &image.key == key))
    {
        return Err("Invalid image viewer snapshot".into());
    }
    let state = app.state::<ImageViewerState>();
    let _guard = state.lifecycle.lock().await;
    if !main_available(app) {
        return Err("Main window unavailable".into());
    }
    {
        let mut session = state.session();
        let current = session.as_mut().filter(|s| s.id == snapshot.session_id && s.phase == Phase::Active)
            .ok_or("Invalid image viewer session")?;
        if snapshot.revision <= current.revision { return Ok(()); }
        current.revision = snapshot.revision;
        current.focus = snapshot.selected_key.is_some();
    }
    watch_ack(app.clone(), snapshot.session_id.clone(), snapshot.revision);
    app.emit_to(VIEWER, "image-viewer:update", snapshot).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn image_viewer_applied(window: WebviewWindow, session_id: String, revision: u64) -> Result<(), String> {
    let app = window.app_handle();
    let state = app.state::<ImageViewerState>();
    let _guard = state.lifecycle.lock().await;
    if window.label() != VIEWER || !main_available(app) {
        return Err("Invalid image viewer window".into());
    }
    let focus = {
        let session = state.session();
        let current = session.as_ref().filter(|s| s.id == session_id && s.phase == Phase::Active)
            .ok_or("Invalid image viewer session")?;
        if revision != current.revision || revision <= current.applied { return Ok(()); }
        current.focus
    };
    if focus {
        if window.is_minimized().unwrap_or(false) {
            window.unminimize().map_err(|error| error.to_string())?;
        }
        if !window.is_visible().unwrap_or(false) {
            window.show().map_err(|error| error.to_string())?;
        }
        let _ = window.set_focus();
    }
    if let Some(current) = state.session().as_mut() {
        current.applied = revision;
    }
    app.emit_to(MAIN, "image-viewer:applied", (session_id, revision)).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn close_image_viewer(window: WebviewWindow, session_id: String, failed: Option<bool>) -> Result<(), String> {
    if !matches!(window.label(), MAIN | VIEWER) {
        return Err("Invalid image viewer caller".into());
    }
    let app = window.app_handle();
    let state = app.state::<ImageViewerState>();
    let _guard = state.lifecycle.lock().await;
    {
        let mut session = state.session();
        let Some(current) = session.as_mut().filter(|s| s.id == session_id) else { return Ok(()) };
        if current.phase == Phase::Active {
            current.phase = if failed == Some(true) { Phase::Failed } else { Phase::Closing };
        }
    }
    if let Some(viewer) = app.get_webview_window(VIEWER) {
        let _ = viewer.hide();
        viewer.destroy().map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    let app = window.app_handle();
    if window.label() == VIEWER && matches!(event, WindowEvent::CloseRequested { .. }) {
        let state = app.state::<ImageViewerState>();
        if let Some(current) = state.session().as_mut().filter(|s| s.phase == Phase::Active) {
            current.phase = Phase::Closing;
        }
        return;
    }
    if !matches!(event, WindowEvent::Destroyed) { return; }
    match window.label() {
        VIEWER => {
            let state = app.state::<ImageViewerState>();
            let closed = state.session().take();
            state.destroyed.notify_waiters();
            if let Some(session) = closed {
                let _ = app.emit_to(MAIN, "image-viewer:closed", Closed {
                    session_id: session.id,
                    revision: session.revision,
                    failed: session.phase == Phase::Failed,
                });
            }
        }
        MAIN => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let state = app.state::<ImageViewerState>();
                let _guard = state.lifecycle.lock().await;
                if let Some(viewer) = app.get_webview_window(VIEWER) {
                    let _ = viewer.destroy();
                }
            });
        }
        _ => {}
    }
}
