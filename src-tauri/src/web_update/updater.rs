//! 在独立阻塞任务中检查与下载，不使用业务 HTTP 客户端，不发送凭证，不跟随重定向。
use super::{manifest::MAX_MANIFEST, rollback::Session, verify, Release};
use anyhow::{ensure, Context, Result};
use reqwest::{blocking::{Client, Response}, header::CACHE_CONTROL, redirect, StatusCode};
use std::{fs::File, io::{Read, Write}, time::{Duration, Instant}};

#[derive(Debug)]
pub struct Network;

impl std::fmt::Display for Network {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("update service unavailable")
    }
}

fn get(client: &Client, url: &str, timeout: Duration) -> Result<Response> {
    let response = client.get(url).header(CACHE_CONTROL, "no-cache").timeout(timeout)
        .send().context(Network)?;
    let status = response.status();
    if status.is_server_error() || status == StatusCode::REQUEST_TIMEOUT || status == StatusCode::TOO_MANY_REQUESTS {
        return Err(anyhow::Error::msg(Network));
    }
    ensure!(status == StatusCode::OK, "unexpected response status {status}");
    Ok(response)
}

fn download(mut response: Response, mut dest: impl Write, limit: u64, deadline: Instant) -> Result<u64> {
    let mut buffer = [0; 64 * 1024];
    let mut received = 0;
    loop {
        let size = response.read(&mut buffer).context(Network)?;
        if Instant::now() > deadline {
            return Err(anyhow::Error::msg(Network));
        }
        if size == 0 {
            return Ok(received);
        }
        received += size as u64;
        ensure!(received <= limit, "download too large");
        dest.write_all(&buffer[..size])?;
    }
}

pub fn check(session: &Session) -> Result<()> {
    let _request = session.checking.try_lock().map_err(|_| anyhow::anyhow!("update already running"))?;
    let highest = session.accept_after()?;
    let builder = Client::builder().redirect(redirect::Policy::none());
    let builder = if session.source.base.scheme() == "http" {
        builder.no_proxy()
    } else {
        builder.https_only(true)
    };
    let client = builder.connect_timeout(Duration::from_secs(5)).build()?;
    let mut envelope = Vec::new();
    let timeout = Duration::from_secs(12);
    let deadline = Instant::now() + timeout;
    let latest = session.source.base.join("latest.json")?;
    download(get(&client, latest.as_str(), timeout)?, &mut envelope, MAX_MANIFEST, deadline)?;
    let manifest = session.source.verify(&envelope)?;
    if manifest.release_id <= highest {
        return Ok(());
    }

    let staging = tempfile::Builder::new().prefix("download-").tempdir_in(session.root.join("staging"))?;
    let timeout = Duration::from_secs(120);
    let deadline = Instant::now() + timeout;
    let response = get(&client, &manifest.url, timeout)?;
    ensure!(response.content_length().is_none_or(|len| len == manifest.size), "unexpected ZIP length");
    {
        let mut zip = File::create_new(staging.path().join("web.zip"))?;
        let received = download(response, &mut zip, manifest.size, deadline)?;
        ensure!(received == manifest.size, "incomplete ZIP");
        zip.sync_all()?;
        let mut file = File::create_new(staging.path().join("manifest.json"))?;
        file.write_all(&envelope)?;
        file.sync_all()?;
    }
    // 在进入 pending 前也做完整解压校验，启动时会从磁盘重新验签、核对摘要和清点文件。
    verify::unpack(staging.path(), &manifest)?;
    session.stage(staging.path(), Release::from(manifest))
}
