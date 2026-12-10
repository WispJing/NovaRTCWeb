<script setup>
// 当前会话消息管理：只检索无已读副作用的历史快照，筛选和导出仅覆盖已加载记录。
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Button, Checkbox, Input, Select } from 'animal-island-vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import { getHistorySnapshot } from '@/api/chat.js';
import { normalizeHistory } from '@/im/messageCodec.js';
import { useChatStore } from '@/stores/chat.js';
import { useUserStore } from '@/stores/user.js';
import { pendingFeature } from '@/utils/pending.js';

const props = defineProps({
    open: { type: Boolean, default: false },
    chatId: { type: String, default: '' },
    // 独立窗口使用主窗口代理返回的已规范化记录，不读取本地登录态。
    loadSnapshot: { type: Function, default: null },
    recalledIds: { type: Array, default: () => [] },
});
const emit = defineEmits(['close']);
const desktop = !!props.loadSnapshot;
const chatStore = desktop ? null : useChatStore();
const userStore = desktop ? null : useUserStore();
const records = ref([]);
const selected = ref([]);
const keyword = ref('');
const type = ref('all');
const sender = ref('all');
const cursor = ref(null);
const hasMore = ref(false);
const loading = ref(false);
const error = ref('');
const chatTitle = ref('');
let generation = 0;

const types = [
    { key: 'all', label: '全部类型' }, { key: 'text', label: '文字' },
    { key: 'image', label: '图片' }, { key: 'textAndImage', label: '图文' },
    { key: 'file', label: '文件' }, { key: 'video', label: '视频' },
    { key: 'audio', label: '语音' }, { key: 'system', label: '系统' },
    { key: 'recall', label: '已撤回' }, { key: 'unknown', label: '其他' },
];
const labels = Object.fromEntries(types.map((item) => [item.key, item.label]));
// 撤回通知可能晚于快照返回；展示和导出都实时使用已知撤回状态。
const safeRecords = computed(() => {
    if (!desktop) return records.value.map((message) => chatStore.applyKnownRecall(message));
    const recalled = new Set(props.recalledIds);
    return records.value.map((message) => recalled.has(message.messageId) ? { ...message, type: 'recall' } : message);
});
const senders = computed(() => {
    const byId = new Map();
    for (const message of safeRecords.value) {
        if (message.sender?.userId) byId.set(message.sender.userId, message.sender.username || '未知发送者');
    }
    return [{ key: 'all', label: '全部发送者' }, ...Array.from(byId, ([key, name]) => ({ key, label: name }))];
});
function summary(message) {
    if (message.type === 'recall') return '[消息已撤回]';
    return [message.text, message.imageDescription, message.fileName].filter(Boolean).join(' ') || `[${labels[message.type] || '消息'}]`;
}
const visible = computed(() => {
    const query = keyword.value.trim().toLocaleLowerCase();
    return safeRecords.value.filter((message) =>
        (type.value === 'all' || message.type === type.value)
        && (sender.value === 'all' || message.sender?.userId === sender.value)
        && (!query || summary(message).toLocaleLowerCase().includes(query))
    );
});
const visibleIds = computed(() => visible.value.map((message) => message.messageId).filter(Boolean));
const allVisibleSelected = computed(() => visibleIds.value.length > 0 && visibleIds.value.every((id) => selected.value.includes(id)));

function reset() {
    generation += 1;
    records.value = [];
    selected.value = [];
    chatTitle.value = '';
    keyword.value = '';
    type.value = 'all';
    sender.value = 'all';
    cursor.value = null;
    hasMore.value = false;
    loading.value = false;
    error.value = '';
}
function canLoad() {
    return props.open && (desktop || (props.chatId && userStore.userId && userStore.token));
}

