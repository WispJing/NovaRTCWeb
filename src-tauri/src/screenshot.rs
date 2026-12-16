//! 桌面截图 IPC：捕获和结果仅保存在内存，按窗口与会话授权隔离，不落盘或远程捕获。
use std::io::Cursor;
use std::sync::{Mutex, MutexGuard};

use image::{DynamicImage, ImageFormat};
use serde::Serialize;
use tauri::{
    ipc::{InvokeBody, Request, Response}, AppHandle, Emitter, Manager, PhysicalPosition,
    PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

const MAIN: &str = "main";
const OVERLAY: &str = "screenshot";
const MAX_PNG_BYTES: usize = 64 * 1024 * 1024;

#[derive(Clone, Copy, Serialize)]
pub struct ScreenshotInfo {
    width: u32,
    height: u32,
}

struct Capture {
    info: ScreenshotInfo,
    png: Vec<u8>,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
}

struct Completed {
    context: String,
    png: Vec<u8>,
}

#[derive(Default)]
struct Pipeline {
    enabled: bool,
    context: Option<String>,
    ready: bool,
    generation: u64,
    active: bool,
    // 取消会使 generation 失效，但无法中断 xcap 系统调用；工作线程真正退出前拒绝重启。
    capturing: bool,
    finishing: bool,
    capture: Option<Capture>,
    result: Option<Completed>,
    shortcut_error: Option<String>,
}

#[derive(Default)]
pub struct ScreenshotState {
    pipeline: Mutex<Pipeline>,
    lifecycle: tokio::sync::Mutex<()>,
}

fn lock(app: &AppHandle) -> MutexGuard<'_, Pipeline> {
    // 中毒锁恢复后仍可取消与清理，避免一次捕获失败永久锁死 IPC。
    app.state::<ScreenshotState>().inner().pipeline.lock().unwrap_or_else(|e| e.into_inner())
}

async fn lifecycle(app: &AppHandle) -> tokio::sync::MutexGuard<'_, ()> {
    app.state::<ScreenshotState>().inner().lifecycle.lock().await
}

#[cfg(target_os = "windows")]
use crate::tray::main_is_hidden as main_is_hidden_in_tray;

#[cfg(not(target_os = "windows"))]
fn main_is_hidden_in_tray(_app: &AppHandle) -> bool {
    false
}

pub fn is_enabled(app: &AppHandle) -> bool {
    !main_is_hidden_in_tray(app) && lock(app).enabled
}

#[cfg(target_os = "windows")]
pub async fn hide_main_for_tray(window: &WebviewWindow) -> Result<(), String> {
    let app = window.app_handle();
    let _window_guard = lifecycle(app).await;
    window.hide().map_err(|error| error.to_string())?;
    // 取消在途截图但保留当前会话的授权；稍后恢复主窗口仍可正常截图。
    if let Err(error) = reset(app, true, false) {
        report_error(app, error);
    }
    Ok(())
}

pub fn set_shortcut_error(app: &AppHandle, error: String) {
    lock(app).shortcut_error = Some(error);
}

fn require_window(window: &WebviewWindow, expected: &str) -> Result<(), String> {
    if window.label() == expected {
        Ok(())
    } else {
        Err("This window is not allowed to use this screenshot command".into())
    }
}

pub fn report_error(app: &AppHandle, error: impl Into<String>) {
    let _ = app.emit_to(MAIN, "screenshot-error", error.into());
}

fn restore_main(app: &AppHandle) {
    if main_is_hidden_in_tray(app) {
        return;
    }
    if let Some(main) = app.get_webview_window(MAIN) {
        for result in [main.unminimize(), main.show(), main.set_focus()] {
            if let Err(error) = result {
                report_error(app, format!("Restore main window: {error}"));
            }
        }
    }
}

// 调用窗口 API 时不持有状态锁，Destroyed 会重入清理；窗口操作由 lifecycle 串行化。
fn reset(app: &AppHandle, clear_result: bool, restore: bool) -> Result<(), String> {
    reset_generation(app, None, clear_result, restore)
}

fn reset_generation(app: &AppHandle, expected: Option<u64>, clear_result: bool, restore: bool) -> Result<(), String> {
    let had_session = {
        let mut state = lock(app);
        if expected.is_some_and(|generation| state.generation != generation) {
            return Ok(());
        }
        let had_session = state.active;
        state.ready = false;
        state.generation = state.generation.wrapping_add(1);
        state.active = false;
        state.finishing = false;
        state.capture = None;
        if clear_result {
            state.result = None;
        }
        had_session
    };
    let destroyed = app.get_webview_window(OVERLAY)
        .map(|window| window.destroy().map_err(|error| error.to_string()))
        .unwrap_or(Ok(()));
    if restore && had_session {
        restore_main(app);
    }
    destroyed
}

