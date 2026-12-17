//! NovaRTC IM 入口；桌面截图只在 Rust 内存中流转，不落盘或自动上传。
#[cfg(target_os = "windows")]
mod download;
#[cfg(desktop)]
mod image_viewer;
#[cfg(desktop)]
mod message_manager;
mod message_store;
#[cfg(desktop)]
mod screenshot;
#[cfg(desktop)]
mod taskbar;
#[cfg(target_os = "windows")]
mod tray;
#[cfg(target_os = "windows")]
mod web_update;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .manage(message_store::MessageStore::default())
        .plugin(tauri_plugin_audio_recorder::init())
        .plugin(tauri_plugin_fs::init());

    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![message_store::message_cache]);

    #[cfg(desktop)]
    let builder = {
        use tauri::Manager;
        use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

        builder
            .manage(screenshot::ScreenshotState::default())
            .manage(image_viewer::ImageViewerState::default())
            .manage(message_manager::MessageManagerState::default())
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())
            .setup(|app| {
                #[cfg(target_os = "windows")]
                if let Some(config) = app.config().app.windows.iter().find(|window| window.label == "main") {
                    web_update::watch_trial(app.handle());
                    tauri::WebviewWindowBuilder::from_config(app, config)?
                        .on_web_resource_request(web_update::cache_policy)
                        .on_download(download::on_download)
                        .build()?;
                }
                #[cfg(target_os = "windows")]
                if let Err(error) = tray::setup(app.handle()) {
                    // 托盘不可用时仍可正常打开和关闭主窗口。
                    eprintln!("Initialize NovaRTC tray: {error}");
                }

                // Rust 注册，不授予 Webview 注册/注销系统快捷键的权限。
                if let Err(error) = app.global_shortcut().on_shortcut("Ctrl+Alt+A", |app, _, event| {
                    if event.state == ShortcutState::Pressed && screenshot::is_enabled(app) {
                        let app = app.clone();
                        tauri::async_runtime::spawn(async move {
                            if let Err(error) = screenshot::start(app.clone()).await {
                                screenshot::report_error(&app, error);
                            }
                        });
                    }
                }) {
                    // 前端监听器挂载较晚，先保存错误供主窗口查询，避免启动事件丢失。
                    screenshot::set_shortcut_error(app.handle(), format!("Register Ctrl+Alt+A: {error}"));
                }
                Ok(())
            })
            .on_window_event(|window, event| {
                image_viewer::on_window_event(window, event);
                message_manager::on_window_event(window, event);
                if window.label() == "main"
                    && matches!(event, tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed) {
                    screenshot::on_main_closed(window.app_handle());
                }
            })
            .invoke_handler(tauri::generate_handler![
                message_store::message_cache,
                message_store::inbox::message_inbox,
                message_store::outbox::message_outbox,
                image_viewer::image_viewer_supported,
                image_viewer::open_image_viewer,
                image_viewer::image_viewer_ready,
                image_viewer::publish_image_viewer,
                image_viewer::image_viewer_applied,
                image_viewer::close_image_viewer,
                message_manager::open_message_manager,
                message_manager::show_message_manager,
                message_manager::close_message_manager,
                message_manager::request_message_manager_page,
                message_manager::request_message_manager_locate,
                message_manager::complete_message_manager_locate,
                message_manager::publish_message_manager,
                screenshot::start_screenshot,
                screenshot::take_screenshot_shortcut_error,
                screenshot::set_screenshot_enabled,
                screenshot::screenshot_info,
                screenshot::screenshot_image,
                screenshot::screenshot_ready,
                screenshot::complete_screenshot,
                screenshot::take_screenshot,
                screenshot::cancel_screenshot,
                taskbar::set_taskbar_unread,
                taskbar::set_tray_unread,
                taskbar::hide_main_to_tray,
                #[cfg(target_os = "windows")]
                web_update::web_update_status,
                #[cfg(target_os = "windows")]
                web_update::web_update_ready,
                #[cfg(target_os = "windows")]
                web_update::web_update_check,
                #[cfg(target_os = "windows")]
                web_update::web_update_restart,
            ])
    };

    let context = tauri::generate_context!();
    // Windows 主窗口需在 setup 中绑定下载回调，保留原配置但不重复创建。
    #[cfg(target_os = "windows")]
    let (builder, context) = {
        let mut context = context;
        if let Some(main) = context.config_mut().app.windows.iter_mut().find(|window| window.label == "main") {
            main.create = false;
        }
        let update = web_update::prepare(&mut context);
        (builder.manage(update), context)
    };
    builder.run(context)
        .expect("error while running tauri application");
}
