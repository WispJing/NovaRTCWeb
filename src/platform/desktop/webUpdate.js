// Windows 主窗口可请求重启，待更新序号、验签和激活均由原生端复核。
import { PlatformError } from '../errors.js';
import { callNative } from './ipc.js';

export function createWebUpdate() {
    return {
        status: () => callNative('web_update_status'),
        ready: () => callNative('web_update_ready'),
        async restart(releaseId) {
            try {
                await callNative('web_update_restart', { releaseId });
            } catch (error) {
                if (error.cause === 'OTHER_INSTANCE') throw new PlatformError('OTHER_INSTANCE', '存在其他客户端实例', error);
                throw error;
            }
        },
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
