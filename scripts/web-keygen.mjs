// 在仓库外的受控目录生成一次性发布密钥对，只向控制台输出可公开的配置。
import { generateKeyPairSync } from 'node:crypto';
import { realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

async function main() {
    const dir = process.argv[2];
    if (!dir || !path.isAbsolute(dir) || process.argv.length !== 3) {
        throw new Error('用法：yarn web:keygen <已存在且仅签名账户可访问的仓库外目录绝对路径>');
    }
    const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
    const target = await realpath(dir);
    const relative = path.relative(root, target);
    if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`)) {
        throw new Error('禁止在前端仓库内生成私钥');
    }
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
    // Windows 继承目录 ACL；独占创建，避免误覆盖已部署公钥对应的私钥。
    await writeFile(path.join(target, 'web-release.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }), {
        mode: 0o600, flag: 'wx',
    });
    console.log('私钥已保存到指定目录的 web-release.pem，请安全备份。将下一行复制到 .env.tauri：');
    console.log(`NOVARTC_WEB_UPDATE_PUBLIC_KEY=${raw.toString('base64')}`);
}

main().catch((error) => {
    console.error(error.code === 'EEXIST' ? 'web-release.pem 已存在，拒绝覆盖。' : error.message);
    process.exitCode = 1;
});
