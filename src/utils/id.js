// 消息 ID 生成：优先原生 crypto.randomUUID，降级到时间戳+随机数

export function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random()
        .toString(36)
        .slice(2, 10)}`;
}
