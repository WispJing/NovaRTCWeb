//! NovaRTC IM 入口；桌面截图只在 Rust 内存中流转，不落盘或自动上传。
#[cfg(target_os = "windows")]
mod download;
#[cfg(desktop)]
mod image_viewer;
#[cfg(desktop)]
mod message_manager;
#[cfg(desktop)]
mod moments;
mod message_store;
#[cfg(desktop)]
mod screenshot;
#[cfg(desktop)]
mod taskbar;
#[cfg(target_os = "windows")]
mod tray;
#[cfg(target_os = "windows")]
mod web_update;

// 在创建插件、WebView 和更新会话前确定目录，不依赖快捷方式的工作目录。
#[cfg(target_os = "windows")]
fn prepare_data_dir() -> std::io::Result<std::path::PathBuf> {
    use std::{env, fs, io, os::windows::fs::MetadataExt};
    let root = env::current_exe()?.with_file_name("data");
    let temp = root.join("temp");
    for dir in [&root, &temp, &root.join("downloads")] {
        fs::create_dir_all(dir)?;
        let metadata = fs::symlink_metadata(dir)?;
        // 不允许目录联接将数据重定向到安装目录外。
        if !metadata.is_dir() || metadata.file_attributes() & 0x400 != 0 {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "无效的数据目录"));
        }
        tempfile::NamedTempFile::new_in(dir)?;
    }
    // 仅调整当前进程，录音插件、前端 tempDir() 和 $TEMP 权限使用同一路径。
    env::set_var("TEMP", &temp);
    env::set_var("TMP", &temp);
    Ok(root)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "windows")]
    let data_dir = match prepare_data_dir() {
        Ok(dir) => dir,
        Err(error) => {
            use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR};
            let message: Vec<u16> = format!("无法初始化安装目录下的 data 文件夹，请将 NovaRTC 安装到当前用户可写的位置。\n{error}\0")
                .encode_utf16().collect();
            let title: Vec<u16> = "NovaRTC\0".encode_utf16().collect();
            unsafe { MessageBoxW(std::ptr::null_mut(), message.as_ptr(), title.as_ptr(), MB_ICONERROR); }
            return;
        }
    };
    let builder = tauri::Builder::default();
    // 首个插件先拦截重复启动，避免创建第二个 WebView、托盘和全局快捷键。
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        #[cfg(target_os = "windows")]
        tray::open_main(app);
        #[cfg(not(target_os = "windows"))]
        {
            use tauri::Manager;
            if let Some(window) = app.get_webview_window("main") {
                if let Err(error) = window.show().and_then(|_| window.unminimize()).and_then(|_| window.set_focus()) {
                    eprintln!("Open NovaRTC main window: {error}");
                }
            }
        }
    }));
    let builder = builder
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
            .manage(moments::Bridge::default())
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
                if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                    moments::close(window.app_handle());
                }
                if window.label() == "main"
                    && matches!(event, tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed) {
                    screenshot::on_main_closed(window.app_handle());
                }
            })
            .invoke_handler(tauri::generate_handler![
                message_store::message_cache,
                message_store::inbox::message_inbox,
                message_store::outbox::message_outbox,
                #[cfg(target_os = "windows")]
                message_store::media::media_cache_supported,
                #[cfg(target_os = "windows")]
                message_store::media::media_cache_get,
                #[cfg(target_os = "windows")]
                message_store::media::media_cache_put,
                #[cfg(target_os = "windows")]
                message_store::media::media_cache,
                image_viewer::image_viewer_supported,
                image_viewer::request_image_viewer_media,
                image_viewer::cancel_image_viewer_media,
                image_viewer::respond_image_viewer_media,
                image_viewer::open_image_viewer,
                image_viewer::image_viewer_ready,
                image_viewer::publish_image_viewer,
                image_viewer::image_viewer_applied,
                image_viewer::close_image_viewer,
                moments::moments_window,
                moments::moments_key,
                message_manager::open_message_manager,
                message_manager::show_message_manager,
                message_manager::close_message_manager,
                message_manager::request_message_manager_page,
                message_manager::request_message_manager_thumbnail,
                message_manager::request_message_manager_download,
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
    let context = {
        let mut context = context;
        if let Some(main) = context.config_mut().app.windows.iter_mut().find(|window| window.label == "main") {
            main.create = false;
        }
        // Tauri 的配置、消息库、缓存、日志以及所有窗口默认的 WebView2 数据均跟随此根目录。
        context.config_mut().app.app_directories_override =
            Some(tauri::utils::config::AppDirectoriesOverride::Root(data_dir.clone()));
        web_update::install(context, data_dir)
    };
    builder.run(context)
        .expect("error while running tauri application");
}
