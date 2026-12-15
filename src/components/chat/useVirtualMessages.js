// 聊天与消息管理共用的变高虚拟列表。只把窗口内的消息交给 Vue，未挂载部分用上下留白占位。
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, watch } from 'vue';

// 树状数组维护行高前缀和。滚动查行、媒体加载后的单行修正和实时追加均不扫描整段历史。
class MessageLayout {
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

export function useVirtualMessages(messages, { resetKey, followTail, onTop, onBottom, onPosition, detached = () => false }) {
    const scrollRef = ref(null);
    const listRef = ref(null);
    const range = shallowRef({ start: 0, end: 0, before: 0, after: 0 });
    const anonymousKeys = new WeakMap();
    let layout = new MessageLayout();
    let pinned = false;
    let centeredKey = null;
    let lastTop = 0;
    let revision = 0;
    let resizeFrame;

    // 发送确认会补上 messageId，但仍保留 localId，不能因此重建气泡或丢失锚点。
    function keyOf(message) {
        message = toRaw(message);
        if (message.localId) return `local:${message.localId}`;
        if (message.messageId) return `id:${message.messageId}`;
        if (message.chatSeq) return `seq:${message.chatSeq}`;
        if (!anonymousKeys.has(message)) anonymousKeys.set(message, Symbol());
        return anonymousKeys.get(message);
    }

    const rows = computed(() => {
        const { start, end } = range.value;
        const source = messages();
        const result = [];
        for (let index = start; index < end; index++) {
            result.push({ index, key: layout.keys[index], message: source[index] });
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
            range.value = { start, end, before, after };
        }
    }

    function atBottom() {
        const el = scrollRef.value;
        return !!el?.clientHeight && range.value.end === layout.keys.length
            && el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    }

    function setTop(top) {
        const el = scrollRef.value;
        el.scrollTo({ top, behavior: 'instant' });
        // 记录浏览器截断、取整后的真实值，定位和高度补偿产生的 scroll 不算用户滚动。
        lastTop = el.scrollTop;
    }

    function stopFollowing() {
        centeredKey = null;
        pinned = false;
    }

    function onScroll() {
        const el = scrollRef.value;
        if (!el || Math.abs(el.scrollTop - lastTop) < 1) return;
        const movingUp = el.scrollTop < lastTop;
        lastTop = el.scrollTop;
        centeredKey = null;
        pinned = !!followTail && !detached() && el.scrollHeight - el.scrollTop - el.clientHeight <= 1;
        renderWindow();
        onPosition?.(atBottom());
        if (movingUp && lastTop <= 80) onTop?.();
        if (!onBottom || !atBottom() || (movingUp && detached())) return;
        // 拖动滚动条直接到底时，新挂载的末屏可能比占位更高，等 DOM 就绪再确认已读。
        const current = revision;
        nextTick(() => {
            if (current !== revision || !scrollRef.value) return;
            if (pinned) setTop(el.scrollHeight);
            onBottom();
        });
    }

    function bodyAt(index) {
        const row = listRef.value?.children[index - range.value.start];
        // 时间分隔线会因前插历史而消失；锚定正文，不把分隔线的高度变化带给用户。
        return row?.querySelector('[data-msg-id]') || row;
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
        const { start } = range.value;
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
        for (const { target, borderBoxSize } of entries) {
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
        resizeFrame = requestAnimationFrame(() => renderWindow());
    });
    const vMeasure = {
        mounted(el, { value }) {
            rowIndexes.set(el, value);
            observer.observe(el);
        },
        updated(el, { value }) { rowIndexes.set(el, value); },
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
        if (list) observer.observe(list, { box: 'border-box' });
    }, { flush: 'post' });

    // 只有换会话、换筛选集和分页重排才重建索引；普通 push 仅索引新增项。
    async function updateMessages([items, count, context, history], [oldItems, oldCount, oldContext, wasHistory]) {
        const current = ++revision;
        const reset = context !== oldContext || !oldCount;
        const source = toRaw(items);
        const last = source[count - 1];
        const newTail = last && (reset || !layout.indexes.has(keyOf(last)));
        // 移动历史窗口会同时改变首尾两端。即使补入的是自己的消息，也应保持阅读锚点。
        if (history || (wasHistory && !reset)) {
            pinned = false;
            if (reset) centeredKey = null;
        } else if (reset || newTail || !count) {
            pinned = !!(last && followTail?.(last, reset || pinned || atBottom()));
            if (reset || pinned || !count) centeredKey = null;
        }
        const append = !reset && items === oldItems && count > oldCount
            && keyOf(source[oldCount - 1]) === layout.keys[oldCount - 1];
        const anchor = layout.indexAt(viewportTop());
        const anchorKey = layout.keys[anchor];
        const node = !reset && !append && !pinned && bodyAt(anchor);
        const offset = node ? screenTop(node) : 0;
        const previous = layout;
        if (!append) layout = new MessageLayout();
        for (let i = layout.keys.length; i < count; i++) {
            const item = toRaw(source[i]);
            const key = keyOf(item);
            const cached = !reset ? previous.heights[previous.indexes.get(key)] : undefined;
            layout.append(key, cached ?? (item.imageUrl || item.type === 'video' ? 180 : 64));
        }

        const nextAnchor = layout.indexes.get(anchorKey);
        if (reset && !pinned) renderWindow(0);
        else if (node && nextAnchor != null) renderWindow(layout.top(nextAnchor) - offset);
        else renderWindow();

        await nextTick();
        if (revision !== current || !scrollRef.value || !listRef.value) return;
        if (append && !pinned) return;
        measureWindow();
        if (pinned) {
            // 首屏缓存和历史校对可能接连替换列表且末条不变。等实测窗口提交后再滚到真实末尾。
            renderWindow();
            await nextTick();
            if (revision !== current || !pinned || !scrollRef.value) return;
            setTop(scrollRef.value.scrollHeight);
            onPosition?.(true);
            if (newTail && atBottom()) onBottom?.();
            return;
        }
        const target = node && nextAnchor != null && bodyAt(nextAnchor);
        if (reset) setTop(0);
        else if (target) align(target, offset);
        renderWindow();
        if (wasHistory && !history) {
            onPosition?.(atBottom());
            if (atBottom()) onBottom?.();
        }
    }
    watch([messages, () => messages().length, computed(resetKey), detached], updateMessages, { immediate: true });

    async function centerMessage(messageId, isCurrent) {
        // 本地发送的气泡在确认后仍以 localId 作键，只有这类目标需要按正式 ID 回查。
        const index = layout.indexes.get(`id:${messageId}`)
            ?? toRaw(messages()).findIndex((message) => message.messageId === messageId);
        if (index < 0 || !isCurrent()) return null;
        const current = ++revision;
        renderWindow(layout.top(index) + (layout.heights[index] - viewportHeight()) / 2);
        await nextTick();
        if (current !== revision || !scrollRef.value || !listRef.value) return null;
        const target = bodyAt(index);
        if (!isCurrent() || target?.dataset.msgId !== messageId) {
            renderWindow();
            return null;
        }
        pinned = false;
        centeredKey = layout.keys[index];
        measureWindow();
        align(target);
        renderWindow();
        return target;
    }

    onBeforeUnmount(() => {
        revision += 1;
        observer.disconnect();
        cancelAnimationFrame(resizeFrame);
    });

    return { scrollRef, listRef, rows, padding, vMeasure, onScroll, atBottom, centerMessage, stopFollowing };
}
