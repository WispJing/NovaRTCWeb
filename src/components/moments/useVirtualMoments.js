// 只虚拟化好友和个人时间线；详情、通知等页面沿用原生滚动。
import {computed} from 'vue';
import {useVirtualList} from '@/composables/useVirtualList.js';
import {socialConfig} from '@/config/social.js';

export function useVirtualMoments(page, scrollRef) {
    const {view} = socialConfig();
    const active = computed(() => [view.friends, view.profile].includes(page.value?.kind));
    const empty = [];
    const list = useVirtualList(() => active.value ? page.value.items : empty, {
        scrollRef,
        keyOf: post => post.id,
        estimate: post => post.media?.length ? 380 : 160,
        resetKey: () => page.value?.listKey,
        initialAnchor: () => page.value?.anchor,
    });
    return {...list, active};
}
