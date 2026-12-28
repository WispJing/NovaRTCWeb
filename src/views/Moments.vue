<script setup>
// 朋友圈独立根页面：通过主窗口读取已授权的内容和推送，不建立第二条 IM 连接。
import { computed, ref, onBeforeUnmount, onMounted, watch } from 'vue';
import { Notification } from 'animal-island-vue';
import { getPlatform } from '@/platform/index.js';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import AiBadge from '@/components/animal/AiBadge.vue';
import AppDialog from '@/components/common/AppDialog.vue';
import MomentsTitle from '@/components/moments/MomentsTitle.vue';
import MomentItem from '@/components/moments/MomentItem.vue';
import MomentEditor from '@/components/moments/MomentEditor.vue';
import ChatImageViewer from '@/components/chat/ChatImageViewer.vue';
import {request, showError} from '@/components/moments/social.js';
import MomentImage from '@/components/moments/MomentImage.vue';
import MomentActions from '@/components/moments/MomentActions.vue';
import { useTimeline } from '@/components/moments/useTimeline.js';
import landscape from '@/components/moments/hills.svg';
import { socialConfig } from '@/config/social.js';

const {
    view, titles, empty, noticeText, reportText, labels, confirmations, editorType, operation,
    status, audience, limits, protocol, bridge, event, toastPosition, api, media, syncEvent,
} = socialConfig();
const platform = getPlatform();
const user = ref(null);
const now = ref(Date.now());
const scroller = ref(null);
const sentinel = ref(null);
const editor = ref('');
const menu = ref(false);
const viewer = ref(null);
const action = ref(null);
const expired = ref(false);
const timeline = useTimeline(user, scroller, sentinel);
const { page, isFeed, unread, reading, updates, cover, open, back, load, readNotices, refreshPost } = timeline;
const {active: virtualFeed, listRef, rows, padding, vMeasure, onScroll} = timeline.virtual;
const owner = computed(() => page.value?.person || user.value);
const personal = computed(() => owner.value?.id === user.value?.id);
const title = computed(() => page.value?.kind === view.profile && !personal.value
    ? (page.value.verifyProfile ? labels.title : labels.profile(owner.value.name)) : titles[page.value?.kind]);
let clock;
let timeout;
let disconnect;
let flushTimer;
const touchedPosts = new Set();
let reloadNotices = false;
let refreshAll = false;

// 主窗负责独立预览；只有最新一次点击可以在不支持独立窗口时回退到本页。
let previewSequence = 0;

async function previewImage(post, index) {
  const selectedKey = post.media[index]?.id;
  if (!selectedKey || !viewer.value) return;
  const sequence = ++previewSequence;
  const timestamp = post.publishedAt || post.createdAt;
  const images = post.media.map(({id, width, height}, i) => ({
    key: id, width, height, imageDescription: labels.image(i + 1), timestamp,
  }));
  try {
    const handled = await request(bridge.preview, {ids: images.map(image => image.key), index, timestamp});
    if (handled || sequence !== previewSequence) return;
    if (viewer.value?.applySnapshot({images, selectedKey})) {
      viewer.value.loadImages(id => request(api.media, {id, variant: media.original}));
    }
  } catch (error) {
    if (sequence === previewSequence) showError(error);
  }
}

// 只订阅窗口附近的卡片。切页、重连和清空旧权限时替换整组，不逐帖创建连接。
const windowKeys = computed(() => rows.value.map(row => row.key).join(','));
watch([page, () => page.value?.listKey, () => page.value?.items.length, windowKeys], (_, __, cleanup) => {
    if (!user.value) return;
    if (!isFeed.value || !page.value.items.length) {
        platform.moments.watchPosts(page.value?.kind === view.likes ? [page.value.postId] : []);
        return;
    }
    const visible = new Set();
    let active = true;
    const observer = new IntersectionObserver(entries => {
        if (!active) return;
        for (const entry of entries) {
            const id = entry.target.dataset.postId;
            if (entry.isIntersecting) visible.add(id);
            else visible.delete(id);
        }
        platform.moments.watchPosts([...visible].slice(0, limits.subscriptions));
    }, { root: scroller.value, rootMargin: '120px' });
    scroller.value?.querySelectorAll('[data-post-id]').forEach(node => observer.observe(node));
    cleanup(() => {
        active = false;
        observer.disconnect();
    });
}, { flush: 'post' });