#[derive(Clone)]
struct Target {
    name: Option<String>,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
}

impl From<tauri::Monitor> for Target {
    fn from(monitor: tauri::Monitor) -> Self {
        Self {
            name: monitor.name().cloned(),
            position: *monitor.position(),
            size: *monitor.size(),
        }
    }
}

// 已核对 xcap 0.9.11：Monitor 元数据与 capture_image 均返回 Result。
// 原生 monitor 句柄与 PNG 编码都留在阻塞工作线程中。
fn capture_target(target: Target, primary: Target) -> Result<Capture, String> {
    let monitors = xcap::Monitor::all().map_err(|error| error.to_string())?;
    // 优先物理几何；名称只在唯一匹配时可信，同型号/同名显示器不能按枚举顺序选取。
    let selected = monitors.iter().find(|monitor| {
        monitor.x().ok() == Some(target.position.x)
            && monitor.y().ok() == Some(target.position.y)
            && monitor.width().ok() == Some(target.size.width)
            && monitor.height().ok() == Some(target.size.height)
    }).or_else(|| {
        let name = target.name.as_ref()?;
        let mut matches = monitors.iter().filter(|monitor| monitor.name().ok().as_ref() == Some(name));
        let monitor = matches.next()?;
        if matches.next().is_none() { Some(monitor) } else { None }
    });
    // 显示器热拔插或标识/坐标无法匹配时，捕获与覆盖层同时回退主屏，避免显示在错误屏上。
    let (monitor, target) = match selected {
        Some(monitor) => (monitor, target),
        None => (monitors.iter().find(|monitor| monitor.is_primary().unwrap_or(false))
            .ok_or("No primary monitor available")?, primary),
    };
    let image = monitor.capture_image().map_err(|error| error.to_string())?;
    let info = ScreenshotInfo { width: image.width(), height: image.height() };
    let mut png = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(image).write_to(&mut png, ImageFormat::Png)
        .map_err(|error| error.to_string())?;
    Ok(Capture { info, png: png.into_inner(), position: target.position, size: target.size })
}

async fn begin(app: &AppHandle, generation: u64) -> Result<(), String> {
    let window_guard = lifecycle(app).await;
    let authorized = {
        let state = lock(app);
        state.generation == generation && state.enabled && state.active && !main_is_hidden_in_tray(app)
    };
    if !authorized {
        return Ok(());
    }
    let main = app.get_webview_window(MAIN).ok_or("Main window is unavailable")?;
    let primary = main.primary_monitor().map_err(|error| error.to_string())?
        .ok_or("No primary monitor available")?;
    let target = main.cursor_position().ok()
        .and_then(|point| main.monitor_from_point(point.x, point.y).ok().flatten())
        .unwrap_or_else(|| primary.clone());
    main.hide().map_err(|error| error.to_string())?;
    if lock(app).generation != generation {
        restore_main(app);
        return Ok(());
    }
    // 捕获本身可能卡在系统权限/驱动调用里，不能等建好 overlay 后才开始计时。
    // 看门狗只撤销代次并恢复主窗口，不清 capturing；原生工作线程退出前仍拒绝新截图。
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(15)).await;
        let _window_guard = lifecycle(&handle).await;
        let timed_out = {
            let state = lock(&handle);
            state.generation == generation && state.active && state.capturing
                && state.capture.is_none()
        };
        if timed_out {
            if let Err(error) = reset_generation(&handle, Some(generation), true, true) {
                report_error(&handle, error);
            }
            report_error(&handle, "Screenshot capture did not finish within 15 seconds");
        }
    });
    drop(window_guard);
    let captured = tauri::async_runtime::spawn_blocking(move || {
        // 给桌面合成器留出移除主窗口的时间，防止截图包含聊天窗口。
        std::thread::sleep(std::time::Duration::from_millis(5));
        capture_target(target.into(), primary.into())
    }).await.map_err(|error| format!("Screenshot worker failed: {error}"))?;
    let _window_guard = lifecycle(app).await;
    {
        let mut state = lock(app);
        if !state.enabled || !state.active || state.generation != generation {
            return Ok(());
        }
        state.capture = Some(captured?);
    }
    // 在异步命令/任务中建窗口，不在同步事件回调中创建，规避 WebView2 死锁。
    let overlay = WebviewWindowBuilder::new(app, OVERLAY,
        WebviewUrl::App("index.html?screenshot=1".into()))
        .title("Screenshot")
        .visible(false)
        .focused(false)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false);
    #[cfg(target_os = "windows")]
    let overlay = overlay.on_web_resource_request(crate::web_update::cache_policy);
    let overlay = overlay.build().map_err(|error| error.to_string())?;
    let (position, size) = {
        let state = lock(app);
        let capture = state.capture.as_ref().ok_or("Screenshot was cancelled")?;
        (capture.position, capture.size)
    };
    overlay.set_position(position).map_err(|error| error.to_string())?;
    overlay.set_size(size).map_err(|error| error.to_string())?;
    let handle = app.clone();
    overlay.on_window_event(move |event| {
        if matches!(event, WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed) {
            let should_clean = {
                let state = lock(&handle);
                state.generation == generation && state.active && !state.finishing
            };
            if should_clean {
                let handle = handle.clone();
                tauri::async_runtime::spawn(async move {
                    let _window_guard = lifecycle(&handle).await;
                    // 调度后再次按代次校验，完成/取消可能已经抢先清理。
                    if let Err(error) = reset_generation(&handle, Some(generation), true, true) {
                        report_error(&handle, error);
                    }
                });
            }
        }
    });
    let valid = {
        let state = lock(app);
        state.enabled && state.active && state.generation == generation
    };
    if !valid {
        overlay.destroy().map_err(|error| error.to_string())?;
    } else {
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(15)).await;
            let _window_guard = lifecycle(&handle).await;
            let timed_out = {
                let state = lock(&handle);
                state.active && state.generation == generation && !state.ready
            };
            if timed_out {
                let _ = reset_generation(&handle, Some(generation), true, true);
                report_error(&handle, "Screenshot overlay did not become ready within 15 seconds");
            }
        });
    }
    Ok(())
}

