//! 本地和下载包都只解开已经核对摘要的同一份 ZIP 字节，绝不从散文件目录执行脚本。
use super::{assets::WebAssets, manifest::{Manifest, Source, MAX_MANIFEST}, Release};
use anyhow::{ensure, Result};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{collections::{HashMap, HashSet}, fs::File, io::{Cursor, Read}, path::Path};
use unicode_normalization::UnicodeNormalization;
use zip::ZipArchive;

const MAX_FILE: u64 = 16 * 1024 * 1024;
const MAX_TOTAL: u64 = 64 * 1024 * 1024;

#[derive(Deserialize)]
struct Inventory {
    #[serde(flatten)]
    version: Release,
    files: Vec<String>,
}

pub fn read_limited(reader: impl Read, limit: u64) -> Result<Vec<u8>> {
    let mut bytes = Vec::new();
    reader.take(limit + 1).read_to_end(&mut bytes)?;
    ensure!(bytes.len() as u64 <= limit, "size limit exceeded");
    Ok(bytes)
}

pub fn load(source: &Source, dir: &Path, id: u64) -> Result<(Release, WebAssets)> {
    let envelope = read_limited(File::open(dir.join("manifest.json"))?, MAX_MANIFEST)?;
    let manifest = source.verify(&envelope)?;
    ensure!(manifest.release_id == id, "release directory mismatch");
    let assets = unpack(dir, &manifest)?;
    Ok((Release::from(manifest), assets))
}

pub fn unpack(dir: &Path, manifest: &Manifest) -> Result<WebAssets> {
    let bytes = read_limited(File::open(dir.join("web.zip"))?, manifest.size)?;
    ensure!(bytes.len() as u64 == manifest.size, "invalid ZIP length");
    let digest: String = Sha256::digest(&bytes).iter().map(|byte| format!("{byte:02x}")).collect();
    ensure!(digest.eq_ignore_ascii_case(&manifest.sha256), "invalid ZIP digest");

    // 发布工具只写单卷、无注释的 ZIP32。zip 库按文件名建表会合并完全重名的项，
    // 因此还要与原始中央目录记录数比对，不能只看 ZipArchive::len()。
    ensure!(bytes.len() >= 22, "truncated ZIP");
    let end = &bytes[bytes.len() - 22..];
    let count = u16::from_le_bytes([end[10], end[11]]) as usize;
    ensure!(&end[..8] == b"PK\x05\x06\0\0\0\0" && end[8..10] == end[10..12]
        && end[20..] == [0, 0] && (2..=2048).contains(&count), "invalid ZIP directory");
    let mut zip = ZipArchive::new(Cursor::new(&bytes))?;
    ensure!(zip.len() == count && zip.offset() == 0 && !zip.has_overlapping_files()?, "invalid ZIP entries");
    let mut files = HashMap::with_capacity(count);
    let mut paths = HashSet::with_capacity(count);
    let mut total = 0;
    for index in 0..count {
        let file = zip.by_index(index)?;
        let name = file.name();
        let mode = file.unix_mode().unwrap_or(0) & 0o170000;
        ensure!(file.is_file() && matches!(mode, 0 | 0o100000) && file.name_raw() == name.as_bytes()
            && !name.contains(['\\', ':', '?', '#', '%']) && !name.chars().any(char::is_control)
            && name.split('/').all(|s| !s.is_empty() && !s.ends_with(['.', ' ']))
            && paths.insert(name.nfc().collect::<String>().to_lowercase()), "unsafe or duplicate ZIP path");
        let key = format!("/{name}");
        let size = file.size();
        ensure!(size <= MAX_FILE && size <= MAX_TOTAL - total, "expanded size limit exceeded");
        let data = read_limited(file, size)?;
        ensure!(data.len() as u64 == size, "truncated entry");
        total += size;
        files.insert(key, data);
    }
    ensure!(files.get("/index.html").is_some_and(|html| !html.is_empty())
        && files.contains_key("/web-version.json"), "missing entry or version");
    let inventory: Inventory = serde_json::from_slice(&files["/web-version.json"])?;
    let expected: HashSet<_> = inventory.files.iter().map(|path| format!("/{path}")).collect();
    ensure!(inventory.version.release_id == manifest.release_id && inventory.version.web_version == manifest.web_version
        && expected.len() == inventory.files.len() && expected.len() + 1 == count
        && !expected.contains("/web-version.json") && expected.iter().all(|key| files.contains_key(key)),
        "release inventory mismatch");
    Ok(WebAssets(files))
}
