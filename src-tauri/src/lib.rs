/// NovaRTC IM 桌面端入口
/// 前端为同目录 ../dist 的 Vue3 构建产物，后端地址由前端 env 控制
/// 插件：
/// - tauri-plugin-screenshots：截图（发送图片消息）
/// - tauri-plugin-audio-recorder：麦克风录音（语音消息，桌面输出 WAV）
/// - tauri-plugin-fs：读取截图/录音产物用于上传
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_screenshots::init())
        .plugin(tauri_plugin_audio_recorder::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
