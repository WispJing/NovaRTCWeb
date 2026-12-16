//! 发布源和 Ed25519 公钥只在编译壳时配置。网络与本地缓存走相同的验签和兼容性检查。
use anyhow::{ensure, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use ed25519_dalek::{Signature, VerifyingKey};
use semver::Version;
use serde::Deserialize;
use tauri::Url;

pub const MAX_MANIFEST: u64 = 64 * 1024;
const MAX_ZIP: u64 = 32 * 1024 * 1024;

pub struct Source {
    pub base: Url,
    pub app_id: String,
    key: VerifyingKey,
    shell: Version,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Envelope {
    key_id: String,
    payload: String,
    signature: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    schema_version: u32,
    app_id: String,
    platform: String,
    channel: String,
    pub release_id: u64,
    pub web_version: String,
    #[serde(default)]
    pub description: String,
    min_shell_version: String,
    max_shell_version_exclusive: String,
    pub url: String,
    pub size: u64,
    pub sha256: String,
}

impl Source {
    pub fn configured(app_id: &str, shell: Version) -> Result<Option<Self>> {
        let base = option_env!("NOVARTC_WEB_UPDATE_BASE_URL").unwrap_or_default();
        let key = option_env!("NOVARTC_WEB_UPDATE_PUBLIC_KEY").unwrap_or_default();
        if base.is_empty() && key.is_empty() {
            return Ok(None);
        }
        let url = Url::parse(base)?;
        // 只在编译时固定的私网 IPv4 上允许明文传输，不对域名解析结果放宽限制。
        let lan = url.scheme() == "http" && url.host_str()
            .and_then(|host| host.parse::<std::net::Ipv4Addr>().ok())
            .is_some_and(|ip| ip.is_private());
        ensure!((url.scheme() == "https" || lan) && url.host_str().is_some() && url.as_str() == base
            && url.username().is_empty() && url.password().is_none() && url.query().is_none()
            && url.fragment().is_none() && url.path().ends_with("/windows/stable/"), "invalid update base");
        let bytes: [u8; 32] = STANDARD.decode(key)?.try_into().ok().context("invalid public key length")?;
        let key = VerifyingKey::from_bytes(&bytes)?;
        ensure!(!key.is_weak(), "weak public key");
        Ok(Some(Self { base: url, app_id: app_id.to_owned(), key, shell }))
    }

    pub fn verify(&self, bytes: &[u8]) -> Result<Manifest> {
        ensure!(bytes.len() as u64 <= MAX_MANIFEST, "manifest too large");
        let envelope: Envelope = serde_json::from_slice(bytes)?;
        ensure!(envelope.key_id == "web-release-01", "unknown signing key");
        let raw = STANDARD.decode(envelope.payload)?;
        let signature = Signature::from_slice(&STANDARD.decode(envelope.signature)?)?;
        self.key.verify_strict(&raw, &signature)?;

        // 验签对象是原始字节，不能先解析、重排字段或按网页提供的参数选择渠道。
        let mut data: Manifest = serde_json::from_slice(&raw)?;
        ensure!(data.schema_version == 1 && data.app_id == self.app_id
            && data.platform == "windows" && data.channel == "stable", "wrong release target");
        ensure!((1..=9_007_199_254_740_991).contains(&data.release_id), "invalid release id");
        Version::parse(&data.web_version)?;
        let min = Version::parse(&data.min_shell_version)?;
        let max = Version::parse(&data.max_shell_version_exclusive)?;
        ensure!(!self.shell.cmp_precedence(&min).is_lt() && self.shell.cmp_precedence(&max).is_lt(),
            "incompatible shell version");
        // 新清单签固定相对路径，旧清单仅接受完全匹配的绝对地址。请求永远使用壳内置源。
        let path = format!("releases/{}/web.zip", data.release_id);
        let absolute = format!("{}{path}", self.base);
        ensure!(data.url == path || data.url == absolute, "wrong release URL");
        data.url = absolute;
        ensure!((1..=MAX_ZIP).contains(&data.size) && data.sha256.len() == 64
            && data.sha256.bytes().all(|b| b.is_ascii_hexdigit()), "invalid ZIP metadata");
        Ok(data)
    }
}
