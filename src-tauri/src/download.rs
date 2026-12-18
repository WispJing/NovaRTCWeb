//! Windows：只使用 WebView2 回报的实际下载路径，不向网页提供打开任意路径的命令。
use std::{os::windows::process::CommandExt, process::Command};
use tauri::{webview::DownloadEvent, Manager, Webview};

pub fn on_download(webview: Webview, event: DownloadEvent<'_>) -> bool {
    match event {
        // WebView2 会回写请求路径，重复导出时避免覆盖之前的聊天记录。
        DownloadEvent::Requested { destination, .. } => {
            let Ok(root) = webview.path().app_local_data_dir() else { return false };
            let Some(name) = destination.file_name() else { return false };
            if name.to_string_lossy().contains(':') { return false; }
            *destination = root.join("downloads").join(name);
            if !destination.exists() { return true; }
            let Some(stem) = destination.file_stem() else { return false };
            for index in 1..=9999 {
                let mut name = stem.to_owned();
                name.push(format!(" ({index})"));
                if let Some(extension) = destination.extension() {
                    name.push(".");
                    name.push(extension);
                }
                let candidate = destination.with_file_name(name);
                if !candidate.exists() {
                    *destination = candidate;
                    return true;
                }
            }
            return false;
        }
        // 取消、失败或文件已被移走时不打开目录。
        DownloadEvent::Finished { url, path: Some(path), success: true }
            if url.scheme() == "blob" && path.is_absolute() && path.is_file() => {
            if let Err(error) = Command::new("explorer.exe")
                .raw_arg(format!("/select,\"{}\"", path.display()))
                .spawn()
            {
                eprintln!("打开下载文件所在目录失败: {error}");
            }
        }
        _ => {}
    }
    true
}
