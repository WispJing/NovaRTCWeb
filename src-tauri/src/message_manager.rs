//! 桌面消息管理窗口：一个窗口对应一个前端 nonce，Rust 只管理生命周期和会话内定向转发。
use std::{
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Mutex, MutexGuard,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use serde_json::Value;
use tauri::{window::Color, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent};
use tokio::{
    sync::oneshot,
    time::{sleep_until, timeout_at, Instant},
};

const MAIN: &str = "main";
const MESSAGE_MANAGER: &str = "message-manager";
const READY_TIMEOUT: Duration = Duration::from_secs(15);
const LOCATE_TIMEOUT: Duration = Duration::from_secs(35);

struct PendingLocate {
    request_id: u64,
    deadline: Instant,
    reply: oneshot::Sender<bool>,
}

#[derive(Clone, Copy)]
enum Startup {
    Waiting(Instant),
    Shown,
    TimedOut,
}

struct Session {
    id: String,
    generation: u64,
    startup: Startup,
    locate: Option<PendingLocate>,
}

#[derive(Default)]
pub struct MessageManagerState {
    lifecycle: tokio::sync::Mutex<()>,
    session: Mutex<Option<Session>>,
    window_sequence: AtomicU64,
    locate_sequence: AtomicU64,
    main_destroyed: AtomicBool,
}

fn session(state: &MessageManagerState) -> MutexGuard<'_, Option<Session>> {
    state.session.lock().unwrap_or_else(|error| error.into_inner())
}

fn require_session(state: &MessageManagerState, id: &str) -> Result<(), String> {
    if session(state).as_ref().is_some_and(|current| current.id == id) {
        Ok(())
    } else {
        Err("Message manager session is no longer active".into())
    }
}

#[tauri::command]
pub async fn open_message_manager(window: WebviewWindow, session_id: String) -> Result<(), String> {
    if window.label() != MAIN {
        return Err("Only the main window can open the message manager".into());
    }
    if session_id.len() != 32
        || !session_id.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
    {
        return Err("sessionId must contain exactly 32 lowercase hexadecimal digits".into());
    }

    let app = window.app_handle();
    let state = app.state::<MessageManagerState>();
    // WebView2 创建窗口由异步命令发起；串行化 IPC，但不在原生调用时持有同步状态锁。
    let _lifecycle = state.lifecycle.lock().await;
    if state.main_destroyed.load(Ordering::Acquire) || app.get_webview_window(MAIN).is_none() {
        return Err("Main window is unavailable".into());
    }
    if let Some(manager) = app.get_webview_window(MESSAGE_MANAGER) {
        let startup = session(&state).as_ref()
            .filter(|current| current.id == session_id)
            .ok_or("Message manager session is no longer active")?
            .startup;
        // 等待子窗挂载时，主窗重复打开不能提前显示或抢焦点。
        if matches!(startup, Startup::Shown) {
            manager.unminimize().map_err(|error| error.to_string())?;
            manager.set_focus().map_err(|error| error.to_string())?;
        }
        return Ok(());
    }
    let generation = state.window_sequence.fetch_add(1, Ordering::Relaxed);
    let deadline = Instant::now() + READY_TIMEOUT;
    {
        let mut current = session(&state);
        if current.is_some() {
            return Err("Message manager window is closing".into());
        }
        *current = Some(Session {
            id: session_id.clone(),
            generation,
            startup: Startup::Waiting(deadline),
            locate: None,
        });
    }

    let url = WebviewUrl::App(format!("index.html?messageManager={session_id}").into());
    let builder = WebviewWindowBuilder::new(app, MESSAGE_MANAGER, url)
        .title("消息管理器 - NovaRTC")
        .inner_size(640.0, 560.0)
        .min_inner_size(450.0, 360.0)
        .center()
        .decorations(false)
        .resizable(true)
        .always_on_top(false)
        .visible(false)
        // 与 animal-tokens.less 中的 --bg 保持一致，覆盖原生窗口和 WebView 的首帧。
        .background_color(Color(0xf8, 0xf8, 0xf0, 0xff));
    #[cfg(target_os = "windows")]
    let builder = builder.on_download(crate::download::on_download)
        .on_web_resource_request(crate::web_update::cache_policy);
    let result = builder.build();
    let manager = match result {
        Ok(manager) => manager,
        Err(error) => {
            session(&state).take();
            return Err(error.to_string());
        }
    };

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        sleep_until(deadline).await;
        let state = app.state::<MessageManagerState>();
        let _lifecycle = state.lifecycle.lock().await;
        {
            let mut current = session(&state);
            let Some(current) = current.as_mut().filter(|current| {
                current.generation == generation && matches!(current.startup, Startup::Waiting(_))
            }) else {
                return;
            };
            // 和显示命令共用生命周期锁，超时只销毁本次仍未显示的窗口。
            current.startup = Startup::TimedOut;
        }
        if let Err(error) = manager.destroy() {
            eprintln!("Destroy message manager after startup timeout: {error}");
        }
    });
    Ok(())
}