function clear() {
    window.removeEventListener(syncEvent, resume);
    clearInterval(clock);
    clearTimeout(timeout);
    clearTimeout(flushTimer);
    disconnect?.();
    timeline.clear();
    user.value = null;
    menu.value = false;
  previewSequence++;
  viewer.value?.close();
    editor.value = '';
    action.value = null;
    expired.value = true;
}

function close() {
    clear();
    if (platform.window) platform.window.close().catch(() => {});
    else window.close();
}

function refresh() {
    if (!user.value) return;
    now.value = Date.now();
    load(true);
    timeline.getCover();
    timeline.syncUnread();
}

function resume() {
    if (!user.value) return;
    // 主窗合并同步请求并按版本差异转发；子窗不维护另一份版本或未读增量。
    request(api.sync).catch(() => {});
}

function closePreview() {
  previewSequence++;
  viewer.value?.close();
  request(bridge.closePreview).catch(() => {
  });
}

function invalidate() {
    // 撤权优先于合并刷新；释放所有依赖旧权限的子视图及暂存数据。
    closePreview();
    action.value = null;
    touchedPosts.clear();
    reloadNotices = false;
    refreshAll = false;
    clearTimeout(flushTimer);
    flushTimer = null;
    timeline.invalidate();
}

function pushed({ kind, postId, updated = true }) {
    if (!user.value) return;
    if (kind === event.invalidate || kind === bridge.sync) return invalidate();
    if (kind === event.feed) return timeline.markUpdates(updated);
    if (postId) touchedPosts.add(postId);
    if (kind === event.refresh && !postId) refreshAll = true;
    if (kind === event.notice || kind === event.read) reloadNotices = true;
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
        flushTimer = null;
        timeline.reconcile(touchedPosts, refreshAll, reloadNotices);
        touchedPosts.clear();
        reloadNotices = false;
        refreshAll = false;
    }, 120);
}

function receive(data) {
    if (expired.value) return;
    if (data?.type === bridge.close) return close();
    if (data?.type === bridge.social) return pushed(data);
    if (data?.type !== bridge.profile || !data.user?.id) return;
    clearTimeout(timeout);
    if (user.value && user.value.id !== data.user.id) return close();
    user.value = data.user;
    if (!page.value) {
        open();
        timeline.syncUnread();
    }
}

function navigate(kind, args = {}) {
    menu.value = false;
    if (kind === view.profile && page.value.kind === view.profile && owner.value.id === args.person.id) return;
    open(kind, args);
}

function publish(result) {
    const changingCover = editor.value === editorType.cover;
    editor.value = '';
    if (changingCover) {
        timeline.getCover();
        scroller.value?.scrollTo(0, 0);
    } else if (result.visibility === audience.self || result.status === status.pending) {
        open(view.profile, { person: user.value });
    } else {
        open();
    }
}

function manage(value) {
    if (value.kind === operation.likes) navigate(view.likes, { postId: value.post.id });
    else action.value = value;
}

function changed(kind) {
    const postId = action.value.post?.id;
    action.value = null;
    if (kind === operation.deleteComment) refreshPost(postId);
    else if (kind === operation.appeal || [operation.reportPost, operation.reportComment].includes(kind)) {
        if (page.value.kind === view.reports) refresh();
    } else if (kind === operation.deletePost || kind === operation.block || kind === operation.mute) {
      closePreview();
        open();
        timeline.syncUnread();
    } else invalidate();
}

async function visitNotice(row) {
    if (reading.value) return;
    await readNotices([row]);
    if (!page.value?.items.includes(row)) return;
    if (row.postId && protocol.interactionNotices.includes(row.kind)) navigate(view.detail, { postId: row.postId });
}

onMounted(() => {
    disconnect = platform.moments.connect(receive);
    window.addEventListener(syncEvent, resume);
    timeout = setTimeout(() => {
        if (!user.value) {
            clear();
            Notification.warning({ message: labels.noHost, position: toastPosition });
        }
    }, bridge.connectTimeout);
    // 仅刷新相对时间，不轮询后端。
    clock = setInterval(() => { now.value = Date.now(); }, 60000);
});
onBeforeUnmount(clear);
</script>

