<script setup>
// 封面与动态共用私有上传队列。失败保留草稿，相同内容重试使用同一个请求号。
import { computed, ref, onBeforeUnmount } from 'vue';
import { Notification } from 'animal-island-vue';
import AppDialog from '@/components/common/AppDialog.vue';
import { uuid } from '@/utils/id.js';
import { request, showError } from './social.js';
import { socialConfig } from '@/config/social.js';

const props = defineProps({ cover: Boolean });
const emit = defineEmits(['publish', 'close']);
const text = ref('');
const { api, audience, media, limits, labels, toastPosition } = socialConfig();
const visibility = ref(audience.friends);
const files = ref([]);
const picker = ref(null);
const discard = ref(false);
const busy = ref(false);
const count = computed(() => Array.from(text.value).length);
const valid = computed(() => count.value <= limits.body && !!(text.value.trim() || files.value.length)
    && files.value.every(item => item.mediaId));
let dragging = -1;
let previous;
let uploading = false;
let disposed = false;

async function upload() {
    if (uploading) return;
    uploading = true;
    try {
        while (!disposed) {
            const image = files.value.find(item => !item.mediaId && !item.failed);
            if (!image) break;
            try {
                // 先在选择文件的窗口读取内容，避免主窗口上传时访问跨 WebView 的本地文件句柄。
                const bytes = await image.file.arrayBuffer();
                const file = new File([bytes], image.file.name, { type: image.file.type });
                const { mediaId } = await request(api.upload, file);
                if (!mediaId) throw new Error(labels.uploadFailed);
                image.mediaId = mediaId;
            } catch (error) {
                image.failed = true;
                if (!disposed && files.value.includes(image)) showError(error);
            }
        }
    } finally {
        uploading = false;
    }
}

function remove(index) {
    const [entry] = files.value.splice(index, 1);
    if (entry) URL.revokeObjectURL(entry.url);
}

function add(list) {
    if (busy.value) return;
    for (const file of list) {
        if (!media.type.test(file.type) || !file.size || file.size > limits.bytes || files.value.length >= limits.images) {
            Notification.warning({ message: labels.imageLimit, position: toastPosition });
            break;
        }
        if (props.cover) remove(0);
        files.value.push({ file, url: URL.createObjectURL(file) });
        if (props.cover) break;
    }
    upload();
}

function drop(event, index) {
    if (busy.value) return;
    if (event.dataTransfer.files.length) add(event.dataTransfer.files);
    else if (dragging >= 0 && index !== undefined) {
        const [entry] = files.value.splice(dragging, 1);
        files.value.splice(index, 0, entry);
    }
    dragging = -1;
}

function paste(event) {
    if (!event.clipboardData.files.length) return;
    event.preventDefault();
    add(event.clipboardData.files);
}

async function submit() {
    if (!valid.value || discard.value || busy.value) return;
    busy.value = true;
    const payload = { body: text.value.trim(), mediaIds: files.value.map(item => item.mediaId), visibility: visibility.value };
    const fingerprint = JSON.stringify(payload);
    if (previous?.fingerprint !== fingerprint) previous = { fingerprint, id: uuid() };
    try {
        const result = props.cover
            ? await request(api.setCover, { mediaId: payload.mediaIds[0] })
            : await request(api.publish, { ...payload, clientRequestId: previous.id });
        if (!disposed) emit('publish', { ...result, visibility: payload.visibility });
    } catch (error) {
        if (!disposed) showError(error);
    } finally {
        busy.value = false;
    }
}

function cancel() {
    if (!props.cover && (text.value || files.value.length)) discard.value = true;
    else emit('close');
}
onBeforeUnmount(() => {
    disposed = true;
    files.value.forEach(item => URL.revokeObjectURL(item.url));
});
</script>

<template>
    <AppDialog open :title="cover ? labels.setCover : labels.publish" :width="440" :close-on-esc="!discard"
        :confirm-text="cover ? labels.setCover : visibility === audience.self ? labels.self : labels.toFriends" :loading="busy" :confirm-disabled="!valid" @close="cancel" @confirm="submit">
        <fieldset class="editor" :disabled="busy" @paste="paste" @dragover.prevent @drop.prevent="drop($event)" @keydown.ctrl.enter.prevent="submit">
            <template v-if="!cover">
                <textarea v-model="text" rows="4" :placeholder="labels.placeholder" :aria-label="labels.body" />
                <small :class="{ over: count > limits.body }">{{ count }} / {{ limits.body }}</small>
            </template>
            <div class="images" :class="{ cover }">
                <div v-for="(image, i) in files" :key="image.url" draggable="true" @dragstart="dragging = i" @dragend="dragging = -1" @drop.stop.prevent="drop($event, i)">
                    <img :src="image.url" draggable="false" :alt="labels.selected" />
                    <button v-if="image.failed" class="retry" type="button" @click="image.failed = false; upload()">{{ labels.retryUpload }}</button>
                    <span v-else-if="!image.mediaId">{{ labels.uploading }}</span>
                    <button type="button" :title="labels.remove" @click="remove(i)">×</button>
                </div>
                <button v-if="files.length < (cover ? 1 : limits.images)" class="add" type="button" :title="labels.pick" @click="picker.click()">{{ labels.add }}</button>
            </div>
            <input ref="picker" hidden type="file" :multiple="!cover" :accept="media.accept" @change="add($event.target.files); $event.target.value = ''" />
            <select v-if="!cover" v-model="visibility" :aria-label="labels.visibility"><option :value="audience.friends">{{ labels.friends }}</option><option :value="audience.self">{{ labels.self }}</option></select>
            <p v-if="!cover && visibility === audience.friends">{{ labels.history }}</p>
        </fieldset>
    </AppDialog>
    <AppDialog :open="discard" :title="labels.discardPrompt" :confirm-text="labels.discard" :cancel-text="labels.resume" :z-index="1200" @close="discard = false" @confirm="emit('close')" />
</template>

<style scoped lang="less">
.editor {
    display: grid; gap: 10px; font-size: 13px; color: var(--text-secondary); border: 0; min-width: 0;
    textarea, select { font: inherit; color: var(--text); background: var(--bg-content); border: 1px solid var(--border); border-radius: var(--r-sm); padding: 10px; }
    textarea { width: 100%; font-size: 15px; resize: vertical; }
    small { text-align: right; }
    .over { color: var(--error-active); }
    button { cursor: pointer; border: none; }
}
.images {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;
    div, .add { aspect-ratio: 1; position: relative; border-radius: var(--viewer-radius-sm); overflow: hidden; background: var(--bg-inset); color: var(--accent-ink); }
    img { width: 100%; height: 100%; object-fit: cover; cursor: grab; }
    div button { position: absolute; top: 3px; right: 3px; width: 22px; height: 22px; border-radius: 50%; background: var(--viewer-glass); color: var(--viewer-text); }
    div .retry, div span { position: absolute; inset: auto 0 0; width: 100%; height: auto; padding: 5px; background: var(--viewer-glass); color: var(--viewer-text); border-radius: 0; text-align: center; }
    &.cover { grid-template-columns: 1fr; div, .add { aspect-ratio: 8 / 3; } }
}
</style>
