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
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent};
use tokio::{
    sync::oneshot,
    time::{timeout_at, Instant},
};

const MAIN: &str = "main";
const MESSAGE_MANAGER: &str = "message-manager";
const LOCATE_TIMEOUT: Duration = Duration::from_secs(35);

struct PendingLocate {
    request_id: u64,
    deadline: Instant,
    reply: oneshot::Sender<bool>,
}

struct Session {
    id: String,
    locate: Option<PendingLocate>,
}

#[derive(Default)]
pub struct MessageManagerState {
    lifecycle: tokio::sync::Mutex<()>,
    session: Mutex<Option<Session>>,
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
        require_session(&state, &session_id)?;
        manager.unminimize().map_err(|error| error.to_string())?;
        return manager.set_focus().map_err(|error| error.to_string());
    }
    {
        let mut current = session(&state);
        if current.is_some() {
            return Err("Message manager window is closing".into());
        }
        *current = Some(Session { id: session_id.clone(), locate: None });
    }

    let url = WebviewUrl::App(format!("index.html?messageManager={session_id}").into());
    let result = WebviewWindowBuilder::new(app, MESSAGE_MANAGER, url)
        .title("消息管理器 - NovaRTC")
        .inner_size(640.0, 560.0)
        .min_inner_size(450.0, 360.0)
        .center()
        .decorations(false)
        .resizable(true)
        .always_on_top(false)
        .build();
    if let Err(error) = result {
        session(&state).take();
        return Err(error.to_string());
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
            let closed = session(&state).take().map(|current| current.id);
            if let Some(session_id) = closed {
                let _ = app.emit_to(MAIN, "message-manager:closed", Closed { session_id });
            }
        }
        _ => {}
    }
}