<template>
    <div class="moments">
        <MomentsTitle :unread="unread" @refresh="refresh" @publish="user && (editor = editorType.post)" @menu="menu = !!user" />
        <template v-if="user && page">
            <div v-if="page.kind !== view.friends" class="subhead">
                <button @click="back">{{ labels.back }}</button>
                <strong>{{ title }}</strong>
                <button v-if="page.kind === view.notices && page.items.some(item => !item.read)" :disabled="reading" @click="readNotices(page.items)">{{ labels.markRead }}</button>
            </div>
            <button v-else-if="updates" class="updates" @click="refresh">{{ labels.updates }}</button>
          <main ref="scroller" :class="{ virtual: virtualFeed }" @scroll.passive="onScroll">
                <div class="column">
                    <div v-if="[view.friends, view.profile].includes(page.kind) && !page.verifyProfile" class="cover">
                        <button class="landscape" :disabled="!personal" :title="personal ? labels.setCover : labels.cover" @click="editor = editorType.cover">
                            <MomentImage v-if="cover" original :id="cover" :alt="labels.cover" />
                            <img v-else :src="landscape" :alt="labels.defaultCover" />
                        </button>
                        <button class="owner" @click="navigate(view.profile, { person: owner })"><strong>{{ owner.name }}</strong><AiAvatar :src="owner.avatar" :name="owner.name" :size="60" /></button>
                    </div>
                  <div v-if="virtualFeed" ref="listRef" :key="page.listKey" :style="padding">
                    <div v-for="{ item: post, key, index } in rows" :key="key" v-measure="index">
                      <MomentItem :post="post" :user="user" :now="now" :states="page.cardStates"
                                  :refresh-post="refreshPost"
                                  @profile="navigate(view.profile, { person: $event })"
                                  @detail="navigate(view.detail, { postId: post.id })"
                                  @action="manage" @preview="previewImage(post, $event)"/>
                    </div>
                  </div>
                  <template v-else-if="isFeed">
                    <MomentItem v-for="post in page.items" :key="post.id" :post="post" :user="user" :now="now" detail
                                :refresh-post="refreshPost"
                                @profile="navigate(view.profile, { person: $event })"
                                @detail="navigate(view.detail, { postId: post.id })"
                                @action="manage" @preview="previewImage(post, $event)"/>
                    </template>
                    <template v-else-if="page.kind === view.notices">
                        <button v-for="item in page.items" :key="item.id" class="row" :disabled="reading" @click="visitNotice(item)">
                            <AiAvatar v-if="item.actor" :name="item.actor.name" :src="item.actor.avatar" />
                            <span><strong>{{ item.actor?.name }} {{ noticeText[item.kind] || labels.system }}</strong>
                                <span v-if="item.reason"> · {{ item.reason }}</span><small>{{ new Date(item.createdAt).toLocaleString() }}</small>
                            </span>
                            <AiBadge v-if="!item.read" dot />
                        </button>
                    </template>
                    <template v-else-if="page.kind === view.privacy">
                        <div v-for="item in page.items" :key="item.user.id" class="row">
                            <AiAvatar :name="item.user.name" :src="item.user.avatar" />
                            <span>{{ item.user.name }}</span>
                            <button v-if="item.muted" @click="action = { kind: operation.unmute, target: item }">{{ labels.unmute }}</button>
                            <button v-if="item.blocked" @click="action = { kind: operation.unblock, target: item }">{{ labels.unblock }}</button>
                        </div>
                    </template>
                    <template v-else-if="page.kind === view.reports">
                        <div v-for="item in page.items" :key="item.reportId" class="row">
                            <span><strong>{{ reportText[item.kind] }} · {{ reportText[item.status] }}</strong>
                                <small>{{ item.reason }}</small><small v-if="item.decision">{{ labels.decision }}{{ item.decision }}</small>
                            </span>
                            <button v-if="item.canAppeal" @click="action = { kind: operation.appeal, target: item }">{{ confirmations[operation.appeal] }}</button>
                        </div>
                    </template>
                    <template v-else-if="page.kind === view.likes">
                        <button v-for="person in page.items" :key="person.id" class="row" @click="navigate(view.profile, { person })">
                            <AiAvatar :name="person.name" :src="person.avatar" />{{ person.name }}
                        </button>
                    </template>
                    <footer ref="sentinel" class="list-end" aria-live="polite">
                        <span v-if="page.loading">{{ labels.loading }}</span>
                        <button v-else-if="page.error" @click="load(page.retryReset)">{{ page.error }} · {{ labels.retry }}</button>
                        <button v-else-if="page.more" @click="load()">{{ labels.more }}</button>
                        <span v-else-if="page.items.length">{{ labels.end }}</span>
                        <template v-else>
                            <span>{{ empty[page.kind] }}</span>
                            <button v-if="page.kind === view.friends" @click="editor = editorType.post">{{ labels.first }}</button>
                        </template>
                    </footer>
                </div>
            </main>
        </template>
        <footer v-else>{{ expired ? labels.expired : labels.connecting }}</footer>
        <MomentEditor v-if="editor" :cover="editor === editorType.cover" @close="editor = ''" @publish="publish" />
      <ChatImageViewer ref="viewer"/>
        <MomentActions v-if="action" :user="user" :action="action" @close="action = null" @changed="changed" />
        <AppDialog v-model:open="menu" :title="labels.title" :show-footer="false">
            <div class="options">
                <button @click="navigate(view.friends)">{{ titles[view.friends] }}</button>
                <button @click="navigate(view.profile, { person: user })">{{ titles[view.profile] }}</button>
                <button @click="navigate(view.notices)">{{ titles[view.notices] }} <AiBadge :count="unread" /></button>
                <button @click="navigate(view.privacy)">{{ titles[view.privacy] }}</button>
                <button @click="navigate(view.reports)">{{ titles[view.reports] }}</button>
            </div>
        </AppDialog>
    </div>
