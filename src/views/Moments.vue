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
import MomentLightbox from '@/components/moments/MomentLightbox.vue';
import MomentImage from '@/components/moments/MomentImage.vue';
import MomentActions from '@/components/moments/MomentActions.vue';
import { useTimeline } from '@/components/moments/useTimeline.js';
import landscape from '@/components/moments/hills.svg';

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
const owner = computed(() => page.value?.person || user.value);
const personal = computed(() => owner.value?.id === user.value?.id);
const titles = { notices: '互动通知', privacy: '隐私设置', reports: '举报与申诉', likes: '点赞名单', detail: '动态详情' };
const title = computed(() => page.value?.kind === 'profile' ? (personal.value ? '我的动态' : `${owner.value.name} 的动态`) : titles[page.value?.kind]);
const empty = { friends: '暂时没有好友动态', profile: '暂无可见动态', detail: '内容不可用', notices: '暂无互动通知', privacy: '暂无屏蔽或拉黑的用户', reports: '暂无举报或申诉记录', likes: '暂无可见点赞' };
const noticeText = { LIKE: '赞了你的动态', COMMENT: '评论了你的动态', REPLY: '回复了你的评论', REPORT: '举报结果', MODERATION: '审核结果', APPEAL: '复核结果' };
const reportText = { REPORT: '举报', REVIEW: '审核', APPEAL: '申诉', OPEN: '待处理', PROCESSING: '处理中', RESOLVED: '已处理', REJECTED: '已驳回' };
let clock;
let timeout;
let disconnect;
let flushTimer;
const touchedPosts = new Set();
let reloadNotices = false;

// 只订阅窗口附近的卡片。切页、重连和清空旧权限时替换整组，不逐帖创建连接。
watch(() => [page.value, page.value?.items.length], (_, __, cleanup) => {
    if (!user.value) return;
    if (!isFeed.value || !page.value.items.length) {
        platform.moments.watchPosts(page.value?.kind === 'likes' ? [page.value.postId] : []);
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
        platform.moments.watchPosts([...visible].slice(0, 64));
    }, { root: scroller.value, rootMargin: '120px' });
    scroller.value?.querySelectorAll('[data-post-id]').forEach(node => observer.observe(node));
    cleanup(() => {
        active = false;
        observer.disconnect();
    });
}, { flush: 'post' });

function clear() {
    clearInterval(clock);
    clearTimeout(timeout);
    clearTimeout(flushTimer);
    disconnect?.();
    timeline.clear();
    user.value = null;
    menu.value = false;
    viewer.value = null;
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

function invalidate() {
    // 撤权优先于合并刷新；释放所有依赖旧权限的子视图及暂存数据。
    viewer.value = null;
    action.value = null;
    touchedPosts.clear();
    reloadNotices = false;
    clearTimeout(flushTimer);
    flushTimer = null;
    timeline.invalidate();
}

function pushed({ kind, postId }) {
    if (!user.value) return;
    if (kind === 'INVALIDATE' || kind === 'SYNC') return invalidate();
    if (kind === 'FEED') {
        updates.value = true;
        return;
    }
    if (postId) touchedPosts.add(postId);
    if (kind === 'NOTICE' || kind === 'READ') reloadNotices = true;
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
        flushTimer = null;
        if (reloadNotices) timeline.syncUnread();
        if ((reloadNotices && page.value.kind === 'notices') || ['likes', 'reports'].includes(page.value.kind)) load(true, true);
        if (touchedPosts.size) touchedPosts.forEach(id => refreshPost(id));
        else if (!reloadNotices) invalidate();
        touchedPosts.clear();
        reloadNotices = false;
    }, 120);
}

function receive(data) {
    if (expired.value) return;
    if (data?.type === 'close') return close();
    if (data?.type === 'social') return pushed(data);
    if (data?.type !== 'profile' || !data.user?.id) return;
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
    if (kind === 'profile' && page.value.kind === 'profile' && owner.value.id === args.person.id) return;
    open(kind, args);
}

function publish(result) {
    const changingCover = editor.value === 'cover';
    editor.value = '';
    if (changingCover) {
        timeline.getCover();
        scroller.value?.scrollTo(0, 0);
    } else if (result.visibility === 'SELF' || result.status === 'PENDING') {
        open('profile', { person: user.value });
    } else {
        open();
    }
}