async function loadMore() {
    if (loading.value || !canLoad()) return;
    const requestGeneration = generation;
    const chatId = props.chatId;
    const before = cursor.value;
    loading.value = true;
    error.value = '';
    try {
        const page = await (desktop ? props.loadSnapshot(before) : getHistorySnapshot(chatId, before, 50));
        if (requestGeneration !== generation) return;
        if (page.hasMore && (page.nextBeforeChatSeq == null || String(page.nextBeforeChatSeq) === String(before))) {
            throw new Error('历史分页游标无效');
        }
        const seen = new Set(records.value.map((item) => item.messageId).filter(Boolean));
        const incoming = (page.records || []).map((record) => desktop ? record : ({
            ...normalizeHistory(record),
            // 缺失服务端时间时不以当前时间冒充消息时间。
            timestamp: record.serverTime ? new Date(record.serverTime).getTime() : NaN,
        })).filter((item) => {
            if (!desktop && item.chatId !== chatId) return false;
            if (item.messageId && seen.has(item.messageId)) return false;
            if (item.messageId) seen.add(item.messageId);
            return true;
        });
        records.value = [...records.value, ...incoming];
        if (desktop) chatTitle.value = page.chatTitle || '';
        cursor.value = page.nextBeforeChatSeq;
        hasMore.value = !!page.hasMore;
    } catch {
        if (requestGeneration === generation) error.value = '历史消息加载失败，请重试。';
    } finally {
        if (requestGeneration === generation) loading.value = false;
    }
}
watch(() => [props.open, props.chatId, userStore?.userId, userStore?.token], () => {
    reset();
    if (canLoad()) loadMore();
}, { immediate: true, flush: 'sync' });
onBeforeUnmount(reset);
function toggleVisible() {
    const ids = new Set(visibleIds.value);
    selected.value = allVisibleSelected.value
        ? selected.value.filter((id) => !ids.has(id))
        : [...new Set([...selected.value, ...visibleIds.value])];
}
function exportSelected() {
    const chosen = new Set(selected.value);
    const messages = safeRecords.value.filter((message) => chosen.has(message.messageId));
    if (!messages.length) return;
    // 导出纯文本摘要，不包含附件地址，避免将可访问链接意外泄露。
    const text = messages.map((message) => {
        const time = Number.isFinite(message.timestamp) ? new Date(message.timestamp).toLocaleString() : '';
        return `${time}  ${message.sender?.username || '未知发送者'}  [${labels[message.type] || '其他'}]\n${summary(message)}`;
    }).join('\n\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = '聊天记录.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}
</script>

<template>
    <Teleport to="body" :disabled="desktop">
        <section v-if="open" class="message-manager" :class="{ 'message-manager--desktop': desktop }" role="dialog" aria-labelledby="message-manager-title" @keydown.esc.stop="!$event.defaultPrevented && emit('close')">
            <div class="message-manager__header">
                <h2 id="message-manager-title">消息管理<span v-if="chatTitle"> · {{ chatTitle }}</span></h2>
                <button v-if="!desktop" type="button" class="message-manager__close" aria-label="关闭消息管理器" @click="emit('close')">×</button>
            </div>
            <p class="message-manager__hint">仅搜索当前会话已加载的历史消息正文、图片描述及文件名；可加载更早消息扩大范围。不会自动标记已读。</p>
            <div class="message-manager__filters">
                <Input v-model="keyword" placeholder="搜索已加载消息" allow-clear aria-label="搜索已加载消息" />
                <Select v-model="type" :options="types" aria-label="消息类型" />
                <Select v-model="sender" :options="senders" aria-label="发送者" />
            </div>
            <div class="message-manager__toolbar">
                <Checkbox :model-value="allVisibleSelected ? ['all'] : []" :options="[{ label: '全选当前结果', value: 'all' }]" :disabled="!visibleIds.length" @update:model-value="toggleVisible" />
                <span>已选 {{ selected.length }} 条（含筛选隐藏项）</span>
            </div>
            <p class="message-manager__hint">导出为文本摘要，不包含附件链接或附件文件，请妥善保管。</p>
            <div class="message-manager__list" aria-live="polite">
                <div v-for="(message, index) in visible" :key="message.messageId || `missing-${index}`" class="message-manager__item">
                    <Checkbox v-if="message.messageId" v-model="selected" :options="[{ label: '选择', value: message.messageId }]" size="small" />
                    <AiAvatar :name="message.sender?.username || '用户'" :src="message.sender?.avatarUrl || ''" :size="36" />
                    <div class="message-manager__body">
                        <div class="message-manager__meta">
                            <strong>{{ message.sender?.username || '未知发送者' }}</strong>
                            <span>{{ labels[message.type] || '其他' }}</span>
                            <span>{{ Number.isFinite(message.timestamp) ? new Date(message.timestamp).toLocaleString() : '' }}</span>
                        </div>
                        <div class="message-manager__content">{{ summary(message) }}</div>
                    </div>
                </div>
                <p v-if="!visible.length && !loading" class="message-manager__hint">{{ error || (desktop || chatId ? '已加载范围内没有匹配消息。' : '请选择会话。') }}</p>
            </div>
            <div class="message-manager__more">
                <span v-if="error && visible.length">{{ error }}</span>
                <Button v-if="error || hasMore" size="small" :disabled="loading" @click="loadMore">{{ loading ? '加载中…' : error ? '重试加载' : '加载更早消息' }}</Button>
                <span v-else-if="loading">加载中…</span>
                <span v-else-if="records.length">已加载全部历史消息</span>
            </div>
            <div class="message-manager__footer">
                <Button size="small" @click="emit('close')">取消</Button>
                <Button size="small" :disabled="!selected.length" @click="pendingFeature('批量删除消息')">批量删除</Button>
                <Button size="small" type="primary" :disabled="!selected.length" @click="exportSelected">导出已选</Button>
            </div>
        </section>
    </Teleport>
</template>

<style lang="less" scoped>
.message-manager {
    // 非模态面板不设置遮罩，允许操作面板以外的聊天区域。
    position: fixed;
    z-index: 1000;
    top: 50%;
    right: 16px;
    transform: translateY(-50%);
    box-sizing: border-box;
    width: min(520px, calc(100vw - 32px));
    max-height: calc(100vh - 32px);
    overflow-y: auto;
    padding: 16px 20px;
    background: var(--bg-content);
    border: 1px solid var(--border);
    border-radius: var(--r-sm);
    box-shadow: 0 6px 24px rgba(61, 52, 40, 0.16);
    color: var(--text-body);
    font-size: 14px;

    &--desktop {
        position: static;
        transform: none;
        width: 100%;
        height: 100%;
        max-height: none;
        display: flex;
        flex-direction: column;
        border: 0;
        border-radius: 0;
        box-shadow: none;

        .message-manager__list {
            flex: 1;
            min-height: 64px;
            max-height: none;
        }
    }

    &__header { display: flex; align-items: center; justify-content: space-between; }
    &__header h2 { margin: 0; color: var(--text); font-size: 18px; }
    &__close { border: 0; padding: 2px 6px; background: transparent; color: var(--text-muted); cursor: pointer; font-size: 24px; line-height: 1; }
    &__close:focus-visible { outline: 2px solid var(--primary); border-radius: var(--r-sm); }
    &__hint { color: var(--text-muted); font-size: 12px; line-height: 1.5; margin: 8px 0; }
    &__filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    &__toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 12px; font-size: 12px; }
    &__list { max-height: 35vh; overflow-y: auto; margin-top: 10px; border: 1px solid var(--border); border-radius: var(--r-sm); }
    &__item { display: flex; gap: 10px; padding: 10px; border-bottom: 1px solid var(--border); }
    &__item:last-child { border-bottom: 0; }
    &__body { min-width: 0; flex: 1; }
    &__meta { display: flex; flex-wrap: wrap; gap: 8px; color: var(--text-secondary); font-size: 12px; }
    &__meta strong { color: var(--text); }
    &__content { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 5px; }
    &__more { display: flex; justify-content: center; align-items: center; gap: 8px; margin-top: 10px; color: var(--text-muted); font-size: 12px; }
    &__footer { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
}
</style>
