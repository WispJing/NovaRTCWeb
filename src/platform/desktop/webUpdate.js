// Windows 主窗口只能读取版本、确认首屏和请求检查；资源地址、验签和激活均由原生端控制。
import { PlatformError } from '../errors.js';
import { callNative } from './ipc.js';

export function createWebUpdate() {
    return {
        status: () => callNative('web_update_status'),
        ready: () => callNative('web_update_ready'),
        async check() {
            try {
                return await callNative('web_update_check');
            } catch (error) {
                // 只将原生端明确标记的网络错误交给上层退避，校验和写盘失败不自动重试。
                if (error.cause === 'NETWORK') throw new PlatformError('NETWORK', '更新服务连接失败', error);
                throw error;
            }
        },
    };
}
