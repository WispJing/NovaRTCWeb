// 每个查看窗口独立持有 Blob URL。只为当前、相邻和可见缩略图取图，离开范围即退订并释放。
import { ref } from 'vue';

export function useViewerMedia(activeIndex) {
    const images = ref([]);
    const byKey = new Map();
    const pending = new Map();
    const retained = new Set();
    let thumbnails = [];
    let resolveBlob;

    function release(image) {
        pending.get(image)?.abort();
        pending.delete(image);
        if (image.imageUrl) URL.revokeObjectURL(image.imageUrl);
        image.imageUrl = '';
        image.failed = false;
        retained.delete(image);
    }

    // 更新快照先停旧版在途任务，相同 key 的已加载图片保留，避免无关撤回重置当前图。
    function prepare(list) {
        resolveBlob = null;
        const keys = new Set(list.map((image) => image.key));
        for (const image of retained) {
            if (!keys.has(image.key) || !image.imageUrl) release(image);
        }
        images.value = list.map((image) => byKey.get(image.key) || { ...image, imageUrl: '', failed: false });
        byKey.clear();
        for (const image of images.value) byKey.set(image.key, image);
        thumbnails = thumbnails.filter((key) => keys.has(key));
    }

    async function load(image) {
        const controller = new AbortController();
        pending.set(image, controller);
        try {
            const blob = await resolveBlob(image.key, controller.signal);
            if (!controller.signal.aborted) image.imageUrl = URL.createObjectURL(blob);
        } catch {
            if (!controller.signal.aborted) image.failed = true;
        } finally {
            if (pending.get(image) === controller) {
                pending.delete(image);
                refresh();
            }
        }
    }

    function refresh() {
        if (!resolveBlob) return;
        const index = activeIndex.value;
        const wanted = new Set([images.value[index], images.value[index - 1], images.value[index + 1],
            ...thumbnails.map((key) => byKey.get(key))]);
        for (const image of retained) {
            if (!wanted.has(image)) release(image);
        }
        for (const image of wanted) {
            if (!image || retained.has(image)) continue;
            // 限制同时跨窗传递的原图数量；切图时当前图总能优先加入。
            if (pending.size >= 4) {
                if (image !== images.value[index]) continue;
                release([...pending.keys()].at(-1));
            }
            retained.add(image);
            void load(image);
        }
    }

    function loadImages(loader) {
        resolveBlob = loader;
        refresh();
    }

    function setThumbnails(keys) {
        thumbnails = keys;
        refresh();
    }

    function retry() {
        const image = images.value[activeIndex.value];
        if (image) release(image);
        refresh();
    }

    return { images, prepare, loadImages, refresh, setThumbnails, retry };
}
