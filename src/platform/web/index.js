// 普通网页始终挂载主应用，语音使用 MP3 选择器，不加载桌面插件。
import { createAudio } from './audio.js';
import { createInbox } from '../shared/inbox.js';
import { openInbox } from './inbox.js';
import { createMediaCache } from './mediaCache.js';
import { createMessageCache } from './messageCache.js';
import { createOutbox } from './outbox.js';

export function createAdapter() {
    return {
        role: 'main', audio: createAudio(), messageCache: createMessageCache(),
        mediaCache: createMediaCache(),
        inbox: createInbox(openInbox), outbox: createOutbox(),
    };
}
