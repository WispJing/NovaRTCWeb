// 变高虚拟列表：仅挂载窗口附近的行，业务层提供稳定键、估算高度和定位策略。
import {computed, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, watch} from 'vue';

// 树状数组维护行高前缀和。滚动查行、媒体加载后的单行修正和实时追加均不扫描整段历史。
class ListLayout {
    keys = [];
    indexes = new Map();
    heights = [];
    tree = [0];

    top(index) {
        let height = 0;
        for (let i = index; i > 0; i -= i & -i) height += this.tree[i];
        return height;
    }

    append(key, height) {
        this.indexes.set(key, this.keys.length);
        this.keys.push(key);
        const i = this.heights.push(height);
        // 只汇总新节点覆盖的子树，连续建表时总开销为线性。
        const start = i - (i & -i);
        for (let j = i - 1; j > start; j -= j & -j) height += this.tree[j];
        this.tree.push(height);
    }

    measure(index, height) {
        if (height <= 0 || height === this.heights[index]) return false;
        const delta = height - this.heights[index];
        this.heights[index] = height;
        for (let i = index + 1; i < this.tree.length; i += i & -i) this.tree[i] += delta;
        return true;
    }

    indexAt(offset) {
        let index = 0;
        for (let step = 2 ** Math.floor(Math.log2(this.keys.length)); step >= 1; step >>= 1) {
            const next = index + step;
            if (next < this.keys.length && this.tree[next] <= offset) {
                offset -= this.tree[next];
                index = next;
            }
        }
        return index;
    }
}

