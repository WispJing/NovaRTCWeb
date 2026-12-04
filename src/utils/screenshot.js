// 主窗口截图授权协调器：跨编辑器实例串行切换授权，旧实例不能撤销新实例的会话。
let desired = null;
let queue = Promise.resolve();

export function syncScreenshotAccess(owner, context = null) {
    if (context) {
        desired = { owner, context };
    } else if (desired?.owner === owner) {
        desired = null;
    } else {
        return queue;
    }
    const target = desired;
    queue = queue.catch(() => {}).then(async () => {
        if (target !== desired) return;
        const { invoke } = await import('@tauri-apps/api/core');
        if (target !== desired) return;
        await invoke('set_screenshot_enabled', { enabled: false, context: null });
        if (target && target === desired) {
            await invoke('set_screenshot_enabled', { enabled: true, context: target.context });
        }
    });
    return queue;
}
