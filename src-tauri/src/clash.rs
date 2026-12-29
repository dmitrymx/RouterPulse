use crate::config::RouterConfig;
use futures::stream::{self, StreamExt};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProxyGroup {
    pub name: String,
    pub group_type: String,
    pub now: String,
    pub all: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProxyNode {
    pub name: String,
    pub proxy_type: String,
    pub delay: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProxiesResponse {
    pub groups: Vec<ProxyGroup>,
    pub nodes: HashMap<String, ProxyNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActiveConnection {
    pub id: String,
    pub source_ip: String,
    pub host: String,
    pub dst_port: String,
    pub src_port: String,
    pub dst_ip: String,
    pub network: String,
    pub chains: Vec<String>,
    pub upload: u64,
    pub download: u64,
    pub service: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionsSnapshot {
    pub upload_total: u64,
    pub download_total: u64,
    pub connections: Vec<ActiveConnection>,
}

fn build_client() -> Result<Client, String> {
    Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|e| e.to_string())
}

fn base_url(cfg: &RouterConfig) -> String {
    format!("http://{}:{}", cfg.host.trim(), cfg.clash_port)
}

fn apply_auth(req: reqwest::RequestBuilder, cfg: &RouterConfig) -> reqwest::RequestBuilder {
    if cfg.clash_secret.trim().is_empty() {
        req
    } else {
        req.bearer_auth(cfg.clash_secret.trim())
    }
}

pub async fn get_version(cfg: &RouterConfig) -> Result<String, String> {
    let client = build_client()?;
    let url = format!("{}/version", base_url(cfg));
    let resp = apply_auth(client.get(url), cfg)
        .send()
        .await
        .map_err(|e| format!("Clash API недоступен: {e}"))?;
    let val: Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(val
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("sing-box")
        .to_string())
}

pub async fn get_proxies(cfg: &RouterConfig) -> Result<ProxiesResponse, String> {
    let client = build_client()?;
    let url = format!("{}/proxies", base_url(cfg));
    let resp = apply_auth(client.get(url), cfg)
        .send()
        .await
        .map_err(|e| format!("Ошибка Clash API /proxies: {e}"))?;
    let val: Value = resp.json().await.map_err(|e| e.to_string())?;

    let proxies_obj = val
        .get("proxies")
        .and_then(|v| v.as_object())
        .ok_or("Пустой ответ /proxies")?;

    let mut groups = Vec::new();
    let mut nodes = HashMap::new();

    for (name, item) in proxies_obj {
        let ptype = item
            .get("type")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown")
            .to_string();

        let delay = item
            .get("history")
            .and_then(|h| h.as_array())
            .and_then(|arr| arr.last())
            .and_then(|last| last.get("delay"))
            .and_then(|d| d.as_u64())
            .filter(|&d| d > 0);

        if let Some(all_arr) = item.get("all").and_then(|a| a.as_array()) {
            let all: Vec<String> = all_arr
                .iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect();
            let now = item
                .get("now")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            groups.push(ProxyGroup {
                name: name.clone(),
                group_type: ptype.clone(),
                now,
                all,
            });
        }

        nodes.insert(
            name.clone(),
            ProxyNode {
                name: name.clone(),
                proxy_type: ptype,
                delay,
            },
        );
    }

    groups.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(ProxiesResponse { groups, nodes })
}

pub async fn select_proxy(cfg: &RouterConfig, group: &str, proxy: &str) -> Result<(), String> {
    let client = build_client()?;
    let url = format!("{}/proxies/{}", base_url(cfg), urlencoding::encode(group));
    let body = serde_json::json!({ "name": proxy });
    let resp = apply_auth(client.put(url).json(&body), cfg)
        .send()
        .await
        .map_err(|e| format!("Ошибка переключения сервера: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Clash API вернул статус {}", resp.status()));
    }
    Ok(())
}

pub async fn ping_proxies(
    cfg: &RouterConfig,
    names: Vec<String>,
) -> Result<HashMap<String, Option<u64>>, String> {
    let client = Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_millis(3800))
        .build()
        .map_err(|e| e.to_string())?;
    let base = base_url(cfg);
    let secret = cfg.clash_secret.trim().to_string();

    let results: Vec<(String, Option<u64>)> = stream::iter(names)
        .map(|name| {
            let client = client.clone();
            let base = base.clone();
            let secret = secret.clone();
            async move {
                let url = format!(
                    "{}/proxies/{}/delay?timeout=3000&url=http://www.gstatic.com/generate_204",
                    base,
                    urlencoding::encode(&name)
                );
                let mut req = client.get(url);
                if !secret.is_empty() {
                    req = req.bearer_auth(&secret);
                }
                let delay = match req.send().await {
                    Ok(r) if r.status().is_success() => r
                        .json::<Value>()
                        .await
                        .ok()
                        .and_then(|v| v.get("delay").and_then(|d| d.as_u64()))
                        .filter(|&d| d > 0),
                    _ => None,
                };
                (name, delay)
            }
        })
        .buffer_unordered(16)
        .collect()
        .await;

    Ok(results.into_iter().collect())
}

pub async fn close_connection(cfg: &RouterConfig, id: &str) -> Result<(), String> {
    let client = build_client()?;
    let url = format!("{}/connections/{}", base_url(cfg), urlencoding::encode(id));
    let resp = apply_auth(client.delete(url), cfg)
        .send()
        .await
        .map_err(|e| format!("Ошибка закрытия соединения: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Clash API вернул статус {}", resp.status()));
    }
    Ok(())
}

