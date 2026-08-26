/// NovaRTC IM 桌面端入口
/// 前端为同目录 ../dist 的 Vue3 构建产物，后端地址由前端 env 控制
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