</template>

<style scoped lang="less">
.moments { height: 100%; display: flex; flex-direction: column; background: var(--bg-social-surface); }
main { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }

// 让列表 offsetTop 相对滚动容器计算，封面高度计入坐标；只让虚拟列表补偿高度变化。
main.virtual {
  position: relative;
  overflow-anchor: none;
}
.column { max-width: 600px; margin: auto; }
.cover { position: relative; aspect-ratio: 8 / 3; margin-bottom: 24px; }
.cover button, footer button, button.row, .row button, .subhead button, .options button, .updates { cursor: pointer; background: none; border: none; color: var(--accent-ink); font: inherit; }
.landscape {
    position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; overflow: hidden;
    img { display: block; width: 100%; height: 100%; object-fit: cover; }
    &::after { content: ''; position: absolute; inset: 50% 0 0; background: linear-gradient(transparent, var(--viewer-header-fade)); }
    &:disabled { cursor: default; }
}
.cover .owner {
    position: absolute; right: 20px; bottom: -14px; display: flex; align-items: center; gap: 12px; max-width: 88%; padding: 0;
    strong { min-width: 0; margin-bottom: 24px; font-size: 16px; font-weight: 600; color: var(--chat-send-text); text-shadow: 0 1px 3px var(--social-cover-shadow); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    :deep(.ai-avatar) { flex: none; }
    :deep(.ai-avatar__img), :deep(.ai-avatar__fallback) { border-radius: 6px; }
    &:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
}
.subhead, .row, button.row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 4%; text-align: left; font-size: 14px; border-bottom: 1px solid var(--border); }
.subhead strong, .row > span:not(.ai-avatar, .ai-badge) { flex: 1; overflow-wrap: anywhere; }
.subhead strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row small { display: block; color: var(--text-secondary); margin-top: 6px; }
button.row:hover, .options button:hover { background: var(--bg-hover); }
.options { display: grid; gap: 4px; button { padding: 10px; border-radius: var(--r-sm); } }
.updates { position: absolute; z-index: 2; top: 52px; align-self: center; border-radius: var(--r-base); background: var(--primary-bg); box-shadow: var(--shadow-surface); padding: 8px 16px; font-size: 13px; }
footer { text-align: center; padding: 25px; font-size: 12px; color: var(--text-secondary); }
.list-end {
    display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px; min-height: 56px; padding: 18px 4% 24px; font-size: 11px;
    button { padding: 5px 10px; border-radius: var(--r-pill); background: var(--primary-bg); }
    button:hover { background: var(--bg-hover); }
    button:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
}
</style>
