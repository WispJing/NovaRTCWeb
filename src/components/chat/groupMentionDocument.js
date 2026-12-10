// 群聊输入文档：普通文本和 picker 创建的原子节点共用 JS UTF-16 偏移；自动空格属于节点，但不计入提及长度。
const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'BLOCKQUOTE']);

export function partText(part) {
    return typeof part === 'string' ? part : `${part.label} `;
}

export function mentionRanges(parts) {
    let offset = 0;
    return parts.flatMap((part) => {
        const start = offset;
        offset += partText(part).length;
        return typeof part === 'string' ? [] : [{ start, end: offset, part }];
    });
}

export function normalizeMentionRange(parts, start, end) {
    for (const atom of mentionRanges(parts)) {
        if (start === end && start > atom.start && start < atom.end) {
            const edge = start - atom.start < atom.end - start ? atom.start : atom.end;
            return { start: edge, end: edge };
        }
        if (start > atom.start && start < atom.end) start = atom.start;
        if (end > atom.start && end < atom.end) end = atom.end;
    }
    return { start, end };
}

function sliceParts(parts, start, end) {
    let offset = 0;
    return parts.flatMap((part) => {
        const from = offset;
        offset += partText(part).length;
        if (end <= from || start >= offset) return [];
        return [typeof part === 'string' ? part.slice(Math.max(0, start - from), end - from) : part];
    });
}

function append(parts, part) {
    if (typeof part === 'string' && typeof parts.at(-1) === 'string') parts[parts.length - 1] += part;
    else if (part) parts.push(part);
}

export function replaceMentionRange(parts, start, end, replacement) {
    const result = sliceParts(parts, 0, start);
    append(result, replacement);
    for (const part of sliceParts(parts, end, Infinity)) append(result, part);
    return result;
}

export function createMentionDocument() {
    // 不从类名、节点属性或 HTML 还原身份；只有本编辑器亲自建的节点才是提及。
    const atoms = new WeakMap();
    const placeholders = new WeakSet();

    function read(root) {
        const parts = [];
        const points = new WeakMap();
        let length = 0;
        let last = '';

        function add(part) {
            const value = partText(part);
            append(parts, part);
            length += value.length;
            if (value) last = value.at(-1);
        }

        function visit(node) {
            const atom = atoms.get(node);
            if (atom) {
                const start = length;
                add(atom);
                points.set(node, { start, end: length, atom });
            } else if (node.nodeType === Node.TEXT_NODE) {
                points.set(node, { start: length });
                add(node.data);
            } else if (node.nodeName === 'BR') {
                points.set(node, { start: length });
                if (!placeholders.has(node) && node.nextSibling) add('\n');
            } else {
                const offsets = [length];
                for (const child of node.childNodes) {
                    const block = BLOCK_TAGS.has(child.nodeName);
                    const afterBlock = BLOCK_TAGS.has(child.previousSibling?.nodeName);
                    if ((block || afterBlock) && length && last !== '\n') add('\n');
                    visit(child);
                    offsets.push(length);
                }
                points.set(node, { offsets });
            }
        }
        visit(root);

        function offsetOf(node, offset) {
            for (let parent = node; parent; parent = parent.parentNode) {
                const point = points.get(parent);
                if (!point) continue;
                if (point.atom) {
                    const prefix = root.ownerDocument.createRange();
                    prefix.setStart(parent, 0);
                    prefix.setEnd(node, offset);
                    return Math.min(point.end, point.start + prefix.toString().length);
                }
                if (parent !== node) return null;
                return point.offsets ? point.offsets[offset] ?? length : point.start + offset;
            }
            return null;
        }

        return { parts, offsetOf };
    }

    function render(root, parts) {
        const doc = root.ownerDocument;
        const fragment = doc.createDocumentFragment();
        for (const part of parts) {
            if (typeof part === 'string') {
                fragment.append(doc.createTextNode(part));
            } else {
                const atom = doc.createElement('span');
                atom.className = 'chat-editor__mention-atom';
                atom.contentEditable = 'false';
                const label = doc.createElement('span');
                label.className = 'chat-editor__mention-label';
                label.textContent = part.label;
                atom.append(label, doc.createTextNode(' '));
                atoms.set(atom, part);
                fragment.append(atom);
            }
        }
        const tail = parts.at(-1);
        // 行尾/节点后的空编辑位置需要 BR；它不是发送内容的一部分。
        if (!tail || typeof tail !== 'string' || tail.endsWith('\n')) {
            const placeholder = doc.createElement('br');
            placeholders.add(placeholder);
            fragment.append(placeholder);
        }
        root.replaceChildren(fragment);
    }

    function moveCaret(root, offset) {
        const doc = root.ownerDocument;
        const range = doc.createRange();
        for (const [index, child] of Array.from(root.childNodes).entries()) {
            if (child.nodeType === Node.TEXT_NODE && offset <= child.length) {
                range.setStart(child, offset);
                break;
            }
            const atom = atoms.get(child);
            const length = atom ? partText(atom).length : child.length || 0;
            if (offset <= length || index === root.childNodes.length - 1) {
                range.setStart(root, index + (offset > 0 ? 1 : 0));
                break;
            }
            offset -= length;
        }
        if (!root.hasChildNodes()) range.setStart(root, 0);
        range.collapse(true);
        const selection = doc.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
    }

    return { read, render, moveCaret };
}
