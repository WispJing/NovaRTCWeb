//! Windows 主窗口的任务栏角标、托盘未读和隐藏入口。

#[tauri::command]
pub fn set_taskbar_unread(window: tauri::WebviewWindow, has_unread: bool) -> Result<(), String> {
    // 使用 Tauri 注入的真实调用窗口，子窗口不能替主窗口设置角标。
    if window.label() != "main" {
        return Err("Only the main window can update the taskbar badge".into());
    }

    #[cfg(target_os = "windows")]
    window
        .set_overlay_icon(has_unread.then(unread_icon))
        .map_err(|error| error.to_string())?;

    #[cfg(not(target_os = "windows"))]
    let _ = has_unread;

    Ok(())
}

#[tauri::command]
pub async fn set_tray_unread(window: tauri::WebviewWindow, has_unread: bool, flash: bool) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Only the main window can update the tray icon".into());
    }
    #[cfg(target_os = "windows")]
    crate::tray::update_unread(window, has_unread, flash).await;
    #[cfg(not(target_os = "windows"))]
    let _ = (has_unread, flash);
    Ok(())
}

#[tauri::command]
pub async fn hide_main_to_tray(window: tauri::WebviewWindow) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("Only the main window can hide to the tray".into());
    }
    #[cfg(target_os = "windows")]
    return crate::tray::hide_main(window).await;
    #[cfg(not(target_os = "windows"))]
    Ok(false)
}

#[cfg(target_os = "windows")]
fn unread_icon() -> tauri::image::Image<'static> {
    // 16×16 RGBA，留出透明边缘；白色描边在深浅任务栏上都能与主图标区分。
    const SIZE: u32 = 16;
    let mut rgba = Vec::with_capacity((SIZE * SIZE * 4) as usize);
    let center = SIZE as f32 / 2.0;
    for y in 0..SIZE {
        for x in 0..SIZE {
            let distance = (x as f32 + 0.5 - center).hypot(y as f32 + 0.5 - center);
            let alpha = ((7.0 - distance).clamp(0.0, 1.0) * 255.0).round() as u8;
            let edge = (distance - 4.75).clamp(0.0, 1.0);
            rgba.extend([
                (220.0 + 35.0 * edge).round() as u8,
                (38.0 + 217.0 * edge).round() as u8,
                (38.0 + 217.0 * edge).round() as u8,
                alpha,
            ]);
        }
    }
    tauri::image::Image::new_owned(rgba, SIZE, SIZE)
}
