// 主窗仅保留朋友圈角标与失效事件；正文交由子窗口按当前权限取数。
import { defineStore } from 'pinia';
import { socialRequest } from '@/api/social.js';
import { getPlatform } from '@/platform/index.js';
import { socialConfig } from '@/config/social.js';

export const useSocialStore = defineStore(socialConfig().session.store, {
    state: () => ({
        owner: '',
        epoch: 0,
        seen: '',
        latest: '',
        unread: 0,
        recent: [],
        versions: {},
        syncing: false,
        dirty: false,
        feedRevision: 0,
    }),
    getters: {
        dot: state => state.unread > 0 || !!(state.latest && state.latest !== state.seen),
    },
    actions: {
        attach(userId) {
            getPlatform().moments.dispose();
            const epoch = this.epoch + 1;
            this.$reset();
            this.epoch = epoch;
            this.owner = userId || '';
            if (!this.owner) return;
            try {
                this.seen = localStorage.getItem(socialConfig().session.seenKey(this.owner)) || '';
            } catch { /* 浏览器禁用持久化时使用内存游标。 */ }
        },
        // 事件驱动合并同一时间段的请求，不启动轮询。晚到的旧账号响应不得恢复角标。
        async sync() {
            if (!this.owner) return;
            if (this.syncing) {
                this.dirty = true;
                return;
            }
            this.syncing = true;
            const epoch = this.epoch;
            try {
                const result = await socialRequest(socialConfig().api.sync);
                if (epoch !== this.epoch || this.dirty) return;
                this.unread = Number(result.unread) || 0;
                this.latest = String(result.latestPostId || '');
            } catch { /* 断网时保留原角标，由下次事件或恢复前台时补偿。 */ }
            finally {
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
            this.versions = {};
            this.sync();
            const { bridge } = socialConfig();
            getPlatform().moments.publish({ type: bridge.social, kind: bridge.sync });
        },
        receive({ eventId, kind, scope, postId, version }) {
            if (!this.owner || !eventId || this.recent.includes(eventId)) return;
            const { event, bridge: messages, protocol } = socialConfig();
            if (!protocol.events.includes(kind) || scope !== kind) return;
            this.recent.push(eventId);
            if (this.recent.length > 512) this.recent.shift();
            const next = String(version || '0');
            if (!/^\d+$/.test(next)) return;
            const previous = this.versions[scope];
            const newer = !previous || BigInt(next) > BigInt(previous);
            if (newer) this.versions[scope] = next;
            // 不同帖的失效提示不能因另一帖的更新先到而被忽略。
            // 卡片刷新只向订阅它的连接发送，跳号是正常现象，不能触发全量重拉。
            const gap = kind !== event.refresh && previous && BigInt(next) !== BigInt(previous) + BigInt(1);
            if (kind === event.feed || kind === event.invalidate) this.feedRevision++;
            if (kind === event.feed && newer && postId) this.latest = postId;
            if (kind !== event.refresh || gap) this.sync();
            const bridge = getPlatform().moments;
            if (newer || kind === event.invalidate || kind === event.refresh) bridge.publish({ type: messages.social, eventId, kind, scope, postId, version: next });
            if (gap && kind !== event.invalidate) bridge.publish({ type: messages.social, kind: messages.sync });
        },
        async request(action, payload) {
            const { session, api, scene } = socialConfig();
            if (!this.owner) throw new Error(session.changed);
            const epoch = this.epoch;
            const revision = this.feedRevision;
            const result = await socialRequest(action, payload);
            if (epoch !== this.epoch) throw new Error(session.changed);
            if (action === api.feed && payload.scene === scene.friends && !payload.cursor && revision === this.feedRevision) {
                // 只认成功读到的好友帖；请求期间发生新发布时不能误清新红点。
                const latest = result.items.find(item => item.author.id !== this.owner);
                if (latest || !result.hasMore) {
                    this.seen = latest?.id || '';
                    this.latest = this.seen;
                    try {
                        localStorage.setItem(session.seenKey(this.owner), this.seen);
                    } catch { /* 持久化失败不影响阅读。 */ }
                }
            }
            if (action === api.read || action === api.preference) this.sync();
            return result;
        },
    },
});