export function useVirtualList(sourceItems, {
    keyOf, estimate, resetKey, scrollRef = ref(null), anchorBody, initialAnchor,
    followTail, onTop, onBottom, onPosition, detached = () => false,
}) {
    const listRef = ref(null);
    const range = shallowRef({start: 0, end: 0, before: 0, after: 0});
    let layout = new ListLayout();
    let pinned = false;
    let centeredKey = null;
    let lastTop = 0;
    let revision = 0;
    let resizeFrame;
    let scrollFrame;
    const bottomThreshold = 80;
    const showBottomButton = ref(false);

    const rows = computed(() => {
        const {start, end} = range.value;
        const source = sourceItems();
        const result = [];
        for (let index = start; index < end; index++) {
            result.push({index, key: layout.keys[index], item: source[index]});
        }
        return result;
    });
    const padding = computed(() => ({
        paddingTop: `${range.value.before}px`,
        paddingBottom: `${range.value.after}px`,
    }));

    // 列表前面还可能有加载按钮和容器内边距，行高索引的原点是第一行而非滚动容器顶部。
    const viewportHeight = () => scrollRef.value?.clientHeight || 600;
    const viewportTop = () => (scrollRef.value?.scrollTop || 0) - (listRef.value?.offsetTop || 0);

    function renderWindow(top) {
        const height = viewportHeight();
        const buffer = Math.max(320, height * 0.75);
        const count = layout.keys.length;
        const total = layout.top(count);
        // 贴底期间以末条为基准选窗口，不能用切会话前的 scrollTop 或图片加载前的旧高度。
        top ??= pinned ? total - height : viewportTop();
        const start = layout.indexAt(top - buffer);
        const end = Math.min(count, layout.indexAt(top + height + buffer) + 1);
        const before = layout.top(start);
        const after = total - layout.top(end);
        const prev = range.value;
        if (prev.start !== start || prev.end !== end || prev.before !== before || prev.after !== after) {
            range.value = {start, end, before, after};
        }
    }

    function atBottom() {
        const el = scrollRef.value;
        return !!el?.clientHeight && range.value.end === layout.keys.length
            && el.scrollHeight - el.scrollTop - el.clientHeight <= bottomThreshold;
    }

    // 历史窗口的末行不一定是会话末条；真实高度还包含上下翻页入口和容器内边距。
    function reportPosition() {
        const el = scrollRef.value;
        if (!onPosition || !el?.clientHeight) return;
        const bottom = !layout.keys.length || (!detached() && atBottom());
        showBottomButton.value = !bottom && el.scrollHeight > el.clientHeight;
        onPosition(bottom);
    }

    function setTop(top) {
        const el = scrollRef.value;
        el.scrollTo({top, behavior: 'instant'});
        // 记录浏览器截断、取整后的真实值，定位和高度补偿产生的 scroll 不算用户滚动。
        lastTop = el.scrollTop;
    }

    function stopFollowing() {
        centeredKey = null;
        pinned = false;
    }

    function onScroll() {
        if (scrollFrame != null) return;
        scrollFrame = requestAnimationFrame(() => {
            scrollFrame = null;
            updateScroll();
        });
    }

    function updateScroll() {
        const el = scrollRef.value;
        if (!el || !listRef.value || Math.abs(el.scrollTop - lastTop) < 1) return;
        const movingUp = el.scrollTop < lastTop;
        lastTop = el.scrollTop;
        centeredKey = null;
        renderWindow(viewportTop());
        pinned = !!followTail && !detached() && atBottom();
        reportPosition();
        if (movingUp && lastTop <= 80) onTop?.();
        if (!onBottom || !detached() || !atBottom() || movingUp) return;
        // 拖动滚动条直接到历史页末端时，等末屏挂载后再确认是否需要翻页。
        const current = revision;
        nextTick(() => {
            if (current !== revision || !atBottom()) return;
            onBottom();
        });
    }

    function bodyAt(index) {
        const row = listRef.value?.children[index - range.value.start];
        return (row && anchorBody?.(row)) || row;
    }

    function captureAnchor() {
        if (!listRef.value || !layout.keys.length || !scrollRef.value?.scrollTop) return null;
        const index = layout.indexAt(viewportTop());
        const node = bodyAt(index);
        return {key: layout.keys[index], index, offset: node ? screenTop(node) : layout.top(index) - viewportTop()};
    }

    function screenTop(node) {
        const el = scrollRef.value;
        return node.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientTop;
    }

    function align(node, offset = (viewportHeight() - node.getBoundingClientRect().height) / 2) {
        setTop(scrollRef.value.scrollTop + screenTop(node) - offset);
    }

    // 大跨度跳转时先量完新窗口再写 scrollTop，避免随后 ResizeObserver 重复补偿。
    function measureWindow() {
        const {start} = range.value;
        const nodes = listRef.value.children;
        for (let i = 0; i < nodes.length; i++) {
            layout.measure(start + i, nodes[i].getBoundingClientRect().height);
        }
    }

    const rowIndexes = new WeakMap();
    const observer = new ResizeObserver((entries) => {
        const el = scrollRef.value;
        if (!el || !listRef.value || !el.clientHeight) return;
        const anchor = layout.indexAt(viewportTop());
        const before = layout.top(anchor);
        let changed = false;
        for (const {target, borderBoxSize} of entries) {
            if (target === el || target === listRef.value) {
                changed = true;
                continue;
            }
            const index = rowIndexes.get(target);
            if (index == null) continue;
            const height = borderBoxSize?.[0]?.blockSize ?? target.getBoundingClientRect().height;
            if (layout.measure(index, height)) changed = true;
        }
        if (!changed) return;
        const centered = centeredKey && bodyAt(layout.indexes.get(centeredKey));
        const delta = layout.top(anchor) - before;
        if (centered) align(centered);
        else if (pinned) setTop(el.scrollHeight);
        else if (delta) setTop(el.scrollTop + delta);
        // 不在观察器回调中增删被观察的行，避免触发同帧的 ResizeObserver 循环。
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => {
            renderWindow();
            reportPosition();
            if (followTail && !detached() && !centeredKey && atBottom()) pinned = true;
        });
    });
    const vMeasure = {
        mounted(el, {value}) {
            rowIndexes.set(el, value);
            observer.observe(el);
        },
        updated(el, {value}) {
            rowIndexes.set(el, value);
        },
        beforeUnmount(el) {
            observer.unobserve(el);
            rowIndexes.delete(el);
        },
    };
    // 同时观察外框和实际内容：发送后输入区收起、缩略图解码及虚拟留白调整都可能改变滚动终点。
    watch([scrollRef, listRef], ([el, list], [oldEl, oldList]) => {
        if (oldEl) observer.unobserve(oldEl);
        if (oldList) observer.unobserve(oldList);
        if (el) observer.observe(el);
        if (list) observer.observe(list, {box: 'border-box'});
    }, {flush: 'post'});

    // 先挂载尾屏再测量，后续图片解码等二次变高由同一个观察器继续贴底。
    async function scrollToBottom() {
        if (!layout.keys.length || detached()) return;
        const current = ++revision;
        centeredKey = null;
        pinned = true;
        renderWindow();
        await nextTick();
        if (revision !== current || !listRef.value || !pinned) return;
        measureWindow();
        await alignTail(current);
    }

    async function alignTail(current) {
        renderWindow();
        await nextTick();
        if (revision !== current || !pinned || !scrollRef.value) return;
        setTop(scrollRef.value.scrollHeight);
        reportPosition();
    }

    // 只有换会话、换筛选集和分页重排才重建索引；普通 push 仅索引新增项。
    async function updateItems([items, count, context, history], [oldItems, oldCount, oldContext, wasHistory]) {
        const reset = context !== oldContext || !oldCount;
        if (!reset && scrollFrame != null) updateScroll();
        const current = ++revision;
        if (reset || !count) showBottomButton.value = false;
        const source = toRaw(items);
        const last = source[count - 1];
        const newTail = last && (reset || !layout.indexes.has(keyOf(last)));
        // 移动历史窗口会同时改变首尾两端。即使补入的是自己的消息，也应保持阅读锚点。
        if (history || (wasHistory && !reset)) {
            pinned = false;
            if (reset) centeredKey = null;
        } else if (reset || newTail || !count) {
            pinned = !!(last && followTail?.(reset || pinned || atBottom()));
            if (reset || pinned || !count) centeredKey = null;
        }
        const append = !reset && items === oldItems && count > oldCount
            && keyOf(source[oldCount - 1]) === layout.keys[oldCount - 1];
        const anchor = layout.indexAt(viewportTop());
        const anchorKey = layout.keys[anchor];
        const node = !reset && !append && !pinned && bodyAt(anchor);
        const offset = node ? screenTop(node) : 0;
        const previous = layout;
        if (!append) layout = new ListLayout();
        for (let i = layout.keys.length; i < count; i++) {
            const item = toRaw(source[i]);
            const key = keyOf(item);
            const cached = !reset ? previous.heights[previous.indexes.get(key)] : undefined;
            layout.append(key, cached ?? estimate(item));
        }

        // 返回缓存页时优先按稳定键恢复；原行已被删除则定位到相邻行。
        const saved = reset && count && !pinned ? initialAnchor?.() : null;
        const nextAnchor = saved ? layout.indexes.get(saved.key) ?? Math.min(saved.index, count - 1) : layout.indexes.get(anchorKey);
        if (saved) renderWindow(layout.top(nextAnchor) - Math.max(0, saved.offset));
        else if (reset && !pinned) renderWindow(0);
        else if (node && nextAnchor != null) renderWindow(layout.top(nextAnchor) - offset);
        else renderWindow();

        await nextTick();
        if (revision !== current || !scrollRef.value || !listRef.value) return;
        if (append && !pinned) return;
        measureWindow();
        if (pinned) {
            // 首屏缓存和历史校对可能接连替换列表且末条不变。等实测窗口提交后再滚到真实末尾。
            await alignTail(current);
            return;
        }
        const target = node && nextAnchor != null && bodyAt(nextAnchor);
        if (saved && bodyAt(nextAnchor)) align(bodyAt(nextAnchor), saved.offset);
        else if (reset) setTop(0);
        else if (target) align(target, offset);
        renderWindow();
        reportPosition();
    }

    watch([sourceItems, () => sourceItems().length, computed(resetKey), detached], updateItems, {immediate: true});

    async function centerRow(index, isCurrent, matches) {
        if (index < 0 || index >= layout.keys.length || !isCurrent()) return null;
        const current = ++revision;
        renderWindow(layout.top(index) + (layout.heights[index] - viewportHeight()) / 2);
        await nextTick();
        if (current !== revision || !scrollRef.value || !listRef.value) return null;
        const target = bodyAt(index);
        if (!isCurrent() || !target || !matches(target)) {
            renderWindow();
            return null;
        }
        pinned = false;
        centeredKey = layout.keys[index];
        measureWindow();
        align(target);
        renderWindow();
        reportPosition();
        return target;
    }

    onBeforeUnmount(() => {
        revision += 1;
        observer.disconnect();
        cancelAnimationFrame(resizeFrame);
        cancelAnimationFrame(scrollFrame);
    });

    return {
        scrollRef, listRef, rows, padding, vMeasure, onScroll, atBottom, centerRow, stopFollowing,
        captureAnchor, indexOfKey: key => layout.indexes.get(key),
        showBottomButton, scrollToBottom,
    };
}
