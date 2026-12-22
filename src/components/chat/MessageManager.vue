<script setup>
// 页内面板与独立窗口共用的快照视图；由宿主提供分页、撤回和定位，不加载登录态或聊天 Store。
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Button, Checkbox, Input, Notification, Select } from 'animal-island-vue';
import ManagerThumbnail from './ManagerThumbnail.vue';
import AiAvatar from '@/components/animal/AiAvatar.vue';
import { useVirtualMessages } from './useVirtualMessages.js';
import { pendingFeature } from '@/utils/pending.js';
import { downloadBlob } from '@/utils/download.js';

const props = defineProps({
    open: { type: Boolean, default: false },
    chatId: { type: String, default: '' },
    standalone: { type: Boolean, default: false },
    loadSnapshot: { type: Function, required: true },
    loadImage: { type: Function, required: true },
    downloadMedia: { type: Function, required: true },
    connected: { type: Boolean, default: true },
    canUseImage: { type: Function, default: null },
    mediaEpoch: { type: Number, default: 0 },
    locateMessage: { type: Function, default: null },
    recalledIds: { type: Array, default: () => [] },
    // 宿主增量推送的新消息，按到达顺序传入；分页与实时事件可能重叠，统一按 messageId 去重。
    liveRecords: { type: Array, default: () => [] },
});
const emit = defineEmits(['close']);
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
const locatingId = ref('');
const downloadingId = ref('');
const localHistory = ref(false);
const liveRevision = ref(0);
let generation = 0;
let downloadController;