/// 主窗口 invoke 与 Rust 全局快捷键共用的唯一入口。
pub async fn start(app: AppHandle) -> Result<(), String> {
    let generation = {
        let mut state = lock(&app);
        if !state.enabled || main_is_hidden_in_tray(&app) {
            return Err("Screenshot is disabled for the current conversation".into());
        }
        if state.active || state.capturing || state.result.is_some()
            || app.get_webview_window(OVERLAY).is_some() {
            return Err("A screenshot is already active or its result has not been taken".into());
        }
        state.generation = state.generation.wrapping_add(1);
        state.active = true;
        state.ready = false;
        state.capturing = true;
        state.generation
    };
    let result = begin(&app, generation).await;
    // 也覆盖启动工作线程前的错误，例如主窗口或显示器已不存在。
    {
        let mut state = lock(&app);
        state.capturing = false;
    }
    if result.is_err() {
        let _window_guard = lifecycle(&app).await;
        let _ = reset_generation(&app, Some(generation), true, true);
    }
    result
}

#[tauri::command]
pub async fn start_screenshot(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    require_window(&window, MAIN)?;
    start(app).await
}

#[tauri::command]
pub fn take_screenshot_shortcut_error(app: AppHandle, window: WebviewWindow) -> Result<Option<String>, String> {
    require_window(&window, MAIN)?;
    Ok(lock(&app).shortcut_error.take())
}

#[tauri::command]
pub async fn set_screenshot_enabled(app: AppHandle, window: WebviewWindow, enabled: bool, context: Option<String>) -> Result<(), String> {
    require_window(&window, MAIN)?;
    let _window_guard = lifecycle(&app).await;
    if enabled && context.as_ref().map_or(true, |value| value.is_empty() || value.len() > 1024) {
        return Err("A nonempty screenshot context (at most 1024 bytes) is required".into());
    }
    let changed = {
        let mut state = lock(&app);
        let changed = state.context != context;
        state.enabled = enabled;
        state.context = if enabled { context } else { None };
        changed
    };
    if !enabled || changed {
        reset(&app, true, true).inspect_err(|error| report_error(&app, error.clone()))?;
    }
    Ok(())
}

#[tauri::command]
pub fn screenshot_info(app: AppHandle, window: WebviewWindow) -> Result<ScreenshotInfo, String> {
    require_window(&window, OVERLAY)?;
    lock(&app).capture.as_ref().map(|capture| capture.info).ok_or("No screenshot capture".into())
}

#[tauri::command]
pub fn screenshot_image(app: AppHandle, window: WebviewWindow) -> Result<Response, String> {
    require_window(&window, OVERLAY)?;
    lock(&app).capture.as_ref().map(|capture| Response::new(capture.png.clone()))
        .ok_or("No screenshot capture".into())
}