#[tauri::command]
pub async fn show_message_manager(window: WebviewWindow, session_id: String) -> Result<(), String> {
    if window.label() != MESSAGE_MANAGER {
        return Err("Only the message manager can show its window".into());
    }

    let state = window.app_handle().state::<MessageManagerState>();
    let _lifecycle = state.lifecycle.lock().await;
    if state.main_destroyed.load(Ordering::Acquire) {
        return Err("Main window is unavailable".into());
    }
    let startup = session(&state).as_ref()
        .filter(|current| current.id == session_id)
        .ok_or("Message manager session is no longer active")?
        .startup;
    match startup {
        Startup::Shown => return Ok(()),
        Startup::Waiting(deadline) if Instant::now() < deadline => {}
        _ => return Err("Message manager startup timed out".into()),
    }

    window.show().map_err(|error| error.to_string())?;
    if let Some(current) = session(&state).as_mut() {
        current.startup = Startup::Shown;
    }
    // 已成功显示后，聚焦失败也不能让超时任务销毁窗口。
    if let Err(error) = window.set_focus() {
        eprintln!("Focus message manager: {error}");
    }
    Ok(())
}

#[tauri::command]
pub async fn close_message_manager(window: WebviewWindow, session_id: String) -> Result<(), String> {
    if !matches!(window.label(), MAIN | MESSAGE_MANAGER) {
        return Err("This window cannot close the message manager".into());
    }

    let app = window.app_handle();
    let state = app.state::<MessageManagerState>();
    let _lifecycle = state.lifecycle.lock().await;
    if let Some(manager) = app.get_webview_window(MESSAGE_MANAGER) {
        require_session(&state, &session_id)?;
        manager.destroy().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PageRequest {
    session_id: String,
    request_id: u64,
    before_chat_seq: Option<String>,
}

#[tauri::command]
pub async fn request_message_manager_page(
    window: WebviewWindow,
    session_id: String,
    request_id: u64,
    before_chat_seq: Option<String>,
) -> Result<(), String> {
    if window.label() != MESSAGE_MANAGER {
        return Err("Only the message manager can request a page".into());
    }
    // 请求 ID 必须在 JS 安全整数范围内；分页游标保持原始十进制字符串。
    if request_id == 0 || request_id > 9_007_199_254_740_991
        || before_chat_seq.as_deref().is_some_and(|seq| {
            seq.is_empty() || seq.len() > 20 || !seq.bytes().all(|byte| byte.is_ascii_digit())
        })
    {
        return Err("Invalid message manager page request".into());
    }

    let app = window.app_handle();
    let state = app.state::<MessageManagerState>();
    let _lifecycle = state.lifecycle.lock().await;
    require_session(&state, &session_id)?;
    let request = PageRequest { session_id, request_id, before_chat_seq };
    app.emit_to(MAIN, "message-manager:page-request", request)
        .map_err(|error| error.to_string())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ThumbnailRequest {
    session_id: String,
    request_id: String,
    message_id: Option<String>,
}

// 有消息 ID 表示可见，空值取消同一订阅。主窗按实际已发布的消息映射校验并回复小图。
#[tauri::command]
pub async fn request_message_manager_thumbnail(
    window: WebviewWindow,
    session_id: String,
    request_id: String,
    message_id: Option<String>,
) -> Result<(), String> {
    if window.label() != MESSAGE_MANAGER || request_id.len() != 32
        || !request_id.bytes().all(|byte| byte.is_ascii_hexdigit())
        || message_id.as_ref().is_some_and(|id| id.trim().is_empty() || id.len() > 128)
    {
        return Err("Invalid message manager thumbnail request".into());
    }
    let app = window.app_handle();
    let state = app.state::<MessageManagerState>();
    let _lifecycle = state.lifecycle.lock().await;
    require_session(&state, &session_id)?;
    let request = ThumbnailRequest { session_id, request_id, message_id };
    app.emit_to(MAIN, "message-manager:thumbnail-request", request)
        .map_err(|error| error.to_string())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadRequest {
    session_id: String,
    request_id: u64,
    message_id: String,
}

// 子窗不能指定账号、会话、文件名或路径；仅转给主窗核对已下发的消息。
#[tauri::command]
pub async fn request_message_manager_download(
    window: WebviewWindow,
    session_id: String,
    request_id: u64,
    message_id: String,
) -> Result<(), String> {
    if window.label() != MESSAGE_MANAGER || request_id == 0 || request_id > 9_007_199_254_740_991
        || message_id.trim().is_empty() || message_id.len() > 128
    {
        return Err("Invalid message manager download request".into());
    }
    let app = window.app_handle();
    let state = app.state::<MessageManagerState>();
    let _lifecycle = state.lifecycle.lock().await;
    require_session(&state, &session_id)?;
    let request = DownloadRequest { session_id, request_id, message_id };
    app.emit_to(MAIN, "message-manager:download-request", request)
        .map_err(|error| error.to_string())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocateRequest {
    session_id: String,
    request_id: String,
    message_id: String,
    expires_at: u64,
}

fn take_locate(state: &MessageManagerState, id: &str, request_id: u64) -> Option<PendingLocate> {
    let mut current = session(state);
    let current = current.as_mut().filter(|current| current.id == id)?;
    if current.locate.as_ref()?.request_id != request_id {
        return None;
    }
    current.locate.take()
}

#[tauri::command]
pub async fn request_message_manager_locate(
    window: WebviewWindow,
    session_id: String,
    message_id: String,
) -> Result<bool, String> {
    if window.label() != MESSAGE_MANAGER {
        return Err("Only the message manager can request a message location".into());
    }
    if message_id.trim().is_empty() || message_id.len() > 128 {
        return Err("Invalid message ID".into());
    }

    let app = window.app_handle();
    let state = app.state::<MessageManagerState>();
    let (request_id, deadline, receiver) = {
        let _lifecycle = state.lifecycle.lock().await;
        let request_id = state.locate_sequence.fetch_add(1, Ordering::Relaxed);
        let expires_at = (SystemTime::now() + LOCATE_TIMEOUT)
            .duration_since(UNIX_EPOCH)
            .map_err(|error| error.to_string())?
            .as_millis() as u64;
        let deadline = Instant::now() + LOCATE_TIMEOUT;
        let (reply, receiver) = oneshot::channel();
        {
            let mut current = session(&state);
            let current = current.as_mut()
                .filter(|current| current.id == session_id)
                .ok_or("Message manager session is no longer active")?;
            if current.locate.is_some() {
                return Ok(false);
            }
            current.locate = Some(PendingLocate { request_id, deadline, reply });
        }
        // 子窗只提交消息 ID；真实 chatId 由主窗依据固定会话确定。
        let request = LocateRequest {
            session_id: session_id.clone(),
            request_id: request_id.to_string(),
            message_id,
            expires_at,
        };
        if let Err(error) = app.emit_to(MAIN, "message-manager:locate-request", request) {
            let _ = take_locate(&state, &session_id, request_id);
            return Err(error.to_string());
        }
        (request_id, deadline, receiver)
    };

    // 等待主窗时不持有生命周期锁；子窗关闭时丢弃 sender 并结束等待。
    let result = timeout_at(deadline, receiver).await;
    let _ = take_locate(&state, &session_id, request_id);
    Ok(matches!(result, Ok(Ok(true))))
}

#[tauri::command]
pub async fn complete_message_manager_locate(
    window: WebviewWindow,
    session_id: String,
    request_id: String,
    located: bool,
) -> Result<(), String> {
    if window.label() != MAIN {
        return Err("Only the main window can complete a location request".into());
    }
    let request_id = request_id.parse::<u64>().map_err(|error| error.to_string())?;
    let state = window.app_handle().state::<MessageManagerState>();
    let _lifecycle = state.lifecycle.lock().await;
    let pending = take_locate(&state, &session_id, request_id)
        .ok_or("Message location request is no longer active")?;
    // 只有匹配当前会话和请求、实际定位成功时才聚焦主窗；子窗保持打开。
    let success = located
        && !pending.reply.is_closed()
        && Instant::now() < pending.deadline
        && window.unminimize().is_ok()
        && window.set_focus().is_ok();
    let _ = pending.reply.send(success);
    Ok(())
}

#[tauri::command]
pub async fn publish_message_manager(
    window: WebviewWindow,
    session_id: String,
    message: Value,
) -> Result<(), String> {
    if window.label() != MAIN {
        return Err("Only the main window can publish to the message manager".into());
    }

    let app = window.app_handle();
    let state = app.state::<MessageManagerState>();
    let _lifecycle = state.lifecycle.lock().await;
    require_session(&state, &session_id)?;
    app.emit_to(MESSAGE_MANAGER, "message-manager:update", message)
        .map_err(|error| error.to_string())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Closed {
    session_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    startup_timed_out: Option<bool>,
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if !matches!(event, WindowEvent::Destroyed) {
        return;
    }
    let app = window.app_handle();
    match window.label() {
        MAIN => {
            app.state::<MessageManagerState>().main_destroyed.store(true, Ordering::Release);
            let app = app.clone();
            // 等待进行中的打开命令完成，避免主窗口退出时漏掉正在创建的子窗口。
            tauri::async_runtime::spawn(async move {
                let state = app.state::<MessageManagerState>();
                let _lifecycle = state.lifecycle.lock().await;
                if let Some(manager) = app.get_webview_window(MESSAGE_MANAGER) {
                    if let Err(error) = manager.destroy() {
                        eprintln!("Destroy message manager: {error}");
                    }
                }
            });
        }
        MESSAGE_MANAGER => {
            let state = app.state::<MessageManagerState>();
            let closed = session(&state).take().map(|current| Closed {
                session_id: current.id,
                startup_timed_out: matches!(current.startup, Startup::TimedOut).then_some(true),
            });
            if let Some(closed) = closed {
                let _ = app.emit_to(MAIN, "message-manager:closed", closed);
            }
        }
        _ => {}
    }
}