pub async fn close_all_connections(cfg: &RouterConfig) -> Result<(), String> {
    let client = build_client()?;
    let url = format!("{}/connections", base_url(cfg));
    let resp = apply_auth(client.delete(url), cfg)
        .send()
        .await
        .map_err(|e| format!("Ошибка очистки соединений: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Clash API вернул статус {}", resp.status()));
    }
    Ok(())
}

fn detect_service(host: &str) -> String {
    let h = host.to_lowercase();
    if h.contains("youtube") || h.contains("googlevideo") || h.contains("ytimg") {
        "YouTube".into()
    } else if h.contains("discord") {
        "Discord".into()
    } else if h.contains("telegram") || h.contains("t.me") || h.contains("tg.dev") {
        "Telegram".into()
    } else if h.contains("steam") || h.contains("valvesoftware") {
        "Steam".into()
    } else if h.contains("twitch") || h.contains("ttvnw") {
        "Twitch".into()
    } else if h.contains("instagram") || h.contains("cdninstagram") {
        "Instagram".into()
    } else if h.contains("tiktok") || h.contains("byteoversea") {
        "TikTok".into()
    } else if h.contains("netflix") || h.contains("nflx") {
        "Netflix".into()
    } else if h.contains("spotify") {
        "Spotify".into()
    } else if h.contains("github") {
        "GitHub".into()
    } else if h.contains("openai") || h.contains("chatgpt") {
        "ChatGPT".into()
    } else if h.contains("anthropic") || h.contains("claude") {
        "Claude".into()
    } else if h.contains("cursor.sh") || h.contains("cursor.com") {
        "Cursor".into()
    } else if h.contains("epicgames") || h.contains("unrealengine") {
        "Epic Games".into()
    } else if h.contains("riotgames") || h.contains("valorant") {
        "Riot Games".into()
    } else if h.contains("battle.net") || h.contains("blizzard") {
        "Battle.net".into()
    } else if h.contains("playstation") || h.contains("sonyentertainment") {
        "PlayStation".into()
    } else if h.contains("xbox") {
        "Xbox".into()
    } else if h.contains("vk.com") || h.contains("vkuser") || h.contains("userapi") {
        "VK".into()
    } else if h.contains("yandex") || h.contains("ya.ru") {
        "Яндекс".into()
    } else if h.contains("apple") || h.contains("icloud") {
        "Apple".into()
    } else if h.contains("google") || h.contains("gstatic") || h.contains("googleapis") {
        "Google".into()
    } else if h.contains("microsoft") || h.contains("windows") {
        "Microsoft".into()
    } else if h.contains("cloudflare") {
        "Cloudflare".into()
    } else {
        String::new()
    }
}

pub async fn get_connections(cfg: &RouterConfig) -> Result<ConnectionsSnapshot, String> {
    let client = build_client()?;
    let url = format!("{}/connections", base_url(cfg));
    let resp = apply_auth(client.get(url), cfg)
        .send()
        .await
        .map_err(|e| format!("Ошибка Clash API /connections: {e}"))?;
    let val: Value = resp.json().await.map_err(|e| e.to_string())?;

    if !matches!(val.get("connections"), Some(Value::Array(_) | Value::Null)) { return Err("Нет данных /connections".into()); }
    let upload_total = val.get("uploadTotal").and_then(|v| v.as_u64()).unwrap_or(0);
    let download_total = val
        .get("downloadTotal")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);

    let mut connections = Vec::new();
    if let Some(arr) = val.get("connections").and_then(|v| v.as_array()) {
        for item in arr {
            let meta = item.get("metadata");
            let source_ip = meta
                .and_then(|m| m.get("sourceIP"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let host = meta
                .and_then(|m| m.get("host"))
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .or_else(|| {
                    meta.and_then(|m| m.get("destinationIP"))
                        .and_then(|v| v.as_str())
                })
                .unwrap_or("")
                .to_string();
            let dst_port = meta
                .and_then(|m| m.get("destinationPort"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let network = meta
                .and_then(|m| m.get("network"))
                .and_then(|v| v.as_str())
                .unwrap_or("tcp")
                .to_string();
            let chains: Vec<String> = item
                .get("chains")
                .and_then(|c| c.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();

            let service = detect_service(&host);
            connections.push(ActiveConnection {
                id: item
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                source_ip,
                host,
                dst_port,
                src_port: meta.and_then(|m| m.get("sourcePort")).map(|v| v.to_string().trim_matches('"').to_owned()).unwrap_or_default(),
                dst_ip: meta.and_then(|m| m.get("destinationIP")).and_then(Value::as_str).unwrap_or_default().into(),
                network,
                chains,
                upload: item.get("upload").and_then(|v| v.as_u64()).unwrap_or(0),
                download: item.get("download").and_then(|v| v.as_u64()).unwrap_or(0),
                service,
            });
        }
    }

    Ok(ConnectionsSnapshot {
        upload_total,
        download_total,
        connections,
    })
}