const types = [
    { key: 'all', label: '全部类型' }, { key: 'text', label: '文字' },
    { key: 'image', label: '图片' }, { key: 'textAndImage', label: '图文' },
    { key: 'file', label: '文件' }, { key: 'video', label: '视频' },
    { key: 'audio', label: '语音' }, { key: 'system', label: '系统' },
    { key: 'recall', label: '已撤回' }, { key: 'unknown', label: '其他' },
];
const labels = Object.fromEntries(types.map((item) => [item.key, item.label]));
// 撤回通知可能晚于快照返回；展示和导出都使用最新的已知撤回状态。
const safeRecords = computed(() => {
    const recalled = new Set(props.recalledIds);
    return records.value.map((message) => recalled.has(message.messageId)
        ? { ...message, type: 'recall', text: '', imageUrl: '', imageDescription: '', fileName: '', fileUrl: '' }
        : message);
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
const emptyHint = computed(() => {
    if (error.value) return error.value;
    if (!canLoad()) return '请选择会话。';
    if (localHistory.value && !records.value.length) return '本地暂无缓存消息。';
    return '已加载范围内没有匹配消息。';
});
// 只对展示作虚拟化，筛选、全选和导出仍面向完整结果集。
const { scrollRef, listRef, rows, padding, vMeasure, onScroll } = useVirtualMessages(() => visible.value, {
    resetKey: () => [props.open, props.chatId, keyword.value, type.value, sender.value, liveRevision.value],
});
const visibleIds = computed(() => visible.value.map((message) => message.messageId).filter(Boolean));
const allVisibleSelected = computed(() => {
    const chosen = new Set(selected.value);
    return visibleIds.value.length > 0 && visibleIds.value.every((id) => chosen.has(id));
});

function reset() {
    generation += 1;
    downloadController?.abort();
    downloadingId.value = '';
    localHistory.value = false;
    records.value = [];
    selected.value = [];
    chatTitle.value = '';
    locatingId.value = '';
    keyword.value = '';
    type.value = 'all';
    sender.value = 'all';
    cursor.value = null;
    hasMore.value = false;
    loading.value = false;
    error.value = '';
}
function canLoad() {
    return props.open && (props.standalone || !!props.chatId);
}

async function loadMore() {
    if (loading.value || !canLoad()) return;
    const requestGeneration = generation;
    const isCurrent = () => requestGeneration === generation;
    const before = cursor.value;
    loading.value = true;
    error.value = '';
    try {
        const page = await props.loadSnapshot(before, isCurrent);
        if (!isCurrent() || !page) return;
        if (page.hasMore && (page.nextBeforeChatSeq == null || String(page.nextBeforeChatSeq) === String(before))) {
            throw new Error('历史分页游标无效');
        }
        const seen = new Set(records.value.map((item) => item.messageId).filter(Boolean));
        const incoming = (page.records || []).filter((item) => {
            if (item.messageId && seen.has(item.messageId)) return false;
            if (item.messageId) seen.add(item.messageId);
            return true;
        });
        records.value = [...records.value, ...incoming];
        if (page.offline || !props.connected) localHistory.value = true;
        chatTitle.value = page.chatTitle || '';
        cursor.value = page.nextBeforeChatSeq;
        hasMore.value = !!page.hasMore;
    } catch {
        if (isCurrent()) error.value = '历史消息加载失败，请重试。';
    } finally {
        if (isCurrent()) loading.value = false;
    }
}
function refresh() {
    reset();
    if (canLoad()) loadMore();
}
watch(() => [props.open, props.chatId], refresh, { immediate: true, flush: 'sync' });
watch(() => props.connected, (connected) => {
    if (!connected && canLoad()) localHistory.value = true;
});
function appendLiveRecords(incoming) {
    if (!Array.isArray(incoming) || !canLoad()) return;
    const seen = new Set(records.value.map((message) => message.messageId).filter(Boolean));
    const fresh = [];
    for (const message of incoming) {
        if (!message?.messageId || seen.has(message.messageId)) continue;
        seen.add(message.messageId);
        fresh.push(message);
    }
    if (!fresh.length) return;
    // 新消息始终是最新的记录；用户正在顶部查看时跟随新消息，翻阅旧记录时保持原阅读锚点。
    if (!scrollRef.value || scrollRef.value.scrollTop <= 1) liveRevision.value += 1;
    const merged = [...records.value];
    for (const message of fresh.slice().reverse()) {
        const timestamp = Number.isFinite(message.timestamp) ? message.timestamp : null;
        let index = 0;
        if (timestamp !== null) {
            const older = merged.findIndex((item) => !Number.isFinite(item.timestamp) || item.timestamp < timestamp);
            index = older < 0 ? merged.length : older;
        }
        merged.splice(index, 0, message);
    }
    records.value = merged;
}
watch(() => props.liveRecords, appendLiveRecords, { immediate: true, flush: 'sync' });
onBeforeUnmount(reset);
function toggleVisible() {
    const ids = new Set(visibleIds.value);
    selected.value = allVisibleSelected.value
        ? selected.value.filter((id) => !ids.has(id))
        : [...new Set([...selected.value, ...visibleIds.value])];
}
async function locate({ messageId, pageBefore }) {
    if (!props.locateMessage || !messageId || locatingId.value) return;
    const requestGeneration = generation;
    const isCurrent = () => requestGeneration === generation;
    locatingId.value = messageId;
    try {
        const found = await props.locateMessage(messageId, isCurrent, pageBefore);
        if (!isCurrent()) return;
        if (!found) throw new Error('未找到原消息');
        if (!props.standalone) emit('close');
    } catch {
        if (isCurrent()) Notification.warning({ message: '未能定位原消息', description: '消息可能已不可用，请重试。', position: 'topRight' });
    } finally {
        if (isCurrent()) locatingId.value = '';
    }
}

function exportSelected() {
    const chosen = new Set(selected.value);
    const messages = safeRecords.value.filter((message) => chosen.has(message.messageId));
    if (!messages.length) return;
    // 仅导出摘要，不写入附件地址；BOM 方便 Windows 文本编辑器识别中文。
    const text = messages.map((message) => {
        const time = Number.isFinite(message.timestamp) ? new Date(message.timestamp).toLocaleString() : '';
        return `${time}  ${message.sender?.username || '未知发送者'}  [${labels[message.type] || '其他'}]\r\n${summary(message)}`;
    }).join('\r\n\r\n');
    try {
        downloadBlob(new Blob(['\ufeff', text], { type: 'text/plain;charset=utf-8' }), '聊天记录.txt');
    } catch {
        Notification.error({ message: '聊天记录导出失败', description: '请稍后重试', position: 'topRight' });
    }
}

function showImage(message) {
    return !!message.messageId && (message.type === 'image' || message.type === 'textAndImage');
}

async function saveMedia(message) {
    if (downloadingId.value || !canLoad()) return;
    const controller = new AbortController();
    downloadController = controller;
    downloadingId.value = message.messageId;
    try {
        const result = await props.downloadMedia(message, controller.signal);
        if (controller.signal.aborted || result === 'started') return;
        if (result !== 'missing') throw new Error('附件不可用');
        Notification.warning({ message: '本地没有可用的文件副本', description: '请联网后刷新消息再另存。', position: 'topRight' });
    } catch {
        if (!controller.signal.aborted) Notification.warning({
            message: '无法另存文件', description: '请确认消息未被撤回，联网后刷新重试。', position: 'topRight',
        });
    } finally {
        if (downloadController === controller) {
            downloadingId.value = '';
            downloadController = null;
        }
    }
}
</script>

<template>
    <Teleport to="body" :disabled="standalone">
        <section v-if="open" class="message-manager" :class="{ 'message-manager--standalone': standalone }" role="dialog" aria-labelledby="message-manager-title" @keydown.esc.stop="!$event.defaultPrevented && emit('close')">
            <header class="message-manager__header">
                <div class="message-manager__heading">
                    <h2 id="message-manager-title" :title="chatTitle || undefined">消息管理<span v-if="chatTitle"> · {{ chatTitle }}</span></h2>
                    <button v-if="!standalone" type="button" class="message-manager__close" aria-label="关闭消息管理器" @click="emit('close')">×</button>
                </div>
                <div class="message-manager__filters">
                    <Input v-model="keyword" class="message-manager__search" size="small" placeholder="搜索已加载消息" allow-clear aria-label="搜索已加载消息" />
                    <Select v-model="type" class="message-manager__filter" :options="types" aria-label="消息类型" />
                    <Select v-model="sender" class="message-manager__filter message-manager__filter--sender" :options="senders" aria-label="发送者" />
                </div>
                <div class="message-manager__toolbar">
                    <Checkbox size="small" :model-value="allVisibleSelected ? ['all'] : []" :options="[{ label: '全选当前结果', value: 'all' }]" :disabled="!visibleIds.length" @update:model-value="toggleVisible" />
                    <span class="message-manager__selection" title="含筛选后隐藏的已选消息">已选 {{ selected.length }} 条</span>
                    <p class="message-manager__hint">点击消息定位 · 仅导出文本摘要，不含附件及其链接</p>
                </div>
                <div v-if="!connected || localHistory" class="message-manager__toolbar" role="status">
                    <span>{{ connected ? '本地记录可能不完整，请刷新核对消息。' : '当前离线，仅可读取已缓存的文件。' }}</span>
                    <Button v-if="connected" type="text" size="small" :disabled="loading || !!downloadingId" @click="refresh">刷新</Button>
                </div>
            </header>
            <section ref="scrollRef" class="message-manager__list" tabindex="0" aria-label="历史消息列表" :aria-busy="loading" @scroll.passive="onScroll">
                <div ref="listRef" :style="padding" role="list">
                    <div
                        v-for="{ message, index, key } in rows"
                        :key="key"
                        v-measure="index"
                        role="listitem"
                        :aria-posinset="index + 1"
                        :aria-setsize="visible.length"
                        class="message-manager__item"
                        :class="{ 'message-manager__item--locatable': locateMessage && message.messageId }"
                        @click="locate(message)"
                    >
                        <div v-if="message.messageId" @click.stop>
                            <Checkbox v-model="selected" :options="[{ label: '选择', value: message.messageId }]" size="small" />
                        </div>
                        <AiAvatar :name="message.sender?.username || '用户'" :src="message.sender?.avatarUrl || ''" :size="32" />
                        <div class="message-manager__body">
                            <div class="message-manager__meta">
                                <strong>{{ message.sender?.username || '未知发送者' }}</strong>
                                <span>{{ labels[message.type] || '其他' }}</span>
                                <span>{{ Number.isFinite(message.timestamp) ? new Date(message.timestamp).toLocaleString() : '' }}</span>
                            </div>
                            <div v-if="!showImage(message) || message.text" class="message-manager__content">{{ showImage(message) ? message.text : summary(message) }}</div>
                            <div v-if="showImage(message)" class="message-manager__image">
                                <ManagerThumbnail
                                    :message="message"
                                    :load-image="loadImage"
                                    :enabled="!canUseImage || canUseImage(message)"
                                    :media-epoch="mediaEpoch"
                                />
                            </div>
                        </div>
                        <button
                            v-if="message.messageId && (showImage(message) || ['file', 'video', 'audio'].includes(message.type))"
                            type="button"
                            class="message-manager__locate"
                            :disabled="!!downloadingId"
                            @click.stop="saveMedia(message)"
                        >{{ downloadingId === message.messageId ? '读取中…' : '另存为' }}</button>
                        <button
                            v-if="locateMessage && message.messageId"
                            type="button"
                            class="message-manager__locate"
                            :disabled="!!locatingId"
                            @click.stop="locate(message)"
                        >{{ locatingId === message.messageId ? '定位中…' : '定位' }}</button>
                    </div>
                </div>
                <p v-if="!visible.length && !loading" class="message-manager__empty" role="status">{{ emptyHint }}</p>
            </section>
            <footer class="message-manager__footer">
                <div class="message-manager__pagination">
                    <span v-if="error && visible.length" role="status">{{ error }}</span>
                    <Button v-if="error || hasMore" size="small" :disabled="loading" @click="loadMore">{{ loading ? '加载中…' : error ? '重试加载' : '加载更早消息' }}</Button>
                    <span v-else-if="loading" role="status">加载中…</span>
                    <span v-else-if="records.length">{{ localHistory ? '已加载本地可用记录' : '已加载全部历史消息' }}</span>
                </div>
                <div class="message-manager__actions">
                    <Button size="small" @click="emit('close')">取消</Button>
                    <Button size="small" :disabled="!selected.length" @click="pendingFeature('批量删除消息')">批量删除</Button>
                    <Button size="small" type="primary" :disabled="!selected.length" @click="exportSelected">导出已选</Button>
                </div>
            </footer>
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
    display: flex;
    flex-direction: column;
    width: min(600px, calc(100vw - 32px));
    height: 70vh;
    min-height: min(440px, calc(100vh - 16px));
    max-height: calc(100vh - 16px);
    padding: 12px 16px;
    background: var(--bg-content);
    border: 1px solid var(--border);
    border-radius: var(--r-sm);
    box-shadow: 0 6px 24px rgba(61, 52, 40, 0.16);
    color: var(--text-body);
    font-size: 14px;

    &--standalone {
        position: static;
        transform: none;
        width: 100%;
        height: 100%;
        min-height: 0;
        max-height: none;
        border: 0;
        border-radius: 0;
        box-shadow: none;
    }

    &__header {
        flex: 0 0 auto;
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-bottom: 8px;
    }

    &__heading { display: flex; align-items: center; justify-content: space-between; }
    &__heading h2 { .ellipsis(); min-width: 0; margin: 0; color: var(--text); font-size: 18px; }
    &__close { border: 0; padding: 2px 6px; background: transparent; color: var(--text-muted); cursor: pointer; font-size: 24px; line-height: 1; }
    &__close:focus-visible { outline: 2px solid var(--primary); border-radius: var(--r-sm); }

    &__filters { display: flex; gap: 8px; align-items: center; }
    &__filters :deep(.animal-select) { min-width: 0; }
    &__search { flex: 1 1 0; min-width: 0; }
    &__search :deep(.animal-input__inner) { min-width: 0; }

    &__filter {
        flex: 0 0 104px;

        &--sender { flex-basis: 128px; }
        :deep(.animal-select__trigger) { height: 32px; gap: 6px; padding: 0 8px; }
        :deep(.animal-select__value) { .ellipsis(); font-size: 13px; }
    }

    &__toolbar {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        white-space: nowrap;
        color: var(--text-muted);
        font-size: 12px;
    }

    &__selection { flex-shrink: 0; }
    &__hint { margin: 0 0 0 auto; font-size: 11px; }

    // 仅列表滚动：min-height: 0 允许它让出头尾所需的空间。
    &__list {
        position: relative;
        flex: 1 1 0;
        min-height: 0;
        overflow-y: auto;
        overflow-anchor: none;
        overscroll-behavior-y: contain;
        border: 1px solid var(--border);
        border-radius: var(--r-sm);
    }

    &__list:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
    &__empty { padding: 8px 16px; color: var(--text-muted); font-size: 12px; }
    &__item { display: flex; gap: 8px; padding: 8px 16px; border-bottom: 1px solid var(--border); }
    &__item:last-child { border-bottom-color: transparent; }
    &__item--locatable { cursor: pointer; }
    &__item--locatable:hover, &__item--locatable:focus-within { background: var(--primary-bg); }
    &__image {
        margin-top: 4px;
        :deep(.animal-image) { max-width: 100%; padding: 4px; box-shadow: none; }
        :deep(.animal-image__img) { object-fit: contain; }
    }
    &__locate {
        align-self: center;
        flex-shrink: 0;
        padding: 4px;
        border: 0;
        background: transparent;
        color: var(--text);
        cursor: pointer;
        font-size: 12px;
        &:disabled { color: var(--text-muted); cursor: default; }
        &:focus-visible { outline: 2px solid var(--primary); border-radius: var(--r-sm); }
    }
    &__body { min-width: 0; flex: 1; }
    &__meta { display: flex; flex-wrap: wrap; gap: 8px; color: var(--text-secondary); font-size: 12px; }
    &__meta strong { color: var(--text); }
    &__content { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 2px; }

    &__footer {
        flex: 0 0 auto;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 8px;
        margin-top: 8px;
    }

    &__pagination { display: flex; align-items: center; gap: 6px; color: var(--text-muted); font-size: 12px; }
    &__actions { display: flex; gap: 8px; margin-left: auto; }
}

@media (max-width: 440px) {
    .message-manager {
        padding-inline: 10px;
        &__filters, &__toolbar { gap: 6px; }
        &__filter { flex-basis: 78px; }
        &__filter--sender { flex-basis: 98px; }
    }
}
</style>