#[tauri::command]
pub async fn screenshot_ready(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    require_window(&window, OVERLAY)?;
    let _window_guard = lifecycle(&app).await;
    let (generation, position, size) = {
        let state = lock(&app);
        let capture = state.capture.as_ref().ok_or("No screenshot capture")?;
        if !state.active || !state.enabled || state.finishing {
            return Err("Screenshot is not active".into());
        }
        (state.generation, capture.position, capture.size)
    };
    let result: Result<(), String> = (|| {
        // Builder 默认尺寸是逻辑像素；显示前再次设置物理屏幕坐标/尺寸。
        window.set_position(position).map_err(|error| error.to_string())?;
        window.set_size(size).map_err(|error| error.to_string())?;
        if lock(&app).generation != generation {
            return Err("Screenshot was cancelled".into());
        }
        window.show().map_err(|error| error.to_string())?;
        window.set_focus().map_err(|error| error.to_string())?;
        let mut state = lock(&app);
        if state.generation == generation {
            state.ready = true;
        }
        Ok(())
    })();
    if let Err(error) = &result {
        if lock(&app).generation == generation {
            let _ = reset(&app, true, true);
        }
        report_error(&app, error.clone());
    }
    result
}

#[tauri::command]
pub async fn complete_screenshot(app: AppHandle, window: WebviewWindow, request: Request<'_>) -> Result<(), String> {
    require_window(&window, OVERLAY)?;
    let _window_guard = lifecycle(&app).await;
    let bytes = match request.body() {
        InvokeBody::Raw(bytes) if bytes.len() > MAX_PNG_BYTES => return Err("截图数据超过 64 MiB".into()),
        InvokeBody::Raw(bytes) if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") => return Err("截图数据不是有效的 PNG".into()),
        InvokeBody::Raw(bytes) => bytes.clone(),
        _ => return Err("截图 IPC 未使用二进制传输，请检查 WebView 的 IPC 连接和 CSP 配置".into()),
    };
    // 只读取 PNG 尺寸、不分配解码位图；原样保留前端提交的 PNG bytes。
    let (width, height) = image::ImageReader::with_format(Cursor::new(&bytes), ImageFormat::Png)
        .into_dimensions().map_err(|error| format!("Invalid screenshot PNG: {error}"))?;
    {
        let mut state = lock(&app);
        let info = state.capture.as_ref().ok_or("No screenshot capture")?.info;
        if !state.enabled || !state.active || state.finishing {
            return Err("Screenshot is not active".into());
        }
        if width == 0 || height == 0 || width > info.width || height > info.height {
            return Err("Result dimensions exceed the captured screen".into());
        }
        let context = state.context.clone().ok_or("No screenshot context")?;
        state.finishing = true;
        state.result = Some(Completed { context, png: bytes });
        state.capture = None;
    }
    let context = lock(&app).result.as_ref().map(|result| result.context.clone())
        .ok_or("Screenshot was cancelled")?;
    // 销毁前使旧会话失效，避免 Destroyed 清理回调擦除已经完成的结果。
    if let Err(error) = reset(&app, false, true) {
        // 即使系统销毁失败也通知主窗口领取，不能留下无法领取的结果阻塞下一次截图。
        report_error(&app, error);
    }
    app.emit_to(MAIN, "screenshot-completed", serde_json::json!({ "context": context })).map_err(|error| {
        let error = error.to_string();
        report_error(&app, error.clone());
        error
    })
}

#[tauri::command]
pub fn take_screenshot(app: AppHandle, window: WebviewWindow, context: String) -> Result<Response, String> {
    require_window(&window, MAIN)?;
    let mut state = lock(&app);
    if !state.enabled || state.active || state.finishing
        || state.result.as_ref().map_or(true, |result| result.context != context)
        || state.context.as_deref() != Some(context.as_str()) {
        return Err("No completed screenshot for this context".into());
    }
    state.result.take().map(|result| Response::new(result.png)).ok_or("No completed screenshot".into())
}

#[tauri::command]
pub async fn cancel_screenshot(app: AppHandle, window: WebviewWindow, reason: Option<String>) -> Result<(), String> {
    require_window(&window, OVERLAY)?;
    let _window_guard = lifecycle(&app).await;
    reset(&app, true, true).inspect_err(|error| report_error(&app, error.clone()))?;
    if let Some(reason) = reason.filter(|value| !value.trim().is_empty()) {
        report_error(&app, format!("Screenshot overlay failed: {}", reason.chars().take(1024).collect::<String>()));
    }
    Ok(())
}

/// 主窗口关闭/销毁时也撤销授权，丢弃全部内存截图数据。
pub fn on_main_closed(app: &AppHandle) {
    lock(app).enabled = false;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let _window_guard = lifecycle(&app).await;
        if let Err(error) = reset(&app, true, false) {
            report_error(&app, error);
        }
    });
}
