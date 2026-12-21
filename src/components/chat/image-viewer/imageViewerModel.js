// @ts-check
// 图片预览数据边界：把消息数组整理成只读视图快照，保留原索引并丢弃空地址。
// key 只含点击序号与原始下标，撤回一条消息不影响同地址的另一张图片；快照不携带资源地址。

/**
 * @typedef {Object} ViewerImage
 * @property {string} key 稳定的列表渲染 key
 * @property {string} imageDescription 图片描述，同时作为可访问名称
 * @property {number} sourceIndex 传入集合中的原始位置
 * @property {number} width 数据源提供的原图宽度；未知时为 0
 * @property {number} height 数据源提供的原图高度；未知时为 0
 * @property {number} fileSize 原图字节数；未知时为 0
 * @property {number} timestamp 发送时间毫秒时间戳；未知时为 0
 */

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
 * @param {number} sequence
 * @returns {ViewerImage[]}
 */
export function normalizeViewerImages(source, sequence) {
    if (!Array.isArray(source)) return [];

    /** @type {ViewerImage[]} */
    const images = [];

    source.forEach((item, sourceIndex) => {
        if (!item || typeof item !== 'object') return;
        const message = /** @type {Record<string, unknown>} */ (item);
        const imageUrl = typeof message.imageUrl === 'string' ? message.imageUrl.trim() : '';
        if (!imageUrl) return;

        const rawWidth = readPositiveNumber(message.imageWidth ?? message.width);
        const rawHeight = readPositiveNumber(message.imageHeight ?? message.height);
        const hasDimensions = rawWidth > 0 && rawHeight > 0;

        images.push({
            key: `${sequence}:${sourceIndex}`,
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