function manage(value) {
    if (value.kind === 'likes') navigate('likes', { postId: value.post.id });
    else action.value = value;
}

function changed(kind) {
    const postId = action.value.post?.id;
    action.value = null;
    if (kind === 'deleteComment') refreshPost(postId);
    else if (kind === 'appeal' || kind.startsWith('report')) {
        if (page.value.kind === 'reports') refresh();
    } else if (kind === 'deletePost' || kind === 'block' || kind === 'mute') {
        open();
        timeline.syncUnread();
    } else invalidate();
}

async function visitNotice(row) {
    if (reading.value) return;
    await readNotices([row]);
    if (!page.value?.items.includes(row)) return;
    if (row.postId && ['COMMENT', 'LIKE', 'REPLY'].includes(row.kind)) navigate('detail', { postId: row.postId });
}

onMounted(() => {
    disconnect = platform.moments.connect(receive);
    timeout = setTimeout(() => {
        if (!user.value) {
            clear();
            Notification.warning({ message: '未连接到主窗口', position: 'topRight' });
        }
    }, 8000);
    // 仅刷新相对时间，不轮询后端。
    clock = setInterval(() => { now.value = Date.now(); }, 60000);
});
onBeforeUnmount(clear);
</script>

<template>
    <div class="moments">
        <MomentsTitle :unread="unread" @refresh="refresh" @publish="user && (editor = 'post')" @menu="menu = !!user" />
        <template v-if="user && page">
            <div v-if="page.kind !== 'friends'" class="subhead">
                <button @click="back">‹ 返回</button>
                <strong>{{ title }}</strong>
                <button v-if="page.kind === 'notices' && page.items.some(item => !item.read)" :disabled="reading" @click="readNotices(page.items)">已读本页</button>
            </div>
            <button v-else-if="updates" class="updates" @click="refresh">↑ 有新动态，点击查看</button>
            <main ref="scroller">
                <div class="column">
                    <div v-if="['friends', 'profile'].includes(page.kind)" class="cover">
                        <button class="landscape" :disabled="!personal" :title="personal ? '更换封面' : '个人封面'" @click="editor = 'cover'">
                            <MomentImage v-if="cover" original :id="cover" alt="个人封面" />
                            <img v-else :src="landscape" alt="默认封面" />
                        </button>
                        <button class="owner" @click="navigate('profile', { person: owner })"><strong>{{ owner.name }}</strong><AiAvatar :src="owner.avatar" :name="owner.name" :size="60" /></button>
                    </div>
                    <template v-if="isFeed">
                        <MomentItem v-for="post in page.items" :key="`${page.kind}:${post.id}`" :post="post" :user="user" :now="now" :detail="page.kind === 'detail'"
                            @profile="navigate('profile', { person: $event })" @detail="navigate('detail', { postId: post.id })"
                            @action="manage" @refresh="refreshPost(post.id, $event)" @preview="viewer = { images: post.media, index: $event }" />
                    </template>
                    <template v-else-if="page.kind === 'notices'">
                        <button v-for="item in page.items" :key="item.id" class="row" :disabled="reading" @click="visitNotice(item)">
                            <AiAvatar v-if="item.actor" :name="item.actor.name" :src="item.actor.avatar" />
                            <span><strong>{{ item.actor?.name }} {{ noticeText[item.kind] || '系统通知' }}</strong>
                                <span v-if="item.reason"> · {{ item.reason }}</span><small>{{ new Date(item.createdAt).toLocaleString() }}</small>
                            </span>
                            <AiBadge v-if="!item.read" dot />
                        </button>
                    </template>
                    <template v-else-if="page.kind === 'privacy'">
                        <div v-for="item in page.items" :key="item.user.id" class="row">
                            <AiAvatar :name="item.user.name" :src="item.user.avatar" />
                            <span>{{ item.user.name }}</span>
                            <button v-if="item.muted" @click="action = { kind: 'unmute', target: item }">取消不看</button>
                            <button v-if="item.blocked" @click="action = { kind: 'unblock', target: item }">解除拉黑</button>
                        </div>
                    </template>
                    <template v-else-if="page.kind === 'reports'">
                        <div v-for="item in page.items" :key="item.reportId" class="row">
                            <span><strong>{{ reportText[item.kind] }} · {{ reportText[item.status] }}</strong>
                                <small>{{ item.reason }}</small><small v-if="item.decision">处理结果：{{ item.decision }}</small>
                            </span>
                            <button v-if="item.canAppeal" @click="action = { kind: 'appeal', target: item }">申请复核</button>
                        </div>
                    </template>
                    <template v-else-if="page.kind === 'likes'">
                        <button v-for="person in page.items" :key="person.id" class="row" @click="navigate('profile', { person })">
                            <AiAvatar :name="person.name" :src="person.avatar" />{{ person.name }}
                        </button>
                    </template>
                    <footer ref="sentinel" aria-live="polite">
                        <span v-if="page.loading">加载中…</span>
                        <button v-else-if="page.error" @click="load(page.retryReset)">{{ page.error }} · 重试</button>
                        <button v-else-if="page.more" @click="load()">加载更多</button>
                        <span v-else-if="page.items.length">已经到底了</span>
                        <template v-else>
                            {{ empty[page.kind] }}
                            <button v-if="page.kind === 'friends'" @click="editor = 'post'">发布第一条动态</button>
                        </template>
                    </footer>
                </div>
            </main>
        </template>
        <footer v-else>{{ expired ? '会话已结束，请从聊天主窗口重新打开' : '正在连接主窗口…' }}</footer>
        <MomentEditor v-if="editor" :cover="editor === 'cover'" @close="editor = ''" @publish="publish" />
        <MomentLightbox v-if="viewer" v-bind="viewer" @close="viewer = null" />
        <MomentActions v-if="action" :user="user" :action="action" @close="action = null" @changed="changed" />
        <AppDialog v-model:open="menu" title="朋友圈" :show-footer="false">
            <div class="options">
                <button @click="navigate('friends')">好友动态</button>
                <button @click="navigate('profile', { person: user })">我的动态</button>
                <button @click="navigate('notices')">互动通知 <AiBadge :count="unread" /></button>
                <button @click="navigate('privacy')">隐私设置</button>
                <button @click="navigate('reports')">举报与申诉</button>
            </div>
        </AppDialog>
    </div>
