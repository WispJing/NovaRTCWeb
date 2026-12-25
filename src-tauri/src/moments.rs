//! 仅主窗口可创建固定入口的动态窗口；不同登录会话不复用旧窗口。
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use std::sync::Mutex;

const TITLE: &str = "动态";
const LABEL: &str = "moments";
const MAIN: &str = "main";
const CHILD_ONLY: &str = "需要动态窗口";
const EXPIRED: &str = "动态会话已失效";
const INVALID: &str = "无效的动态会话";
const CLOSING: &str = "旧窗口正在关闭";

#[derive(Default)]
pub struct Bridge(Mutex<Option<(String, String)>>);

// URL 中的会话标识不具备发起任何业务请求的权限；仅真实子窗可领取频道密钥。
#[tauri::command]
pub fn moments_key(window: WebviewWindow, session_id: String) -> Result<String, String> {
    if window.label() != LABEL {
        return Err(CHILD_ONLY.into());
    }
    let bridge = window.state::<Bridge>();
    let current = bridge.0.lock().map_err(|e| e.to_string())?;
    current.as_ref().filter(|(id, _)| *id == session_id)
        .map(|(_, key)| key.clone()).ok_or_else(|| EXPIRED.into())
}

pub fn close(app: &AppHandle) {
    if let Some(child) = app.get_webview_window(LABEL) {
        let _ = child.destroy();
    }
}

#[tauri::command]
pub async fn moments_window(window: WebviewWindow, session_id: String, close: bool, key: String) -> Result<(), String> {
    if window.label() != MAIN || session_id.len() != 32 || !session_id.bytes().all(|b| b.is_ascii_hexdigit())
        || key.len() != 32 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(INVALID.into());
    }
    let app = window.app_handle();
    let bridge = app.state::<Bridge>();
    if close {
        let mut current = bridge.0.lock().map_err(|e| e.to_string())?;
        if current.as_ref().is_some_and(|(id, _)| *id == session_id) {
            current.take();
        }
    }
    let query = format!("moments={session_id}");
    if let Some(child) = app.get_webview_window(LABEL) {
        let url = child.url().map_err(|e| e.to_string())?;
        if url.query() != Some(query.as_str()) {
            return Err(CLOSING.into());
        }
        if close {
            return child.destroy().map_err(|e| e.to_string());
        }
        child.unminimize().map_err(|e| e.to_string())?;
        return child.set_focus().map_err(|e| e.to_string());
    }
    if close { return Ok(()); }
    *bridge.0.lock().map_err(|e| e.to_string())? = Some((session_id, key));
    let url = WebviewUrl::App(format!("index.html?{query}").into());
    let mut builder = WebviewWindowBuilder::new(app, LABEL, url)
        .title(TITLE)
        .inner_size(520.0, 780.0)
        .min_inner_size(360.0, 420.0)
        .decorations(false)
        .resizable(true)
        .disable_drag_drop_handler();
    if let (Ok(Some(screen)), Ok(origin), Ok(size)) = (window.current_monitor(), window.outer_position(), window.outer_size()) {
        let scale = screen.scale_factor();
        let area = screen.work_area();
        let left = area.position.x as f64 / scale;
        let top = area.position.y as f64 / scale;
        let width = area.size.width as f64 / scale;
        let height = area.size.height as f64 / scale;
        let x = (origin.x as f64 + size.width as f64) / scale - 552.0;
        let y = origin.y as f64 / scale + 24.0;
        builder = builder.inner_size(width.min(520.0), height.min(780.0))
            .position(x.min(left + width - 520.0).max(left), y.min(top + height - 780.0).max(top));
    } else {
        builder = builder.center();
    }
    #[cfg(target_os = "windows")]
    let builder = builder.on_download(crate::download::on_download)
        .on_web_resource_request(crate::web_update::cache_policy);
    builder.build().map(|_| ()).map_err(|e| e.to_string())
}
