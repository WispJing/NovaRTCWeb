// 「功能待补」统一提示：尚未接入或当前环境不可用的能力

import { Notification } from 'animal-island-vue';

export function pendingFeature(featureName) {
    Notification.warning({
        message: '功能待补',
        description: `「${featureName}」尚未接入或在当前环境不可用`,
        position: 'topRight',
        duration: 2.5,
    });
}
