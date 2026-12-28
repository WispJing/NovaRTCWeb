// 窗口内导航与游标分页。每一页保存独立滚动位置；权限失效时连同返回栈一起丢弃。
import {computed, markRaw, nextTick, onBeforeUnmount, ref} from 'vue';
import { mergeItems, request, showError } from './social.js';
import { socialConfig } from '@/config/social.js';
import {useVirtualMoments} from './useVirtualMoments.js';

export function useTimeline(user, scroller, sentinel) {
    const { api, view, scene, labels, limits, audience } = socialConfig();
    const page = ref(null);
    const virtual = useVirtualMoments(page, scroller);
    const stack = [];
    const unread = ref(0);
    const updates = ref(false);
    const cover = ref(null);
    const reading = ref(false);
    const feeds = [view.friends, view.profile, view.detail];
    const isFeed = computed(() => feeds.includes(page.value?.kind));
    let countRequest = 0;
    let coverRequest = 0;
    let version = 0;
    let feedRevision = 0;
    let observer;

    function dropStack() {
        for (const cached of stack) cached.cardStates.clear();
        stack.length = 0;
    }

    function clear() {
        version++;
        countRequest++;
        coverRequest++;
        observer?.disconnect();
        dropStack();
        page.value?.cardStates.clear();
        page.value = null;
        cover.value = null;
        unread.value = 0;
        reading.value = false;
        updates.value = false;
    }
    onBeforeUnmount(clear);

    async function getCover() {
        const current = ++coverRequest;
        const owner = page.value?.person;
        cover.value = null;
        if (![view.profile, view.friends].includes(page.value?.kind)) return;
        try {
            const result = await request(api.cover, owner ? { userId: owner.id } : {});
            if (current === coverRequest) cover.value = result.mediaId;
        } catch {
            // 封面未设置或不可访问时统一使用默认风景图。
        }
    }

    async function syncUnread() {
        const current = ++countRequest;
        try {
            const result = await request(api.unread);
            if (current === countRequest) unread.value = result.count;
        } catch {
            // 暂时保留角标，下一次推送或主动刷新时恢复。
        }
    }

    async function readNotices(rows) {
        const noticeIds = rows.filter(row => !row.read).map(row => row.id);
        if (!noticeIds.length || reading.value) return;
        const currentVersion = version;
        reading.value = true;
        try {
            for (let i = 0; i < noticeIds.length; i += limits.page) {
                const ids = noticeIds.slice(i, i + limits.page);
                await request(api.read, { noticeIds: ids });
                if (version !== currentVersion || !user.value) return;
                for (const row of page.value.items) if (page.value.kind === view.notices && ids.includes(row.id)) row.read = true;
            }
            syncUnread();
        } catch (error) {
            if (version === currentVersion && user.value) showError(error);
        } finally {
            if (version === currentVersion) reading.value = false;
        }
    }

    async function fetchPage(current, cursor, background) {
        const args = { cursor, limit: limits.page };
        if (background && [view.notices, view.friends, view.profile].includes(current.kind)) args.background = true;
        switch (current.kind) {
            case view.notices: return request(api.notices, args);
            case view.privacy: return request(api.preferences, args);
            case view.reports: return request(api.reports, { cursor });
            case view.likes: return request(api.likes, { ...args, postId: current.postId });
            case view.detail: {
                const post = await request(api.detail, { postId: current.postId });
                return { items: [post], hasMore: false };
            }
            case view.profile: return request(api.feed, { ...args, scene: scene.profile, profileUserId: current.person.id });
            default: return request(api.feed, { ...args, scene: scene.friends });
        }
    }

    async function observe() {
        await nextTick();
        if (!page.value || !sentinel.value) return;
        observer?.disconnect();
        if (!page.value.more || page.value.error) return;
        observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) load();
        }, { root: scroller.value, rootMargin: '100px' });
        observer.observe(sentinel.value);
    }

    async function load(reset = false, background = false) {
        const current = page.value;
        if (!current || (!reset && (current.loading || !current.more))) return;
        const requestNo = ++current.request;
        const revision = feedRevision;
        const cursor = reset ? null : current.cursor;
        if (reset) current.postRequests.clear();
        current.loading = true;
        current.stale = background;
        current.error = '';
        try {
            const data = await fetchPage(current, cursor, background);
            if (current.request !== requestNo || current !== page.value) return;
            current.stale = false;
            current.verifyProfile = false;
            current.items = mergeItems(reset ? [] : current.items, data.items,
                item => item.id ?? item.reportId ?? item.user.id);
            current.cursor = data.nextCursor;
            current.more = !!data.hasMore && !!data.nextCursor && cursor !== data.nextCursor;
            if (reset && !background && revision === feedRevision && current.kind === view.friends) updates.value = false;
            if (reset) {
                const retained = new Set(current.items.map(item => item.id));
                for (const id of current.cardStates.keys()) if (!retained.has(id)) current.cardStates.delete(id);
            }
            if (reset && !background) {
                current.anchor = null;
                current.listKey = Symbol();
                scroller.value?.scrollTo(0, 0);
            }
        } catch (error) {
            if (current.request !== requestNo || current !== page.value) return;
            current.retryReset = reset;
            current.error = error?.message || labels.loadFailed;
            if (reset && current.items.length) showError(error);
        } finally {
            if (current.request === requestNo && current === page.value) {
                current.loading = false;
                observe();
            }
        }
    }

    function open(kind = view.friends, args = {}, replace = false) {
        if (!user.value) return;
        observer?.disconnect();
        const old = page.value;
        if (old) {
            old.request++;
            old.loading = false;
            old.scrollTop = scroller.value?.scrollTop || 0;
            old.anchor = virtual.captureAnchor();
            old.focus = document.activeElement?.closest('[data-post-id]')?.dataset.postId;
            if (!replace && kind !== view.friends) stack.push(old);
            else old.cardStates.clear();
        }
        if (kind === view.friends) dropStack();
        if (stack.length > 8) stack.shift().cardStates.clear();
        page.value = {
            kind, ...args, request: 0, items: [], more: false, loading: false, error: '',
            listKey: Symbol(), cardStates: markRaw(new Map()), postRequests: markRaw(new Map()),
        };
        scroller.value?.scrollTo(0, 0);
        getCover();
        load(true, replace);
    }

    async function back() {
        if (!stack.length) return open();
        observer?.disconnect();
        const previous = stack.pop();
        page.value.cardStates.clear();
        page.value = previous;
        getCover();
        if (previous.stale || !previous.items.length) load(true, previous.stale);
        await nextTick();
        if (page.value !== previous) return;
        if (previous.focus) {
            scroller.value?.querySelector(`[data-post-id="${CSS.escape(previous.focus)}"] .name`)?.focus({ preventScroll: true });
        }
        if (!virtual.active.value) scroller.value?.scrollTo(0, previous.scrollTop);
        observe();
    }

    function invalidate() {
        version++;
        dropStack();
        markUpdates(false);
        unread.value = 0;
        reading.value = false;
        if (!page.value) return;
        const { kind, person, postId } = page.value;
        // 好友资料和封面须等主页重新鉴权成功后再显示。
        const verifyProfile = kind === view.profile && person.id !== user.value.id;
        open(kind, { person, postId, verifyProfile }, true);
        syncUnread();
    }

    function markUpdates(updated) {
        feedRevision++;
        updates.value = updated;
    }

    // 版本缺口只补拉受影响的栏目。历史页返回时再取，避免逐帖请求或误清未查看游标。
    function reconcile(posts, refreshAll, notices) {
        const current = page.value;
        if (!current) return;
        if (notices) syncUnread();
        const affected = p => (notices && [view.notices, view.reports].includes(p.kind))
            || (refreshAll && feeds.includes(p.kind))
            || (p.kind === view.likes && (refreshAll || posts.has(p.postId)));
        for (const cached of stack) if (affected(cached)) cached.stale = true;
        if (affected(current)) {
            load(true, true);
            if (refreshAll && virtual.active.value) getCover();
        }
        if (!refreshAll) posts.forEach(id => refreshPost(id));
    }

    async function refreshPost(id, done) {
        const currentVersion = version;
        const pages = [...stack, page.value].filter(p => p && feeds.includes(p.kind)
            && p.items.some(item => item.id === id));
        if (!pages.length) return done?.();
        const token = Symbol();
        for (const p of pages) p.postRequests.set(id, token);
        try {
            const post = await request(api.detail, { postId: id });
            if (version !== currentVersion) return;
            for (const p of pages) {
                if (p.postRequests.get(id) !== token) continue;
                const index = p.items.findIndex(item => item.id === id);
                if (index === -1) continue;
                if (p.kind === view.friends && post.visibility === audience.self) {
                    p.cardStates.delete(id);
                    p.items.splice(index, 1);
                } else p.items[index] = post;
            }
        } catch (error) {
            if (version !== currentVersion || !pages.some(p => p.postRequests.get(id) === token)) return;
            for (const p of pages) {
                if (p.postRequests.get(id) !== token) continue;
                p.cardStates.delete(id);
                p.items = p.items.filter(item => item.id !== id);
            }
            showError(error);
        } finally {
            for (const p of pages) if (p.postRequests.get(id) === token) p.postRequests.delete(id);
            done?.();
        }
    }

    return {
        page,
        virtual,
        isFeed,
        unread,
        reading,
        updates,
        cover,
        open,
        back,
        clear,
        load,
        invalidate,
        markUpdates,
        reconcile,
        getCover,
        readNotices,
        syncUnread,
        refreshPost
    };
}
