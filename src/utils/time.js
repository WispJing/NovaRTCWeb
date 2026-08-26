// 时间格式化
// 后端时间统一 UTC ISO 字符串（如 2026-08-26T05:45:45.620Z）

function pad(n) {
    return n < 10 ? `0${n}` : `${n}`;
}

export function formatTime(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDate(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function isSameDay(a, b) {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

// 会话列表时间：今天显示时分，昨天显示「昨天」，今年内显示月-日，更早显示年-月-日
export function formatChatTime(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';

    const now = new Date();
    if (isSameDay(date, now)) {
        return formatTime(date);
    }

    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    if (isSameDay(date, yesterday)) {
        return '昨天';
    }

    if (date.getFullYear() === now.getFullYear()) {
        return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// 消息气泡上方分组时间：跨 5 分钟以上才显示（由调用方判断），格式同会话列表
export function formatMessageTime(value) {
    return formatChatTime(value);
}
