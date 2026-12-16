// 生成和签名共用路径规则，避免私钥进入前端静态资源或发布目录。
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function resolveKeyPath(input) {
    const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
    const target = await realpath(input);
    const relative = path.relative(root, target);
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith(`..${path.sep}`)) return target;
    if (relative !== 'protected' && !relative.startsWith(`protected${path.sep}`)) {
        throw new Error('请使用前端仓库的 protected 目录或仓库外的受控目录');
    }
    return target;
}
