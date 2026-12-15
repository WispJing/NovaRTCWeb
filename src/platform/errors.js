// 平台操作使用稳定的错误类别；原始异常供排查，不需要业务层解析插件或操作系统文案。
export class PlatformError extends Error {
    constructor(code, message, cause) {
        super(message);
        this.name = 'PlatformError';
        this.code = code;
        this.cause = cause;
    }
}

export function platformError(cause, fallbackCode = 'UNAVAILABLE') {
    if (cause instanceof PlatformError) return cause;
    const message = cause?.message || String(cause || '平台操作失败');
    let code = fallbackCode;
    if (cause?.name === 'NotAllowedError' || cause?.name === 'SecurityError'
        || /not allowed|permission denied|access denied|\bacl\b|权限不足/i.test(message)) {
        code = 'PERMISSION_DENIED';
    } else if (cause?.name === 'NotSupportedError' || /command .*not found|not supported/i.test(message)) {
        code = 'UNSUPPORTED';
    } else if (/already (active|recording)|\bbusy\b/i.test(message)) {
        code = 'BUSY';
    }
    return new PlatformError(code, message, cause);
}
