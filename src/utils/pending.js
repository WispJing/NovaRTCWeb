// 「功能待补」统一提示：后端暂未支持的能力，点击入口后给出提示

import { Notification } from 'animal-island-vue';

export function pendingFeature(featureName) {
    Notification.warning({
        message: '功能待补',
        description: `「${featureName}」后端暂未支持，后续补充`,
        position: 'topRight',
        duration: 2.5,
    });
}
