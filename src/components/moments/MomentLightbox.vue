<script setup>
// 使用原生模态层隔离键盘焦点，关闭时回到原动态。
import { onMounted, ref } from 'vue';
import MomentImage from './MomentImage.vue';
import { socialConfig } from '@/config/social.js';

const { labels } = socialConfig();

const props = defineProps({ images: Array, index: Number });
const emit = defineEmits(['close']);
const active = ref(props.index);
const dialog = ref(null);
function move(delta) {
    active.value = (active.value + delta + props.images.length) % props.images.length;
}
onMounted(() => dialog.value.showModal());
</script>

<template>
    <dialog ref="dialog" :aria-label="labels.preview" @close="emit('close')" @click.self="dialog.close()" @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
        <MomentImage original :id="images[active].id" :alt="labels.image(active + 1)" />
        <button class="close" :title="labels.close" @click="dialog.close()">×</button>
        <nav v-if="images.length > 1"><button :title="labels.prev" @click="move(-1)">‹</button>{{ active + 1 }} / {{ images.length }}<button :title="labels.next" @click="move(1)">›</button></nav>
    </dialog>
</template>

<style scoped lang="less">
dialog[open] {
    display: grid; place-items: center; width: 100%; height: 100%; max-width: none; max-height: none;
    border: none; background: var(--viewer-backdrop); color: var(--viewer-text);
    .image { width: 100vw; height: 84vh; :deep(img) { object-fit: contain; } }
    button { background: var(--viewer-glass); color: inherit; border: none; cursor: pointer; width: 36px; height: 36px; font-size: 24px; border-radius: 50%; }
    .close { position: absolute; top: 10px; right: 10px; }
    nav { display: flex; align-items: center; gap: 12px; position: absolute; bottom: 12px; }
}
</style>
