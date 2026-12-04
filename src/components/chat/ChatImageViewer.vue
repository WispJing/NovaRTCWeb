<script setup>
// 聊天图片集合预览：每次打开只快照图片地址与描述，会话切换时由父组件主动关闭。
// v-viewer 5 的 Viewer 接收直接属性，通过组件 ref 和 toolbar slot 操作 Viewer.js。
import { nextTick, onBeforeUnmount, ref } from 'vue';
import { Button } from 'animal-island-vue';
import { Viewer } from 'v-viewer';
import 'v-viewer/style.css';

const viewer = ref(null);
const visible = ref(false);
const snapshot = ref([]);
const initialIndex = ref(0);
let generation = 0;

function close() {
    generation += 1;
    visible.value = false;
    snapshot.value = [];
}

async function open(images, index = 0) {
    // 先销毁旧实例，避免连续打开时旧实例的 hidden 事件清掉新集合。
    close();
    const currentGeneration = generation;
    const source = Array.isArray(images) ? images : [];
    const requestedIndex = Number.isInteger(index) ? index : 0;
    const validImages = source
        .map((message, sourceIndex) => ({
            imageUrl: typeof message?.imageUrl === 'string' ? message.imageUrl : '',
            imageDescription: typeof message?.imageDescription === 'string' ? message.imageDescription : '',
            sourceIndex,
        }))
        .filter((image) => image.imageUrl.trim());
    if (!validImages.length) return;

    await nextTick();
    if (currentGeneration !== generation) return;
    const selected = validImages.findIndex((image) => image.sourceIndex === requestedIndex);
    snapshot.value = validImages;
    initialIndex.value = selected < 0 ? 0 : selected;
    visible.value = true;
    await nextTick();
    if (currentGeneration === generation && visible.value) viewer.value?.show();
}

function handleHidden() {
    // Esc、遮罩等 Viewer 自身的关闭路径也要释放快照。
    if (visible.value) close();
}

onBeforeUnmount(() => {
    generation += 1;
});

defineExpose({ open, close });
</script>

<template>
    <div hidden>
        <Viewer
            v-if="visible"
            ref="viewer"
            :initial-view-index="initialIndex"
            :toolbar="true"
            :button="false"
            :keyboard="true"
            :zoom-on-wheel="true"
            :transition="false"
            @hidden="handleHidden"
        >
            <img
                v-for="image in snapshot"
                :key="image.sourceIndex"
                :src="image.imageUrl"
                :alt="image.imageDescription || '聊天图片'"
            />
            <template #toolbar="{ prev, next, zoom, rotate, reset, hide, index }">
                <div class="chat-image-viewer__toolbar" role="toolbar" aria-label="图片预览工具栏">
                    <Button size="small" :disabled="snapshot.length < 2" @click="prev()">上一张</Button>
                    <span class="chat-image-viewer__count">{{ index + 1 }} / {{ snapshot.length }}</span>
                    <Button size="small" :disabled="snapshot.length < 2" @click="next()">下一张</Button>
                    <Button size="small" @click="zoom(0.1)">放大</Button>
                    <Button size="small" @click="zoom(-0.1)">缩小</Button>
                    <Button size="small" @click="rotate(-90)">左旋转</Button>
                    <Button size="small" @click="rotate(90)">右旋转</Button>
                    <Button size="small" @click="reset()">还原</Button>
                    <Button size="small" @click="hide()">关闭</Button>
                </div>
            </template>
        </Viewer>
    </div>
</template>

<style lang="less" scoped>
.chat-image-viewer__toolbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 6px;
    max-width: calc(100vw - 24px);
    padding: 8px;
    border-radius: var(--r-base);
    background: var(--bg-content);
    color: var(--text-body);
}

.chat-image-viewer__count {
    min-width: 48px;
    text-align: center;
    color: var(--text-secondary);
}
</style>
