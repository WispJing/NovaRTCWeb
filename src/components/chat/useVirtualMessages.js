// 聊天和消息管理共用的适配层，保留消息键、气泡定位和原有行接口。
import {computed, toRaw} from 'vue';
import {useVirtualList} from '@/composables/useVirtualList.js';

export function useVirtualMessages(messages, options) {
    const anonymousKeys = new WeakMap();

    // 发送确认补上 messageId 后仍用 localId，避免气泡重建或锚点丢失。
    function keyOf(message) {
        message = toRaw(message);
        if (message.localId) return `local:${message.localId}`;
        if (message.messageId) return `id:${message.messageId}`;
        if (message.chatSeq) return `seq:${message.chatSeq}`;
        if (!anonymousKeys.has(message)) anonymousKeys.set(message, Symbol());
        return anonymousKeys.get(message);
    }

    const list = useVirtualList(messages, {
        ...options, keyOf,
        estimate: item => item.imageUrl || item.type === 'video' ? 180 : 64,
        // 时间分隔线可能随历史前插而消失，只锚定气泡正文。
        anchorBody: row => row.querySelector('[data-msg-id]'),
    });
    const rows = computed(() => list.rows.value.map(({item, index, key}) => ({message: item, index, key})));

    function centerMessage(messageId, isCurrent) {
        const index = list.indexOfKey(`id:${messageId}`)
            ?? toRaw(messages()).findIndex(message => message.messageId === messageId);
        return list.centerRow(index, isCurrent, target => target.dataset.msgId === messageId);
    }

    return {...list, rows, centerMessage};
}
