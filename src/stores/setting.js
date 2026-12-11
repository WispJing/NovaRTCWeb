// 个人偏好设置（后端暂无设置接口，本地持久化）

import { defineStore } from 'pinia';
import { getSetting, setSetting } from '@/utils/storage.js';

export const useSettingStore = defineStore('setting', {
    state: () => ({ ...getSetting() }),

    actions: {
        update(patch) {
            Object.assign(this, patch);
            setSetting({
                sendKey: this.sendKey,
                sound: this.sound,
                browserNotify: this.browserNotify,
                closeToTray: this.closeToTray,
                theme: this.theme,
                fullscreen: this.fullscreen,
                conversationListWidth: this.conversationListWidth,
                chatInputHeight: this.chatInputHeight,
            });
        },
    },
});