</template>

<style scoped lang="less">
.moments { height: 100%; display: flex; flex-direction: column; background: var(--bg-content); }
main { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.column { max-width: 600px; margin: auto; }
.cover { position: relative; aspect-ratio: 8 / 3; margin-bottom: 26px; }
.cover button, footer button, button.row, .row button, .subhead button, .options button, .updates { cursor: pointer; background: none; border: none; color: var(--accent-ink); font: inherit; }
.landscape {
    position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden;
    img { display: block; width: 100%; height: 100%; object-fit: cover; }
    &::after { content: ''; position: absolute; inset: 50% 0 0; background: linear-gradient(transparent, var(--viewer-header-fade)); }
    &:disabled { cursor: default; }
}
.owner {
    position: absolute; right: 5%; bottom: -20px; display: flex; align-items: center; gap: 12px; max-width: 90%;
    strong { margin-bottom: 20px; font-size: 17px; color: var(--chat-send-text); text-shadow: 0 1px 4px var(--viewer-glass); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    :deep(.ai-avatar) { border-radius: var(--r-sm); overflow: hidden; box-shadow: var(--shadow-surface); }
}
.subhead, .row, button.row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 4%; text-align: left; font-size: 14px; border-bottom: 1px solid var(--border); }
.subhead strong, .row > span:not(.ai-avatar, .ai-badge) { flex: 1; overflow-wrap: anywhere; }
.subhead strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row small { display: block; color: var(--text-secondary); margin-top: 6px; }
button.row:hover, .options button:hover { background: var(--bg-hover); }
.options { display: grid; gap: 4px; button { padding: 10px; border-radius: var(--r-sm); } }
.updates { position: absolute; z-index: 2; top: 52px; align-self: center; border-radius: var(--r-base); background: var(--primary-bg); box-shadow: var(--shadow-surface); padding: 8px 16px; font-size: 13px; }
footer { text-align: center; padding: 25px; font-size: 12px; color: var(--text-secondary); }
</style>
