<script setup>
// 动态行：展示已授权的互动，浮层仅在当前行激活时注册外部事件。
import {computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive, toRefs, watch} from 'vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import { Notification } from 'animal-island-vue';
import { uuid } from '@/utils/id.js';
import { request, mergeItems, showError } from './social.js';
import MomentImage from './MomentImage.vue';
import { socialConfig } from '@/config/social.js';

const { api, labels, limits, status, audience, operation, confirmations, toastPosition } = socialConfig();
const props = defineProps({
  post: Object,
  user: Object,
  now: Number,
  detail: Boolean,
  states: Map,
  refreshPost: Function
});
const emit = defineEmits(['profile', 'preview', 'action', 'detail']);
// 虚拟行卸载时只保留交互状态，不保留 DOM、图片或观察器。发送中的请求也沿用同一份状态。
const postId = props.post.id;
const state = props.states?.get(postId) ?? shallowReactive({
  optimistic: null,
  expanded: props.detail,
  overflow: false,
  reply: null,
  draft: '',
  sending: false,
  previousComment: null,
});
props.states?.set(postId, state);
const {optimistic, expanded, overflow, reply, draft, sending} = toRefs(state);
const mine = computed(() => props.post.author.id === props.user.id);
const published = computed(() => props.post.status === status.published);
const interactive = computed(() => published.value && props.post.visibility === audience.friends);
const liked = computed(() => optimistic.value ?? props.post.likedByMe);
const likeCount = computed(() => props.post.visibleLikeCount + Number(liked.value) - Number(props.post.likedByMe));
const names = computed(() => {
    const people = (props.post.likes || []).filter(person => person.id !== props.user.id);
    if (liked.value) people.unshift(props.user);
    return people.map(person => person.name).join('，');
});
const time = computed(() => {
    const minutes = Math.floor((props.now - (props.post.publishedAt || props.post.createdAt)) / 60000);
    if (minutes < 1) return labels.now;
    if (minutes < 60) return labels.minutes(minutes);
    if (minutes < 1440) return labels.hours(Math.floor(minutes / 60));
    return labels.days(Math.floor(minutes / 1440));
});
const parts = computed(() => (props.post.body || '').split(/(https?:\/\/[^\s<>，。！？]+|#[\p{L}\p{N}_]+#?)/gu));
const body = ref(null);
const trigger = ref(null);
const actions = ref(null);
const menu = ref(false);
const input = ref(null);
const rows = ref([]);
const cursor = ref(null);
const more = ref(false);
const loading = ref(false);
const failed = ref(false);
const comments = computed(() => props.detail ? rows.value : props.post.commentPreview || []);
let generation = 0;
let disposed = false;
let observer;

async function loadComments(reset = false) {
    if (!reset && (loading.value || !more.value)) return;
    const current = ++generation;
    if (reset) {
        rows.value = [];
        cursor.value = null;
    }
    loading.value = true;
    failed.value = false;
    try {
        const data = await request(api.comments, { postId: props.post.id, cursor: cursor.value, limit: limits.page });
        if (current !== generation) return;
        rows.value = mergeItems(rows.value, data.items);
        cursor.value = data.nextCursor;
        more.value = data.hasMore;
    } catch {
        if (current === generation) failed.value = true;
    } finally {
        if (current === generation) loading.value = false;
    }
}

watch(() => props.post, () => {
    generation++;
  if (props.detail && published.value) loadComments(true);
  if (!published.value) rows.value = [];
    if (!interactive.value) {
        reply.value = null;
        draft.value = '';
    }
}, { immediate: true });

function dismiss(event) {
    if (event.type === 'pointerdown' && actions.value?.contains(event.target)) return;
    if (event.type === 'keydown' && event.key !== 'Escape') return;
    menu.value = false;
    if (event.type === 'keydown') trigger.value?.focus();
}
watch(menu, (open, _, cleanup) => {
    if (!open) return;
    for (const type of ['pointerdown', 'keydown', 'scroll']) {
        document.addEventListener(type, dismiss, true);
        cleanup(() => document.removeEventListener(type, dismiss, true));
    }
});

function action(kind, target) {
    menu.value = false;
    emit('action', { kind, target, post: props.post });
}

async function toggleLike() {
    if (optimistic.value !== null) return;
    menu.value = false;
    trigger.value?.focus();
    optimistic.value = !liked.value;
    try {
        await request(api.like, { postId: props.post.id, liked: optimistic.value });
    } catch (error) {
        if (!disposed) showError(error);
        optimistic.value = null;
    } finally {
      if (!disposed || props.states?.get(postId) === state) props.refreshPost(postId, () => {
        optimistic.value = null;
      });
    }
}

async function comment(entry = false) {
    if (sending.value) return;
    menu.value = false;
    reply.value = entry;
    await nextTick();
    input.value?.focus();
}
async function send() {
    const text = draft.value.trim();
    if (!text || sending.value || Array.from(text).length > limits.comment) return;
    const rootId = reply.value?.id || null;
  if (state.previousComment?.body !== text || state.previousComment?.rootId !== rootId) {
    state.previousComment = {postId, body: text, rootId, clientRequestId: uuid()};
    }
    sending.value = true;
    try {
      const result = await request(api.comment, state.previousComment);
      if (disposed && props.states?.get(postId) !== state) return;
        if (result.status === status.pending) Notification.info({ message: labels.commentPending, position: toastPosition });
      state.previousComment = null;
        draft.value = '';
        reply.value = null;
      props.refreshPost(postId);
    } catch (error) {
        if (!disposed) showError(error);
    } finally {
        sending.value = false;
    }
}
onMounted(() => {
    if (!body.value) return;
    observer = new ResizeObserver(() => {
        if (!expanded.value && body.value) overflow.value = body.value.scrollHeight > body.value.clientHeight + 1;
    });
    observer.observe(body.value);
});
onBeforeUnmount(() => {
    disposed = true;
    generation++;
    observer?.disconnect();
  if (!expanded.value && !draft.value && reply.value === null && !sending.value && optimistic.value === null && !state.previousComment) {
    props.states?.delete(postId);
  }
});
</script>

<template>
    <article class="moment" :data-post-id="post.id">
        <button class="avatar" :title="post.author.name" @click="emit('profile', post.author)">
            <AiAvatar :src="post.author.avatar" :name="post.author.name" :size="38" />
        </button>
        <section>
            <button class="name" @click="emit('profile', post.author)">{{ post.author.name }}</button>
            <p v-if="!published">{{ post.status === status.pending ? labels.pending : labels.hidden }}</p>
            <p v-if="post.body" ref="body" class="body" :class="{ collapsed: !expanded }"><template v-for="(part, i) in parts" :key="i"><a v-if="i % 2 && !part.startsWith('#')" :href="part" target="_blank" rel="noopener noreferrer">{{ part }}</a><span v-else :class="{ topic: i % 2 }">{{ part }}</span></template></p>
            <button v-if="overflow" @click="expanded = !expanded">{{ expanded ? labels.collapse : labels.expand }}</button>
            <div v-if="published && post.media?.length" class="media" :class="{ single: post.media.length === 1, pair: [2, 4].includes(post.media.length) }">
                <button v-for="(image, i) in post.media" :key="image.id" @click="emit('preview', i)">
                    <MomentImage :id="image.id" :alt="labels.viewImage(i + 1)" />
                </button>
            </div>
            <a v-if="post.card" class="card" :href="/^https?:\/\//.test(post.card.url) ? post.card.url : undefined" target="_blank" rel="noopener noreferrer">
                <img v-if="post.card.image" :src="post.card.image" alt="" />
                <span><strong>{{ post.card.title }}</strong><br />{{ post.card.description }}</span>
            </a>
            <div class="meta">
                <button v-if="published && !detail" :title="labels.openDetail" @click="emit('detail')">{{ time }}</button>
                <span v-else>{{ time }}</span>
              <span v-if="mine && post.visibility === audience.self">{{ labels.self }}</span>
                <div ref="actions" class="actions">
                    <button ref="trigger" class="more" :aria-label="confirmations[operation.manage]" :aria-expanded="menu" @click="menu = !menu"><svg viewBox="0 0 20 12" aria-hidden="true"><circle cx="6" cy="6" r="1.8" /><circle cx="14" cy="6" r="1.8" /></svg></button>
                    <div v-if="menu" class="popover">
                        <button v-if="interactive" :disabled="optimistic !== null" @click="toggleLike">{{ liked ? labels.unlike : labels.like }}</button>
                        <button v-if="interactive" @click="comment()">{{ labels.comment }}</button>
                        <button @click="action(operation.manage)">{{ labels.actions }}</button>
                    </div>
                </div>
            </div>
          <div v-if="published && (likeCount || post.visibleCommentCount || comments.length)" class="social">
                <button v-if="likeCount" class="likes" @click="action(operation.likes)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.9a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.3 1-1a5.5 5.5 0 0 0 0-7.8Z" /></svg><span>{{ names }}{{ likeCount > (post.likes?.length || 0) || !names ? labels.count(likeCount) : '' }}</span></button>
                <div v-if="post.visibleCommentCount || comments.length" class="comments">
                    <button v-if="!detail && post.visibleCommentCount > comments.length" @click="emit('detail')">{{ labels.allComments(post.visibleCommentCount) }}</button>
                    <p v-for="entry in comments" :key="entry.id">
                        <span class="topic">{{ entry.author.name }}</span><template v-if="entry.replyTo"> {{ labels.reply }} <span class="topic">{{ entry.replyTo }}</span></template>：{{ entry.text }}
                      <button v-if="interactive && !entry.rootId" class="comment-action" @click="comment(entry)">
                        {{ labels.reply }}
                      </button>
                        <button v-if="mine || entry.author.id === user.id" class="comment-action" @click="action(operation.deleteComment, entry)">{{ labels.delete }}</button>
                        <button v-if="entry.author.id !== user.id" class="comment-action" @click="action(operation.reportComment, entry)">{{ labels.report }}</button>
                    </p>
                    <span v-if="loading">{{ labels.loading }}</span>
                    <button v-else-if="failed || more" @click="loadComments(!cursor)">{{ failed ? labels.retryComments : labels.moreComments }}</button>
                </div>
            </div>
            <form v-if="interactive && reply !== null" @submit.prevent="send" @keydown.esc="!sending && (reply = null)">
                <input ref="input" v-model="draft" :disabled="sending" :placeholder="reply ? labels.replyTo(reply.author.name) : labels.writeComment" :aria-label="labels.commentBody" />
                <button :disabled="sending || !draft.trim() || Array.from(draft).length > limits.comment">{{ labels.send }}</button><button type="button" :disabled="sending" @click="reply = null">{{ labels.cancel }}</button>
            </form>
            <small v-if="reply !== null && Array.from(draft).length > limits.comment">{{ labels.commentLimit }}</small>
        </section>
    </article>
</template>

<style scoped lang="less">
.moment {
    margin: 0 22px; padding: 17px 0; border-bottom: 1px solid var(--social-divider);
    display: grid; grid-template-columns: 38px minmax(0, 1fr); gap: 12px; align-items: start;
    font-size: 14px; line-height: 1.65; overflow-wrap: anywhere;
    button { cursor: pointer; border: 0; color: var(--accent-ink); background: none; font: inherit; }
    button:disabled { color: var(--text-disabled); cursor: default; }
    section { min-width: 0; }
    .avatar { padding: 0; }
    .avatar :deep(.ai-avatar__img), .avatar :deep(.ai-avatar__fallback) { border-radius: 6px; }
    .name { padding: 0; font-size: 15px; font-weight: 700; }
    .body { margin: 6px 0 0; white-space: pre-wrap; font-size: 14px; line-height: 1.55; }
    .collapsed { display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
    .topic, .likes { color: var(--accent-ink); }
    a:hover, .name:hover { text-decoration: underline; }
}
.media {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; max-width: 316px; margin: 8px 0 0;
    button { padding: 0; aspect-ratio: 1; overflow: hidden; border-radius: var(--viewer-radius-sm); cursor: zoom-in; }
    &.pair { grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 210px; }
    &.single {
        display: block; max-width: min(360px, 75%);
        button { display: block; max-width: 100%; aspect-ratio: auto; border-radius: 6px; }
        :deep(.image) { display: block; width: fit-content; max-width: 100%; height: auto; }
        :deep(img) { display: block; width: auto; height: auto; max-width: 100%; max-height: 240px; object-fit: contain; }
    }
}
.meta, form, .card { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
.card, .social { padding: 6px 10px; font-size: 13px; }
.card { background: var(--bg-composer); border-radius: var(--viewer-radius-sm); }
.card img { width: 48px; height: 54px; object-fit: cover; }
.meta { justify-content: space-between; color: var(--text-secondary); font-size: 12px; }
.meta > button { padding: 0; color: inherit; }
.actions { position: relative; }
.moment .more { display: flex; align-items: center; justify-content: center; width: 28px; height: 20px; padding: 0; background: none; color: var(--social-icon); }
.moment .more svg { width: 20px; height: 12px; fill: currentColor; }
.moment .more:hover, .moment .more:focus-visible { color: var(--accent-ink); }
.moment .more:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
.popover {
    position: absolute; z-index: 1; right: 30px; top: 50%; transform: translateY(-50%); display: flex; align-items: center;
    white-space: nowrap; border-radius: var(--viewer-radius-sm); background: var(--icon-header); box-shadow: var(--shadow-surface);
    button { padding: 7px 13px; font-size: 13px; color: var(--bg-content); }
    button + button { border-left: 1px solid var(--viewer-hairline-strong); }
}
.social { margin-top: 8px; background: var(--bg-social-interaction); border-radius: 4px; line-height: 1.45; }
.moment .likes { display: flex; align-items: center; gap: 5px; padding: 0; text-align: left; line-height: 1.45; }
.likes svg { flex: none; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; }
.likes + .comments { border-top: 1px solid var(--social-divider); margin-top: 5px; padding-top: 5px; }
.comments p { margin: 2px 0; }
.comments p button { margin-left: 5px; padding: 0; font-size: 12px; }
.comment-action { opacity: 0; }
.comments p:hover .comment-action, .comments p:focus-within .comment-action { opacity: 1; }
@media (hover: none) { .comment-action { opacity: 1; } }
form input { min-width: 0; flex: 1; border: 1px solid var(--border); background: var(--bg-content); padding: 8px; border-radius: var(--viewer-radius-sm); color: var(--text); }
</style>
