//! 仅在 Windows 原生层解封账号密钥。DPAPI 使用当前 Windows 用户，不启用机器范围保护。
use super::StoreResult;
use ring::{
    aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM},
    rand::{SecureRandom, SystemRandom},
};
use std::{io, ptr::{null, null_mut}, slice};
use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB},
};
use zeroize::{Zeroize, Zeroizing};

const MAGIC: &[u8; 8] = b"NRTCMED\x01";
const HEADER: usize = MAGIC.len() + 12;
pub(super) const OVERHEAD: usize = HEADER + 16;

fn dpapi(owner: &str, input: &mut [u8], protect: bool) -> StoreResult<Zeroizing<Vec<u8>>> {
    let mut context = format!("NovaRTC/media/v1:{owner}").into_bytes();
    let entropy = CRYPT_INTEGER_BLOB { cbData: context.len().try_into()?, pbData: context.as_mut_ptr() };
    let data = CRYPT_INTEGER_BLOB { cbData: input.len().try_into()?, pbData: input.as_mut_ptr() };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // 两个输入缓冲区在同步调用期间保持有效；不允许后台缓存操作弹出系统交互框。
    let ok = unsafe {
        if protect {
            CryptProtectData(&data, null(), &entropy, null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        } else {
            CryptUnprotectData(&data, null_mut(), &entropy, null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        }
    };
    if ok == 0 { return Err(io::Error::last_os_error().into()); }
    if output.pbData.is_null() { return Err("Empty DPAPI result".into()); }
    // 成功时缓冲区由 DPAPI 分配，复制后清零再用对应的 LocalFree 释放。
    unsafe {
        let bytes = slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
        let result = Zeroizing::new(bytes.to_vec());
        bytes.zeroize();
        LocalFree(output.pbData.cast());
        Ok(result)
    }
}

pub(super) struct Cipher(LessSafeKey);

impl Cipher {
    fn new(bytes: &[u8]) -> StoreResult<Self> {
        let key = UnboundKey::new(&AES_256_GCM, bytes).map_err(|_| "Invalid media key")?;
        Ok(Self(LessSafeKey::new(key)))
    }

    pub(super) fn generate(owner: &str) -> StoreResult<(Self, Zeroizing<Vec<u8>>)> {
        let mut key = Zeroizing::new([0u8; 32]);
        SystemRandom::new().fill(&mut key[..]).map_err(|_| "Media key generation failed")?;
        let wrapped = dpapi(owner, &mut key[..], true)?;
        Ok((Self::new(&key[..])?, wrapped))
    }

    pub(super) fn unlock(owner: &str, wrapped: &mut [u8]) -> StoreResult<Self> {
        if wrapped.is_empty() || wrapped.len() > 16384 { return Err("Invalid wrapped media key".into()); }
        let key = dpapi(owner, wrapped, false)?;
        Self::new(&key)
    }

    // cache_key 已包含账号和对象路径。把它与版本和 MIME 一起认证，禁止用另一条缓存替换正文。
    fn aad(key: &str, mime: &str) -> Aad<Vec<u8>> {
        Aad::from([MAGIC.as_slice(), key.as_bytes(), mime.as_bytes()].concat())
    }

    pub(super) fn seal(&self, key: &str, mime: &str, bytes: &[u8]) -> StoreResult<Vec<u8>> {
        let mut nonce = [0u8; 12];
        SystemRandom::new().fill(&mut nonce).map_err(|_| "Media nonce generation failed")?;
        let mut output = Vec::with_capacity(bytes.len() + OVERHEAD);
        output.extend_from_slice(MAGIC);
        output.extend_from_slice(&nonce);
        output.extend_from_slice(bytes);
        let tag = self.0.seal_in_place_separate_tag(Nonce::assume_unique_for_key(nonce),
            Self::aad(key, mime), &mut output[HEADER..]).map_err(|_| "Media encryption failed")?;
        output.extend_from_slice(tag.as_ref());
        Ok(output)
    }

    // 验证成功才把明文移到输入缓冲区开头。未知版本和认证失败都不能改用明文读取。
    pub(super) fn open(&self, key: &str, mime: &str, bytes: &mut [u8]) -> StoreResult<usize> {
        if bytes.len() <= OVERHEAD || !bytes.starts_with(MAGIC) { return Err("Invalid media format".into()); }
        let nonce = Nonce::assume_unique_for_key(bytes[MAGIC.len()..HEADER].try_into()?);
        let plain = self.0.open_within(nonce, Self::aad(key, mime), bytes, HEADER..)
            .map_err(|_| "Media authentication failed")?;
        Ok(plain.len())
    }
}
