//! Windows 系统托盘：负责主窗口恢复、退出和未读提醒，不拦截窗口关闭。
use std::time::Duration;
use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewWindow,
};

use tokio::sync::Mutex;

const TRAY_ID: &str = "novartc-tray";
const FLASH_INTERVAL: Duration = Duration::from_millis(400);
const FLASH_STEPS: u8 = 6;

#[derive(Default)]
struct UnreadState {
    has_unread: bool,
    flashing: bool,
    generation: u64,
}

struct TrayIcons {
    normal: Image<'static>,
    unread: Image<'static>,
    state: Mutex<UnreadState>,
    visibility: Mutex<()>,
    hidden_to_tray: std::sync::atomic::AtomicBool,
}

const OPEN_ID: &str = "novartc-tray-open";
const EXIT_ID: &str = "novartc-tray-exit";

pub fn setup(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let icon = app.default_window_icon().cloned().ok_or_else(|| {
        std::io::Error::new(std::io::ErrorKind::NotFound, "NovaRTC tray icon not found")
    })?;
    let open = MenuItem::with_id(app, OPEN_ID, "打开主页", true, None::<&str>)?;
    let exit = MenuItem::with_id(app, EXIT_ID, "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &exit])?;

    let normal = Image::new_owned(icon.rgba().to_vec(), icon.width(), icon.height());
    let unread = draw_unread_dot(&normal);
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(normal.clone())
        .tooltip("NovaRTC")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            OPEN_ID => open_main(app),
            EXIT_ID => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(event, TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }) {
                open_main(tray.app_handle());
            }
        })
        .build(app)?;
    app.manage(TrayIcons {
        normal,
        unread,
        state: Mutex::default(),
        visibility: Mutex::default(),
        hidden_to_tray: std::sync::atomic::AtomicBool::new(false),
    });
    Ok(())
}

pub async fn update_unread(window: WebviewWindow, has_unread: bool, flash: bool) {
    let app = window.app_handle();
    let (Some(icons), Some(tray)) = (app.try_state::<TrayIcons>(), app.tray_by_id(TRAY_ID)) else {
        return;
    };
    let mut state = icons.state.lock().await;
    if state.has_unread != has_unread {
        state.has_unread = has_unread;
        state.flashing = false;
        state.generation = state.generation.wrapping_add(1);
        paint_icon(&tray, &icons, has_unread);
        let tooltip = if has_unread { "NovaRTC · 有未读消息" } else { "NovaRTC" };
        if let Err(error) = tray.set_tooltip(Some(tooltip)) {
            eprintln!("Update NovaRTC tray tooltip: {error}");
        }
    }
    // 历史未读只点亮红点；连续到达的新消息合并到同一轮，避免持续闪烁。
    if !has_unread || !flash || state.flashing || window.is_focused().unwrap_or(true) {
        return;
    }
    state.flashing = true;
    state.generation = state.generation.wrapping_add(1);
    let generation = state.generation;
    drop(state);
    drop(icons);
    tauri::async_runtime::spawn(flash_icon(window, tray, generation));
}

async fn flash_icon(window: WebviewWindow, tray: TrayIcon, generation: u64) {
    let Some(icons) = window.app_handle().try_state::<TrayIcons>() else {
        return;
    };
    for step in 1..=FLASH_STEPS {
        tokio::time::sleep(FLASH_INTERVAL).await;
        let mut state = icons.state.lock().await;
        // 已读、登出或更新代次后，旧动画不得再改写图标。
        if state.generation != generation || !state.has_unread {
            return;
        }
        if step == FLASH_STEPS || window.is_focused().unwrap_or(true) {
            state.flashing = false;
            paint_icon(&tray, &icons, true);
            return;
        }
        paint_icon(&tray, &icons, step % 2 == 0);
    }
}

fn paint_icon(tray: &TrayIcon, icons: &TrayIcons, show_dot: bool) {
    let icon = if show_dot { &icons.unread } else { &icons.normal };
    if let Err(error) = tray.set_icon(Some(icon.clone())) {
        eprintln!("Update NovaRTC tray icon: {error}");
    }
}

fn draw_unread_dot(icon: &Image<'_>) -> Image<'static> {
    let (width, height) = (icon.width(), icon.height());
    let mut rgba = icon.rgba().to_vec();
    let radius = width.min(height) as f32 * 0.22;
    let border = (radius * 0.22).max(1.0);
    let (cx, cy) = (width as f32 - radius, height as f32 - radius);
    // 右下角的红点加白边，保留原标识，保证 16px 下仍可辨识。
    for y in 0..height {
        for x in 0..width {
            let distance = (x as f32 + 0.5 - cx).hypot(y as f32 + 0.5 - cy);
            if distance <= radius {
                let offset = ((y * width + x) * 4) as usize;
                let pixel = if distance <= radius - border {
                    [220, 38, 38, 255]
                } else {
                    [255, 255, 255, 255]
                };
                rgba[offset..offset + 4].copy_from_slice(&pixel);
            }
        }
    }
    Image::new_owned(rgba, width, height)
}

pub fn main_is_hidden(app: &AppHandle) -> bool {
    app.try_state::<TrayIcons>().is_some_and(|icons| {
        icons.hidden_to_tray.load(std::sync::atomic::Ordering::Relaxed)
    })
}

pub async fn hide_main(window: WebviewWindow) -> Result<bool, String> {
    let app = window.app_handle();
    let Some(icons) = app.try_state::<TrayIcons>() else {
        return Ok(false);
    };
    if app.tray_by_id(TRAY_ID).is_none() {
        return Ok(false);
    }
    let _visibility = icons.visibility.lock().await;
    // 先标记为主动驻留，防止截图取消或看门狗把主窗口重新显示。
    icons.hidden_to_tray.store(true, std::sync::atomic::Ordering::Relaxed);
    if let Err(error) = crate::screenshot::hide_main_for_tray(&window).await {
        icons.hidden_to_tray.store(false, std::sync::atomic::Ordering::Relaxed);
        return Err(error);
    }
    Ok(true)
}

pub fn open_main(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        // 重复启动也走此入口；托盘初始化失败时仍可唤起主窗口。
        let icons = app.try_state::<TrayIcons>();
        let _visibility = match &icons {
            Some(icons) => Some(icons.visibility.lock().await),
            None => None,
        };
        // 恢复同一个 WebView，保留登录态、聊天连接和当前页面。
        let result = window.show().and_then(|_| {
            if icons.as_ref().is_some_and(|icons| icons.hidden_to_tray.swap(false, std::sync::atomic::Ordering::Relaxed)) {
                if let Err(error) = window.emit_to("main", "tray-main-shown", ()) {
                    eprintln!("Notify NovaRTC main window restored from tray: {error}");
                }
            }
            window.unminimize()
        }).and_then(|_| window.set_focus());
        if let Err(error) = result {
            eprintln!("Open NovaRTC main window: {error}");
        }
    });
}
