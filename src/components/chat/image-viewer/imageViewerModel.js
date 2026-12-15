// @ts-check
// 图片预览数据边界：把消息数组整理成只读视图快照，保留原索引并丢弃空地址。
// 不修改父组件数据；key 基于 URL 与重复顺序生成，列表增删时同一图片仍可保持 DOM 与预览状态。

/**
 * @typedef {Object} ViewerImage
 * @property {string} key 稳定的列表渲染 key
 * @property {string} imageUrl 可直接加载的图片地址
 * @property {string} imageDescription 图片描述，同时作为可访问名称
 * @property {number} sourceIndex 传入集合中的原始位置
 * @property {number} width 数据源提供的原图宽度；未知时为 0
 * @property {number} height 数据源提供的原图高度；未知时为 0
 * @property {number} fileSize 原图字节数；未知时为 0
 * @property {number} timestamp 发送时间毫秒时间戳；未知时为 0
 */

/**
 * @param {string} value
 * @returns {string}
 */
function hashString(value) {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function readPositiveNumber(value) {
    if (typeof value !== 'number' && typeof value !== 'string') return 0;
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function readTimestamp(value) {
    const number = readPositiveNumber(value);
    if (number) return number;
    if (typeof value !== 'string' || !value.trim()) return 0;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * 生成预览快照。兼容消息对象（imageUrl/imageDescription/timestamp）和带尺寸元数据的对象。
 * @param {unknown} source
 * @returns {ViewerImage[]}
 */
export function normalizeViewerImages(source) {
    if (!Array.isArray(source)) return [];

    /** @type {Map<string, number>} */
    const occurrences = new Map();
    /** @type {ViewerImage[]} */
    const images = [];

    source.forEach((item, sourceIndex) => {
        if (!item || typeof item !== 'object') return;
        const message = /** @type {Record<string, unknown>} */ (item);
        const imageUrl = typeof message.imageUrl === 'string' ? message.imageUrl.trim() : '';
        if (!imageUrl) return;

        const occurrence = (occurrences.get(imageUrl) || 0) + 1;
        occurrences.set(imageUrl, occurrence);

        const rawWidth = readPositiveNumber(message.imageWidth ?? message.width);
        const rawHeight = readPositiveNumber(message.imageHeight ?? message.height);
        const hasDimensions = rawWidth > 0 && rawHeight > 0;

        images.push({
            key: `viewer-${hashString(imageUrl)}-${occurrence}`,
            imageUrl,
            imageDescription: typeof message.imageDescription === 'string'
                ? message.imageDescription.trim()
                : '',
            sourceIndex,
            width: hasDimensions ? rawWidth : 0,
            height: hasDimensions ? rawHeight : 0,
            fileSize: readPositiveNumber(message.fileSize),
            timestamp: readTimestamp(message.timestamp),
        });
    });

    return images;
}
