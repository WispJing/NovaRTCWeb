//! 只从这次进程选中的内存表取资源。Tauri 协议层保留原 URL、CSP 响应头及 IPC 来源。
use std::{borrow::Cow, collections::HashMap};
use tauri::{http, utils::assets::{AssetKey, AssetsIter, CspHash}, Assets, Wry};

pub struct WebAssets(pub HashMap<String, Vec<u8>>);

impl Assets<Wry> for WebAssets {
    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        // 协议层已剥离查询参数并解码路径，不能再次解码或拼接本地文件名。
        self.0.get(key.as_ref()).map(|bytes| Cow::Borrowed(bytes.as_slice()))
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        Box::new(self.0.iter().map(|(key, bytes)| {
            (Cow::Borrowed(key.as_str()), Cow::Borrowed(bytes.as_slice()))
        }))
    }

    fn csp_hashes(&self, _: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        // Vite 入口只加载同源外部脚本；不继承其他版本的内联代码授权。
        Box::new(std::iter::empty())
    }
}

pub fn cache_policy(_: http::Request<Vec<u8>>, response: &mut http::Response<Cow<'static, [u8]>>) {
    // WebView2 使用相同来源，入口及 public 下无哈希的文件也不能跨版本复用。
    response.headers_mut().insert(http::header::CACHE_CONTROL, http::HeaderValue::from_static("no-store"));
}
