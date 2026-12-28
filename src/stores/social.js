// 主窗维护每个账号的已查看边界和本次连接已处理的栏目版本。事件只提示变更，不提供正文或访问授权。
import { defineStore } from 'pinia';
import { socialRequest } from '@/api/social.js';
import { getPlatform } from '@/platform/index.js';
import { socialConfig } from '@/config/social.js';

function publish(kind, extra = {}) {
    getPlatform().moments.publish({ type: socialConfig().bridge.social, kind, ...extra });
}

function position(id, at) {
    if (!socialConfig().protocol.validId(id)) return null;
    at = Number(at);
    return { id, at: Number.isSafeInteger(at) && at > 0 ? at : null };
}

export const useSocialStore = defineStore(socialConfig().session.store, {
    state: () => ({
        owner: '',
        epoch: 0,
        seenPost: null,
        seenNotice: null,
        latestNoticeId: '',
        feedUpdated: false,
        unread: 0,
        subscriptions: [],
        recent: [],
        versions: {},
        syncing: false,
        dirty: false,
        recovering: false,
        accessRevision: 0,
        feedRevision: 0,
    }),
    getters: {
        dot: state => state.unread > 0 || state.feedUpdated,
    },
    actions: {
        attach(userId) {
            getPlatform().moments.dispose();
            const epoch = this.epoch + 1;
            this.$reset();
            this.epoch = epoch;
            this.owner = userId || '';
            if (!this.owner) return;
            const { session } = socialConfig();
            try {
                const saved = JSON.parse(localStorage.getItem(session.cursorKey(this.owner)));
                this.seenPost = position(saved?.post?.id ?? localStorage.getItem(session.seenKey(this.owner)), saved?.post?.at);
                this.seenNotice = position(saved?.notice?.id, saved?.notice?.at);
            } catch { /* 浏览器禁用持久化时使用内存游标。 */ }
        },
        remember(post, row) {
            const next = position(row?.id, post ? row?.publishedAt : row?.createdAt);
            if (!next) return;
            if (post) this.seenPost = next;
            else this.seenNotice = next;
            if (this.syncing) this.dirty = true;
            try {
                localStorage.setItem(socialConfig().session.cursorKey(this.owner), JSON.stringify({
                    post: this.seenPost, notice: this.seenNotice,
                }));
            } catch { /* 不影响当前会话。 */ }
        },
        invalidate() {
            this.accessRevision++;
            this.feedRevision++;
            this.unread = 0;
            this.feedUpdated = false;
            publish(socialConfig().event.invalidate);
        },
        // 只在登录、重连、恢复前台、事件或版本缺口时同步。保留上次成功版本，失败时不提前确认。
        async sync() {
            if (!this.owner) return;
            if (this.syncing) {
                this.dirty = true;
                return;
            }
            this.syncing = true;
            const epoch = this.epoch;
            const { api, event } = socialConfig();
            try {
                const result = await socialRequest(api.sync, {
                    versions: { ...this.versions },
                    seenPostId: this.seenPost?.id, seenPostAt: this.seenPost?.at,
                    seenNoticeId: this.seenNotice?.id, seenNoticeAt: this.seenNotice?.at,
                });
                if (epoch !== this.epoch) return;
                const { changed, versions } = result;
                if (this.dirty) {
                    // 即使有新请求待合并，已确认的撤权也不得延后；其余栏目等下一份快照。
                    if (BigInt(versions[event.invalidate]) > BigInt(this.versions[event.invalidate] || 0)) {
                        this.versions[event.invalidate] = versions[event.invalidate];
                        this.invalidate();
                    }
                    return;
                }
                const revoked = changed.includes(event.invalidate);
                if (revoked) this.invalidate();
                else {
                    if (changed.includes(event.refresh)) publish(event.refresh);
                    const newNotice = result.noticeUpdated && result.latestNoticeId !== this.latestNoticeId;
                    if (newNotice || changed.includes(event.notice) || changed.includes(event.read) || this.unread !== Number(result.unread)) {
                        publish(event.notice);
                    }
                }
                // 同步请求发出后仍可能收到连续的卡片推送，不能倒退已处理的版本。
                const refresh = this.versions[event.refresh];
                if (refresh && BigInt(refresh) > BigInt(versions[event.refresh])) versions[event.refresh] = refresh;
                this.versions = versions;
                this.latestNoticeId = result.latestNoticeId;
                this.recovering = false;
                this.unread = Number(result.unread) || 0;
                if (revoked || changed.includes(event.feed) || this.feedUpdated !== result.feedUpdated) {
                    this.feedRevision++;
                    publish(event.feed, { updated: result.feedUpdated });
                }
                this.feedUpdated = result.feedUpdated;
            } catch {
                // 断线期间可能发生撤权；恢复校验失败时不能继续展示断线前的页面。
                if (epoch === this.epoch && this.recovering && !this.dirty) this.invalidate();
            } finally {
                if (epoch === this.epoch) {
                    this.syncing = false;
                    if (this.dirty) {
                        this.dirty = false;
                        this.sync();
                    }
                }
            }
        },
        reconnect() {
            if (!this.owner) return;
            this.recovering = true;
            this.sync();
        },
        receive({ eventId, kind, scope, postId, version }) {
            const { event, protocol } = socialConfig();
            if (!this.owner || !eventId || this.recent.includes(eventId) || !protocol.events.includes(kind) || scope !== kind) return;
            const next = String(version);
            if (!/^\d{1,19}$/.test(next)) return;
            const previous = BigInt(this.versions[kind] || 0);
            if (BigInt(next) <= previous) return;
            this.recent.push(eventId);
            if (this.recent.length > 512) this.recent.shift();
            if (kind === event.invalidate) {
                // 撤权覆盖整个旧视图，跳号也能立即生效，不等待 REST 或较早的消息。
                this.versions[kind] = next;
                this.invalidate();
            } else if (kind === event.refresh) {
                // 只向订阅连接发送的 REFRESH 允许跳号。缺口留给下次恢复按栏目补偿。
                if (BigInt(next) === previous + BigInt(1)) this.versions[kind] = next;
                publish(kind, { postId });
                return;
            } else if (kind === event.feed) {
                // 迟到的发帖提示不是可见性凭证，不能用推送中的 ID 直接点亮红点。
                this.feedRevision++;
            }
            this.sync();
        },
        async request(action, payload = {}) {
            const { session, api, scene, protectedReads, labels } = socialConfig();
            if (!this.owner) throw new Error(session.changed);
            if (action === api.sync) return this.sync();
            const epoch = this.epoch;
            const revision = this.feedRevision;
            const access = this.accessRevision;
            const listing = action === api.feed || action === api.notices;
            const background = listing && payload.background;
            if (background) {
                payload = { ...payload };
                delete payload.background;
            }
            const result = await socialRequest(action, payload);
            if (epoch !== this.epoch) throw new Error(session.changed);
            if (access !== this.accessRevision && protectedReads.includes(action)) throw new Error(labels.expired);
            if (listing && !background && !payload.cursor) {
                if (action === api.notices) this.remember(false, result.items[0]);
                else if (payload.scene === scene.friends && revision === this.feedRevision) {
                    const latest = result.items.find(item => item.author.id !== this.owner);
                    if (latest || !result.hasMore) {
                        this.remember(true, latest);
                        this.feedUpdated = false;
                    }
                }
            }
            if (action === api.read || action === api.preference) this.sync();
            return result;
        },
    },
});
