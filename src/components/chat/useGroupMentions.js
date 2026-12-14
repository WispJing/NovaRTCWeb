// 群聊 @ 候选与编辑事件；选中的成员以原子节点保留身份，发送位置按 trim 后的文本计算。
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getGroup } from '@/api/group.js';
import { getToken } from '@/utils/storage.js';
import { createMentionDocument, mentionRanges, normalizeMentionRange, partText, replaceMentionRange } from './groupMentionDocument.js';

const HISTORY_LIMIT = 50;
const lineFeeds = (value) => value.replace(/\r\n?/g, '\n');

export function useGroupMentions({ props, text, editorRef, busy, chatStore, userStore }) {
    const groupId = computed(() => {
        const chat = chatStore.findChat(props.chatId);
        return chat?.chatType === 'group' ? chat.groupId : '';
    });
    const isGroup = computed(() => !!groupId.value);
    const trigger = ref(null);
    const activeIndex = ref(0);
    const status = ref('');
    const detail = ref(null);
    const listRef = ref(null);
    const doc = createMentionDocument();
    let parts = [];
    let lastSelection = null;
    let composition = false;
    let dismissed = null;
    let request = 0;
    let revision = 0;
    let nativeEdit = null;
    const undoStack = [];
    const redoStack = [];

    const canMentionAll = computed(() => ['OWNER', 'ADMIN'].includes(detail.value?.role));
    const options = computed(() => {
        if (!trigger.value || status.value !== 'ready') return [];
        const query = trigger.value.query.toLowerCase();
        const items = [];
        if (canMentionAll.value && '所有人'.includes(query)) {
            items.push({ key: 'all', name: '所有人', all: true });
        }
        const seen = new Set();
        for (const member of detail.value?.members || []) {
            if (typeof member.userId !== 'string' || !member.userId || member.userId === userStore.userId
                || seen.has(member.userId)) continue;
            seen.add(member.userId);
            const account = String(member.userNum || member.userId);
            const name = (member.username || account).replace(/\s+/g, ' ').trim() || member.userId;
            if ([name, account, member.userId].some((field) => field.toLowerCase().includes(query))) {
                items.push({ key: `user:${member.userId}`, name, account, userId: member.userId, avatarUrl: member.avatarUrl });
            }
        }
        return items;
    });

    function hasContext() {
        return isGroup.value && !!userStore.token && userStore.token === getToken();
    }

    function closePicker() {
        trigger.value = null;
        activeIndex.value = 0;
    }

    function syncParts(value) {
        parts = value;
        text.value = parts.map(partText).join('');
    }

    function getSelection(targetRange, view = doc.read(editorRef.value)) {
        const range = targetRange || editorRef.value.ownerDocument.getSelection()?.getRangeAt(0);
        if (!range) return null;
        const start = view.offsetOf(range.startContainer, range.startOffset);
        const end = view.offsetOf(range.endContainer, range.endOffset);
        if (start === null || end === null) return null;
        return normalizeMentionRange(view.parts, start, end);
    }

    function liveSelection(targetRange, view) {
        const editor = editorRef.value;
        if (!isGroup.value || !editor) return null;
        if (!targetRange && !editor.ownerDocument.getSelection()?.rangeCount) return null;
        return getSelection(targetRange, view);
    }

    function selectionOrEnd() {
        const end = text.value.length;
        return liveSelection() || lastSelection || { start: end, end };
    }

    function clearDraft() {
        syncParts([]);
        if (editorRef.value?.tagName === 'DIV') doc.render(editorRef.value, parts);
        lastSelection = nativeEdit = dismissed = null;
        composition = false;
        undoStack.length = redoStack.length = 0;
        closePicker();
    }

    function resetContext() {
        revision += 1;
        request += 1;
        clearDraft();
        detail.value = null;
        status.value = '';
    }

    watch([() => props.chatId, groupId, () => userStore.token, () => userStore.userId], resetContext, { flush: 'sync' });
    // 成员变化仅作废候选缓存，不清空正在输入的草稿。
    watch([() => chatStore.mentionRevisions[groupId.value], () => chatStore.reconnectRevision], () => {
        request++;
        detail.value = null;
        status.value = '';
        activeIndex.value = 0;
        if (trigger.value) loadMembers();
    });
    watch(editorRef, (editor) => {
        if (editor && isGroup.value) doc.render(editor, parts);
    }, { flush: 'post' });
    watch([() => props.disabled, busy], ([disabled, sending]) => {
        if (disabled || sending) closePicker();
    }, { flush: 'sync' });
    onMounted(() => document.addEventListener('selectionchange', refreshPicker));
    onBeforeUnmount(() => {
        document.removeEventListener('selectionchange', refreshPicker);
        revision += 1;
        request += 1;
    });

    async function loadMembers() {
        if (status.value === 'loading' || !hasContext()) return;
        const current = ++request;
        const id = groupId.value;
        const token = userStore.token;
        const isCurrent = () => current === request && token === getToken();
        status.value = 'loading';
        try {
            const result = await getGroup(id, true);
            if (!isCurrent()) return;
            detail.value = result;
            status.value = 'ready';
        } catch {
            if (isCurrent()) status.value = 'error';
        }
    }

    function refreshPicker() {
        const editor = editorRef.value;
        if (!editor || editor.ownerDocument.activeElement !== editor || !hasContext() || props.disabled || busy.value || composition) {
            closePicker();
            return;
        }
        const selection = liveSelection();
        if (selection) lastSelection = selection;
        if (!selection || selection.start !== selection.end) {
            closePicker();
            return;
        }
        const { end } = selection;
        const prefix = text.value.slice(0, end);
        const start = prefix.lastIndexOf('@');
        const query = prefix.slice(start + 1);
        if (start === -1 || /\s/.test(query) || mentionRanges(parts).some((atom) => start < atom.end && end > atom.start)) {
            dismissed = null;
            closePicker();
            return;
        }
        if (dismissed === start) {
            closePicker();
            return;
        }
        dismissed = null;
        if (trigger.value?.start === start && trigger.value.end === end && trigger.value.query === query) return;
        const opened = !trigger.value || trigger.value.start !== start;
        trigger.value = { start, end, query };
        activeIndex.value = 0;
        if (opened && status.value !== 'ready') loadMembers();
    }

    function snapshot(selection) {
        return { parts, caret: selection?.end ?? text.value.length };
    }

    function remember(state) {
        undoStack.push(state);
        if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
        redoStack.length = 0;
    }

    function draw(value, caret) {
        syncParts(value);
        const editor = editorRef.value;
        doc.render(editor, parts);
        doc.moveCaret(editor, caret);
        lastSelection = { start: caret, end: caret };
    }

    function applyEdit(start, end, replacement, refresh = true, record = true) {
        const range = normalizeMentionRange(parts, start, end);
        if (record) remember(snapshot(range));
        const value = replaceMentionRange(parts, range.start, range.end, replacement);
        draw(value, range.start + partText(replacement).length);
        dismissed = null;
        if (refresh) refreshPicker();
        else closePicker();
    }

    function history(redo) {
        const from = redo ? redoStack : undoStack;
        const to = redo ? undoStack : redoStack;
        const state = from.pop();
        if (!state) return;
        to.push(snapshot(selectionOrEnd()));
        draw(state.parts, state.caret);
        dismissed = null;
        refreshPicker();
    }

    function onBeforeInput(event) {
        if (props.disabled || busy.value) {
            event.preventDefault();
            return;
        }
        if (composition || event.isComposing || !event.cancelable) return;
        const type = event.inputType || '';
        const target = event.getTargetRanges?.()[0];
        const selection = selectionOrEnd();
        const range = liveSelection(target) || selection;
        if (type === 'historyUndo' || type === 'historyRedo') {
            event.preventDefault();
            history(type === 'historyRedo');
        } else if (type === 'insertParagraph' || type === 'insertLineBreak') {
            event.preventDefault();
            applyEdit(range.start, range.end, '\n');
        } else if (type === 'insertText' || type === 'insertReplacementText') {
            const value = event.data ?? event.dataTransfer?.getData('text/plain');
            if (value == null) return;
            event.preventDefault();
            applyEdit(range.start, range.end, lineFeeds(value));
        } else if (type.startsWith('delete')) {
            const atom = adjacentAtom(selection, type);
            if (selection.start !== selection.end || atom || (range.start !== range.end && intersectsAtom(range))) {
                event.preventDefault();
                applyEdit(Math.min(range.start, atom?.start ?? range.start), Math.max(range.end, atom?.end ?? range.end), '');
            } else {
                // 普通文字的方向/按词/按行删除沿用浏览器行为，避免拆开 emoji 及组合字符。
                nativeEdit = snapshot(selection);
            }
        } else if (/^(insert|format)/.test(type)) {
            // 粘贴单独按纯文本处理，禁止原生插入 HTML 或把拖动的节点复制进来。
            event.preventDefault();
        }
    }

    function intersectsAtom({ start, end }) {
        return mentionRanges(parts).some((atom) => start < atom.end && end > atom.start);
    }

    function adjacentAtom({ start, end }, type) {
        if (start !== end) return null;
        return mentionRanges(parts).find((atom) => (
            (type === 'deleteContentBackward' && atom.end === start)
            || (type === 'deleteContentForward' && atom.start === start)
        ));
    }

    function onInput(event) {
        const view = doc.read(event.target);
        if (!composition && !event.isComposing) remember(nativeEdit || snapshot(lastSelection));
        nativeEdit = null;
        // 输入法合成期间让浏览器拥有 DOM，不重建正在合成的文字节点。
        syncParts(view.parts);
        if (!composition && !event.isComposing) {
            dismissed = null;
            refreshPicker();
        }
    }

    function startComposition() {
        if (isGroup.value) {
            const range = selectionOrEnd();
            remember(snapshot(range));
            if (intersectsAtom(range)) applyEdit(range.start, range.end, '', false, false);
        }
        composition = true;
        closePicker();
    }

    function endComposition() {
        if (isGroup.value && editorRef.value) syncParts(doc.read(editorRef.value).parts);
        composition = false;
        dismissed = null;
        refreshPicker();
    }

    function replaceText(start, end, replacement) {
        if (isGroup.value) applyEdit(start, end, replacement, false);
        else text.value = text.value.slice(0, start) + replacement + text.value.slice(end);
    }

    async function focusAt(offset) {
        const current = revision;
        await nextTick();
        const editor = editorRef.value;
        if (current !== revision || !editor || props.disabled || busy.value) return;
        editor.focus();
        if (isGroup.value) {
            const { end } = normalizeMentionRange(parts, offset, offset);
            // 群聊只有程序改动后的工具栏操作需要移动光标，先整理可能存在的原生输入法节点。
            draw(parts, end);
        } else {
            editor.setSelectionRange(offset, offset);
        }
    }

    function openPicker() {
        const editor = editorRef.value;
        if (!editor || !hasContext() || props.disabled || busy.value || composition) return;
        const { start, end } = selectionOrEnd();
        editor.focus();
        if (start === end && text.value[start - 1] === '@' && !intersectsAtom({ start: start - 1, end })) {
            draw(parts, start);
            dismissed = null;
            refreshPicker();
        } else {
            applyEdit(start, end, '@');
        }
    }

    function selectOption(option) {
        refreshPicker();
        const match = trigger.value;
        if (!match || !options.value.includes(option)) return;
        applyEdit(match.start, match.end, {
            label: `@${option.name}`,
            userId: option.all ? '' : option.userId,
            all: !!option.all,
        });
    }

    watch([options, activeIndex], () => {
        listRef.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }, { flush: 'post' });

    function onPickerKeydown(event) {
        if (composition || event.isComposing || event.keyCode === 229) return true;
        if (!trigger.value) return false;
        refreshPicker();
        if (!trigger.value) return false;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            dismissed = trigger.value.start;
            closePicker();
            return true;
        }
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !options.value.length) return false;
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const delta = event.key === 'ArrowUp' ? -1 : 1;
            activeIndex.value = (activeIndex.value + delta + options.value.length) % options.value.length;
            return true;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            selectOption(options.value[activeIndex.value]);
            return true;
        }
        return false;
    }

    function onEditorKeydown(event) {
        if (!isGroup.value || props.disabled || busy.value) return false;
        const key = event.key.toLowerCase();
        if (!event.altKey && (event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
            event.preventDefault();
            history(key === 'y' || event.shiftKey);
            return true;
        }
        if ((event.key === 'Backspace' || event.key === 'Delete') && !(event.ctrlKey || event.metaKey || event.altKey)) {
            const range = selectionOrEnd();
            const atom = adjacentAtom(range, event.key === 'Backspace' ? 'deleteContentBackward' : 'deleteContentForward');
            if (atom || range.start !== range.end) {
                event.preventDefault();
                applyEdit(atom?.start ?? range.start, atom?.end ?? range.end, '');
                return true;
            }
        }
        return false;
    }

    function pasteText(value) {
        if (!value || props.disabled || busy.value || composition) return;
        const { start, end } = selectionOrEnd();
        applyEdit(start, end, lineFeeds(value));
    }

    function onClipboard(event) {
        if (!event.clipboardData) return;
        const { start, end } = selectionOrEnd();
        if (start === end) return;
        event.preventDefault();
        event.clipboardData.setData('text/plain', text.value.slice(start, end));
        if (event.type === 'cut' && !props.disabled && !busy.value && !composition) applyEdit(start, end, '');
    }

    function getMentions() {
        const leading = text.value.length - text.value.trimStart().length;
        const trailing = text.value.trimEnd().length;
        const mentionSpans = hasContext() ? mentionRanges(parts).flatMap(({ start, part }) => (
            start >= leading && start + part.label.length <= trailing && (!part.all || canMentionAll.value)
                ? [{ start: start - leading, length: part.label.length, userId: part.userId, all: part.all }]
                : []
        )) : [];
        return {
            mentionUserIds: [...new Set(mentionSpans.filter((span) => !span.all).map((span) => span.userId))],
            mentionAll: mentionSpans.some((span) => span.all),
            mentionSpans,
        };
    }

    return {
        isGroup, trigger, activeIndex, status, options, listRef, closePicker, clearDraft, refreshPicker, openPicker,
        onBeforeInput, onInput, startComposition, endComposition, replaceText, focusAt, selectOption, pasteText, onClipboard,
        onPickerKeydown, onEditorKeydown, getMentions,
    };
}
