mod clash;
mod config;
mod ssh;

use clash::{ConnectionsSnapshot, ProxiesResponse};
use config::RouterConfig;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::Command;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LanDevice {
    pub ip: String,
    pub mac: String,
    pub hostname: String,
    pub online: bool,
    pub wifi_signal: Option<i32>,
    pub blocked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AwgPeer {
    pub name: String,
    pub endpoint: String,
    pub allowed_ips: String,
    pub latest_handshake: u64,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServiceStatus {
    pub forkop: bool,
    pub sqm: bool,
    pub zapret: bool,
    pub awg0: bool,
    pub game_dscp: bool,
    pub game_dscp_port: String,
    pub game_dscp_ip: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortLink {
    pub name: String,
    pub up: bool,
    pub speed_mbps: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RouterStats {
    pub hostname: String,
    pub proxy_engine: String,
    pub uptime_secs: u64,
    pub load_1m: f64,
    pub cpu_temp_c: Option<f64>,
    pub mem_total_kb: u64,
    pub mem_avail_kb: u64,
    pub flash_used_pct: u8,
    pub wan_iface: String,
    pub wan_ip: String,
    pub wan_rx_bytes: u64,
    pub wan_tx_bytes: u64,
    pub services: ServiceStatus,
    pub ports: Vec<PortLink>,
    pub devices: Vec<LanDevice>,
    pub awg_peers: Vec<AwgPeer>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameFlow {
    pub src_ip: String,
    pub dst_ip: String,
    pub sport: u16,
    pub dport: u16,
    pub packets: u64,
    pub bytes: u64,
    pub country: String,
    pub city: String,
    pub org: String,
    pub game_hint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TopTalker {
    pub ip: String,
    pub bytes: u64,
    pub flows: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GamingSnapshot {
    pub flows: Vec<GameFlow>,
    pub top_talkers: Vec<TopTalker>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub download_url: Option<String>,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpeedtestResult {
    pub server_name: String,
    pub ping_ms: f64,
    pub loaded_ping_ms: f64,
    pub bufferbloat_ms: f64,
    pub bufferbloat_grade: String,
    pub download_mbps: f64,
    pub upload_mbps: f64,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JitterResult {
    pub target: String,
    pub sent: u32,
    pub received: u32,
    pub loss_pct: f64,
    pub min_ms: f64,
    pub avg_ms: f64,
    pub max_ms: f64,
    pub jitter_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ForkopSectionInfo {
    pub id: String,
    pub label: String,
    pub action: String,
    pub community_lists: Vec<String>,
    pub domains_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionTestResult {
    pub ssh_ok: bool,
    pub clash_ok: bool,
    pub router_hostname: String,
    pub clash_version: String,
    pub error: Option<String>,
}

#[tauri::command]
fn get_saved_config() -> Option<RouterConfig> {
    config::load_config()
}

#[tauri::command]
fn save_router_config(cfg: RouterConfig) -> Result<(), String> {
    config::save_config(&cfg)
}

#[cfg(target_os = "macos")]
fn macos_launch_agent_path() -> Result<std::path::PathBuf, String> {
    let home = dirs::home_dir().ok_or("Не удалось определить домашнюю директорию")?;
    Ok(home
        .join("Library")
        .join("LaunchAgents")
        .join("com.routerpulse.app.plist"))
}

#[cfg(target_os = "macos")]
fn xml_escape(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

#[tauri::command]
fn get_autostart() -> bool {
    #[cfg(target_os = "windows")]
    {
        let out = Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "RouterPulse",
            ])
            .output();
        matches!(out, Ok(o) if o.status.success())
    }
    #[cfg(target_os = "macos")]
    {
        macos_launch_agent_path()
            .map(|p| p.exists())
            .unwrap_or(false)
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        false
    }
}

#[tauri::command]
fn set_autostart(enable: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if enable {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let exe_str = format!("\"{}\"", exe.display());
            let status = Command::new("reg")
                .args([
                    "add",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "RouterPulse",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &exe_str,
                    "/f",
                ])
                .status()
                .map_err(|e| e.to_string())?;
            if !status.success() {
                return Err("Не удалось добавить в автозапуск".into());
            }
        } else {
            let _ = Command::new("reg")
                .args([
                    "delete",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "RouterPulse",
                    "/f",
                ])
                .status();
        }
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        let plist_path = macos_launch_agent_path()?;
        if enable {
            if let Some(parent) = plist_path.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let exe_escaped = xml_escape(&exe.display().to_string());
            let plist = format!(
                r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.routerpulse.app</string>
    <key>ProgramArguments</key>
    <array>
        <string>{exe_escaped}</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <false/>
</dict>
</plist>
"#
            );
            std::fs::write(&plist_path, plist).map_err(|e| e.to_string())?;
        } else if plist_path.exists() {
            std::fs::remove_file(&plist_path).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let _ = enable;
        Err("Автозапуск поддерживается только на Windows и macOS".into())
    }
}

#[tauri::command]
fn send_notification(title: String, body: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let script = "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run";
        Command::new("osascript")
            .args(["-e", script, "--", &title, &body])
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (title, body);
        Ok(())
    }
}

#[tauri::command]
async fn test_connection(cfg: RouterConfig) -> ConnectionTestResult {
    let ssh_res = ssh::exec_ssh(&cfg, "cat /proc/sys/kernel/hostname", 6).await;
    let clash_res = clash::get_version(&cfg).await;

    let (ssh_ok, router_hostname, ssh_err) = match ssh_res {
        Ok(h) => (true, h.trim().to_string(), None),
        Err(e) => (false, String::new(), Some(e)),
    };

    let (clash_ok, clash_version, clash_err) = match clash_res {
        Ok(v) => (true, v, None),
        Err(e) => (false, String::new(), Some(e)),
    };

    let error = match (ssh_err, clash_err) {
        (Some(a), Some(b)) => Some(format!("{a}; {b}")),
        (Some(a), None) => Some(a),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    };

    ConnectionTestResult {
        ssh_ok,
        clash_ok,
        router_hostname,
        clash_version,
        error,
    }
}

#[tauri::command]
async fn fetch_router_stats(cfg: RouterConfig) -> Result<RouterStats, String> {
    let cmd = r#"
echo "===HOST==="
cat /proc/sys/kernel/hostname 2>/dev/null
echo "===UPTIME==="
cat /proc/uptime 2>/dev/null
echo "===LOAD==="
cat /proc/loadavg 2>/dev/null
echo "===TEMP==="
cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null
echo "===MEM==="
grep -E '^(MemTotal|MemAvailable):' /proc/meminfo 2>/dev/null
echo "===FLASH==="
df -k /overlay 2>/dev/null | tail -n 1
echo "===WAN==="
WAN=$(ip route show default 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1); exit}}')
echo "IFACE:$WAN"
if [ -n "$WAN" ]; then
  WIP=$(ip -4 addr show dev "$WAN" 2>/dev/null | awk '/inet /{print $2; exit}' | cut -d/ -f1)
  echo "WANIP:$WIP"
  grep "^[[:space:]]*$WAN:" /proc/net/dev 2>/dev/null
fi
echo "===SVC==="
pgrep -f 'sing-box|mihomo' >/dev/null && echo "forkop=1" || echo "forkop=0"
tc qdisc show 2>/dev/null | grep -qiE 'cake|fq_codel' && [ "$(uci -q get sqm.@queue[0].enabled)" = "1" ] && echo "sqm=1" || echo "sqm=0"
pgrep -f 'nfqws|zapret' >/dev/null && echo "zapret=1" || echo "zapret=0"
ip link show awg0 >/dev/null 2>&1 && echo "awg0=1" || echo "awg0=0"
[ "$(uci -q get firewall.rp_game_dscp.enabled)" = "1" ] && echo "game_dscp=1" || echo "game_dscp=0"
echo "game_dscp_port=$(uci -q get firewall.rp_game_dscp.src_port)"
echo "game_dscp_ip=$(uci -q get firewall.rp_game_dscp.src_ip)"
echo "===ENGINE==="
if [ -x /usr/bin/forkop ]; then echo "forkop"
elif [ -x /usr/bin/podkop ]; then echo "podkop"
elif [ -f /etc/init.d/nikki ]; then echo "nikki"
elif [ -f /etc/init.d/mihomo ]; then echo "mihomo"
elif [ -f /etc/init.d/homeproxy ]; then echo "homeproxy"
else echo "generic"
fi
echo "===LEASES==="
cat /tmp/dhcp.leases 2>/dev/null
echo "===ARP==="
ip neigh show dev br-lan 2>/dev/null
echo "===AWG==="
awg show awg0 dump 2>/dev/null | tail -n +2
echo "===AWGNAMES==="
uci show network 2>/dev/null | grep -E 'amneziawg_awg0.*\.(description|allowed_ips)='
echo "===PORTS==="
for p in wan lan1 lan2 lan3 lan4 eth0 eth1; do
  if [ -d "/sys/class/net/$p" ]; then
    c=$(cat "/sys/class/net/$p/carrier" 2>/dev/null || echo 0)
    s=$(cat "/sys/class/net/$p/speed" 2>/dev/null || echo 0)
    echo "$p|$c|$s"
  fi
done
echo "===WIFI==="
for i in $(iw dev 2>/dev/null | awk '/Interface/{print $2}'); do
  iw dev "$i" station dump 2>/dev/null | awk '/^Station/{m=$2} /signal:/{print m"|"$2}'
done
echo "===BLOCKED==="
uci show firewall 2>/dev/null | grep 'firewall.rp_block_.*\.src_mac='
"#;

    let raw = ssh::exec_ssh(&cfg, cmd, 8).await?;
    Ok(parse_router_stats(&raw))
}

fn parse_router_stats(raw: &str) -> RouterStats {
    let mut section = "";
    let mut hostname = "OpenWrt".to_string();
    let mut proxy_engine = "generic".to_string();
    let mut uptime_secs = 0u64;
    let mut load_1m = 0.0f64;
    let mut cpu_temp_c = None;
    let mut mem_total_kb = 0u64;
    let mut mem_avail_kb = 0u64;
    let mut flash_used_pct = 0u8;
    let mut wan_iface = String::new();
    let mut wan_ip = String::new();
    let mut wan_rx_bytes = 0u64;
    let mut wan_tx_bytes = 0u64;
    let mut services = ServiceStatus {
        forkop: false,
        sqm: false,
        zapret: false,
        awg0: false,
        game_dscp: false,
        game_dscp_port: String::new(),
        game_dscp_ip: String::new(),
    };

    let mut leases: HashMap<String, (String, String)> = HashMap::new();
    let mut devices_map: HashMap<String, LanDevice> = HashMap::new();
    let mut awg_peers = Vec::new();
    let mut ports = Vec::new();
    let mut wifi_signals: HashMap<String, i32> = HashMap::new();
    let mut blocked_macs: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut awg_sec_desc: HashMap<String, String> = HashMap::new();
    let mut awg_sec_ip: HashMap<String, String> = HashMap::new();

    for line in raw.lines() {
        let l = line.trim();
        if l.starts_with("===") && l.ends_with("===") {
            section = l;
            continue;
        }
        if l.is_empty() {
            continue;
        }
        match section {
            "===HOST===" => hostname = l.to_string(),
            "===UPTIME===" => {
                if let Some(first) = l.split_whitespace().next() {
                    uptime_secs = first.parse::<f64>().unwrap_or(0.0) as u64;
                }
            }
            "===LOAD===" => {
                if let Some(first) = l.split_whitespace().next() {
                    load_1m = first.parse::<f64>().unwrap_or(0.0);
                }
            }
            "===TEMP===" => {
                if let Ok(raw_t) = l.parse::<f64>() {
                    cpu_temp_c = Some(if raw_t > 1000.0 { raw_t / 1000.0 } else { raw_t });
                }
            }
            "===MEM===" => {
                let parts: Vec<&str> = l.split_whitespace().collect();
                if parts.len() >= 2 {
                    let v = parts[1].parse::<u64>().unwrap_or(0);
                    if parts[0].starts_with("MemTotal") {
                        mem_total_kb = v;
                    } else if parts[0].starts_with("MemAvailable") {
                        mem_avail_kb = v;
                    }
                }
            }
            "===FLASH===" => {
                for tok in l.split_whitespace() {
                    if let Some(pct) = tok.strip_suffix('%') {
                        flash_used_pct = pct.parse::<u8>().unwrap_or(0);
                    }
                }
            }
            "===WAN===" => {
                if let Some(iface) = l.strip_prefix("IFACE:") {
                    wan_iface = iface.trim().to_string();
                } else if let Some(ip) = l.strip_prefix("WANIP:") {
                    wan_ip = ip.trim().to_string();
                } else if let Some((_, rest)) = l.split_once(':') {
                    let nums: Vec<&str> = rest.split_whitespace().collect();
                    if nums.len() >= 9 {
                        wan_rx_bytes = nums[0].parse().unwrap_or(0);
                        wan_tx_bytes = nums[8].parse().unwrap_or(0);
                    }
                }
            }
            "===SVC===" => match l {
                "forkop=1" => services.forkop = true,
                "sqm=1" => services.sqm = true,
                "zapret=1" => services.zapret = true,
                "awg0=1" => services.awg0 = true,
                "game_dscp=1" => services.game_dscp = true,
                _ => {
                    if let Some(v) = line.strip_prefix("game_dscp_port=") {
                        services.game_dscp_port = v.trim().to_string();
                    } else if let Some(v) = line.strip_prefix("game_dscp_ip=") {
                        services.game_dscp_ip = v.trim().to_string();
                    }
                }
            },
            "===ENGINE===" => proxy_engine = l.to_string(),
            "===LEASES===" => {
                let parts: Vec<&str> = l.split_whitespace().collect();
                if parts.len() >= 4 {
                    let mac = parts[1].to_uppercase();
                    let ip = parts[2].to_string();
                    let name = if parts[3] == "*" {
                        String::new()
                    } else {
                        parts[3].to_string()
                    };
                    leases.insert(ip.clone(), (mac.clone(), name.clone()));
                    devices_map.insert(
                        ip.clone(),
                        LanDevice {
                            ip,
                            mac,
                            hostname: name,
                            online: false,
                            wifi_signal: None,
                            blocked: false,
                        },
                    );
                }
            }
            "===ARP===" => {
                let parts: Vec<&str> = l.split_whitespace().collect();
                if parts.len() >= 4 && parts[0].contains('.') {
                    let ip = parts[0].to_string();
                    let state = *parts.last().unwrap_or(&"");
                    let online = matches!(state, "REACHABLE" | "STALE" | "DELAY" | "PROBE");
                    let mac = parts
                        .iter()
                        .position(|&p| p == "lladdr")
                        .and_then(|i| parts.get(i + 1))
                        .map(|m| m.to_uppercase())
                        .unwrap_or_default();

                    let entry = devices_map.entry(ip.clone()).or_insert_with(|| {
                        let (_, name) = leases.get(&ip).cloned().unwrap_or_default();
                        LanDevice {
                            ip: ip.clone(),
                            mac: mac.clone(),
                            hostname: name,
                            online,
                            wifi_signal: None,
                            blocked: false,
                        }
                    });
                    if !mac.is_empty() {
                        entry.mac = mac;
                    }
                    if online {
                        entry.online = true;
                    }
                }
            }
            "===AWG===" => {
                let parts: Vec<&str> = l.split('\t').collect();
                if parts.len() >= 7 {
                    awg_peers.push(AwgPeer {
                        name: String::new(),
                        endpoint: parts[2].to_string(),
                        allowed_ips: parts[3].to_string(),
                        latest_handshake: parts[4].parse().unwrap_or(0),
                        rx_bytes: parts[5].parse().unwrap_or(0),
                        tx_bytes: parts[6].parse().unwrap_or(0),
                    });
                }
            }
            "===AWGNAMES===" => {
                // network.@amneziawg_awg0[0].description='iPhone'
                if let Some((lhs, rhs)) = l.split_once('=') {
                    let val = rhs.trim_matches('\'').trim_matches('"').to_string();
                    if let Some((sec, key)) = lhs.rsplit_once('.') {
                        if key == "description" {
                            awg_sec_desc.insert(sec.to_string(), val);
                        } else if key == "allowed_ips" {
                            awg_sec_ip.insert(sec.to_string(), val);
                        }
                    }
                }
            }
            "===PORTS===" => {
                let parts: Vec<&str> = l.split('|').collect();
                if parts.len() == 3 {
                    let name = parts[0].to_string();
                    let up = parts[1].trim() == "1";
                    let speed_mbps = parts[2].trim().parse::<i32>().unwrap_or(0);
                    ports.push(PortLink { name, up, speed_mbps });
                }
            }
            "===WIFI===" => {
                if let Some((mac, sig)) = l.split_once('|') {
                    if let Ok(dbm) = sig.trim().parse::<i32>() {
                        wifi_signals.insert(mac.trim().to_uppercase(), dbm);
                    }
                }
            }
            "===BLOCKED===" => {
                if let Some((_, rhs)) = l.split_once('=') {
                    let mac = rhs.trim_matches('\'').trim_matches('"').to_uppercase();
                    if !mac.is_empty() {
                        blocked_macs.insert(mac);
                    }
                }
            }
            _ => {}
        }
    }

    for dev in devices_map.values_mut() {
        if let Some(&sig) = wifi_signals.get(&dev.mac) {
            dev.wifi_signal = Some(sig);
        }
        if blocked_macs.contains(&dev.mac) {
            dev.blocked = true;
        }
    }

    for peer in &mut awg_peers {
        for (sec, ip_val) in &awg_sec_ip {
            if ip_val.contains(peer.allowed_ips.split('/').next().unwrap_or("")) {
                if let Some(desc) = awg_sec_desc.get(sec) {
                    peer.name = desc.clone();
                }
            }
        }
    }

    let mut devices: Vec<LanDevice> = devices_map.into_values().collect();
    devices.sort_by(|a, b| b.online.cmp(&a.online).then_with(|| a.ip.cmp(&b.ip)));

    RouterStats {
        hostname,
        proxy_engine,
        uptime_secs,
        load_1m,
        cpu_temp_c,
        mem_total_kb,
        mem_avail_kb,
        flash_used_pct,
        wan_iface,
        wan_ip,
        wan_rx_bytes,
        wan_tx_bytes,
        services,
        ports,
        devices,
        awg_peers,
    }
}

#[tauri::command]
async fn get_proxies(cfg: RouterConfig) -> Result<ProxiesResponse, String> {
    clash::get_proxies(&cfg).await
}

#[tauri::command]
async fn select_proxy(cfg: RouterConfig, group: String, proxy: String) -> Result<(), String> {
    clash::select_proxy(&cfg, &group, &proxy).await
}

#[tauri::command]
async fn ping_proxies(
    cfg: RouterConfig,
    names: Vec<String>,
) -> Result<HashMap<String, Option<u64>>, String> {
    clash::ping_proxies(&cfg, names).await
}

#[tauri::command]
async fn get_connections(cfg: RouterConfig) -> Result<ConnectionsSnapshot, String> {
    clash::get_connections(&cfg).await
}

#[tauri::command]
async fn close_connection(cfg: RouterConfig, id: String) -> Result<(), String> {
    clash::close_connection(&cfg, &id).await
}

#[tauri::command]
async fn close_all_connections(cfg: RouterConfig) -> Result<(), String> {
    clash::close_all_connections(&cfg).await
}

#[tauri::command]
async fn set_game_dscp(
    cfg: RouterConfig,
    enable: bool,
    port: String,
    src_ip: String,
) -> Result<String, String> {
    let port_clean = port.trim();
    let ip_clean = src_ip.trim();

    if enable {
        if port_clean.is_empty() && ip_clean.is_empty() {
            return Err("Укажите хотя бы UDP-порт (например 3074) или IP устройства".into());
        }
        if !port_clean.is_empty()
            && !port_clean
                .chars()
                .all(|c| c.is_ascii_digit() || c == '-' || c == ':')
        {
            return Err("Некорректный порт (допустимы цифры и дефис, например 3074 или 27015-27030)".into());
        }
        if !ip_clean.is_empty()
            && !ip_clean
                .chars()
                .all(|c| c.is_ascii_digit() || c == '.')
        {
            return Err("Некорректный IPv4-адрес устройства".into());
        }

        let mut parts = vec![
            "(uci -q delete firewall.rp_game_dscp || true)".to_string(),
            "uci set firewall.rp_game_dscp=rule".to_string(),
            "uci set firewall.rp_game_dscp.name='RouterPulse Game DSCP'".to_string(),
            "uci set firewall.rp_game_dscp.family='ipv4'".to_string(),
            "uci set firewall.rp_game_dscp.src='lan'".to_string(),
            "uci set firewall.rp_game_dscp.dest='wan'".to_string(),
            "uci set firewall.rp_game_dscp.proto='udp'".to_string(),
            "uci set firewall.rp_game_dscp.target='DSCP'".to_string(),
            "uci set firewall.rp_game_dscp.set_dscp='EF'".to_string(),
            "uci set firewall.rp_game_dscp.enabled='1'".to_string(),
        ];
        if !port_clean.is_empty() {
            parts.push(format!("uci set firewall.rp_game_dscp.src_port='{port_clean}'"));
        }
        if !ip_clean.is_empty() {
            parts.push(format!("uci set firewall.rp_game_dscp.src_ip='{ip_clean}'"));
        }
        parts.push("uci commit firewall && /etc/init.d/firewall reload 2>&1".to_string());
        let cmd = parts.join(" && ");
        ssh::exec_ssh(&cfg, &cmd, 15).await?;
        Ok(format!(
            "DSCP EF (CAKE Voice) включён{}{}",
            if !port_clean.is_empty() { format!(" • UDP {port_clean}") } else { String::new() },
            if !ip_clean.is_empty() { format!(" • IP {ip_clean}") } else { String::new() },
        ))
    } else {
        let cmd = "uci -q delete firewall.rp_game_dscp; uci commit firewall && /etc/init.d/firewall reload 2>&1";
        ssh::exec_ssh(&cfg, cmd, 15).await?;
        Ok("DSCP-приоритет игр отключён".into())
    }
}

#[tauri::command]
async fn check_nat_3074(cfg: RouterConfig) -> Result<String, String> {
    let cmd = r#"
for s in $(uci show firewall | grep "=redirect" | cut -d. -f2 | cut -d= -f1); do
  p=$(uci -q get firewall.$s.src_dport)
  case "$p" in
    *3074*)
      ip=$(uci -q get firewall.$s.dest_ip)
      en=$(uci -q get firewall.$s.enabled)
      [ "$en" != "0" ] && echo "OPEN:$ip:$s" && exit 0
      ;;
  esac
done
echo "CLOSED"
"#;
    let out = ssh::exec_ssh(&cfg, cmd, 10).await?;
    Ok(out.trim().to_string())
}

#[tauri::command]
async fn set_nat_3074(cfg: RouterConfig, enable: bool, dest_ip: String) -> Result<String, String> {
    let ip_clean = dest_ip.trim();
    if enable {
        if ip_clean.is_empty() || !ip_clean.chars().all(|c| c.is_ascii_digit() || c == '.') {
            return Err("Укажите корректный IPv4-адрес ПК (например 192.168.1.105)".into());
        }
        let cmd = format!(
            "(uci -q delete firewall.rp_nat_3074 || true) && uci set firewall.rp_nat_3074=redirect && uci set firewall.rp_nat_3074.name='RouterPulse CoD NAT 3074' && uci set firewall.rp_nat_3074.src='wan' && uci set firewall.rp_nat_3074.dest='lan' && uci set firewall.rp_nat_3074.proto='udp' && uci set firewall.rp_nat_3074.src_dport='3074' && uci set firewall.rp_nat_3074.dest_ip='{ip_clean}' && uci set firewall.rp_nat_3074.dest_port='3074' && uci set firewall.rp_nat_3074.target='DNAT' && uci set firewall.rp_nat_3074.enabled='1' && uci commit firewall && /etc/init.d/firewall reload 2>&1"
        );
        ssh::exec_ssh(&cfg, &cmd, 15).await?;
        Ok(format!("Проброс UDP 3074 → {ip_clean} (NAT Open) включён!"))
    } else {
        let cmd = "(uci -q delete firewall.rp_nat_3074 || true) && uci commit firewall && /etc/init.d/firewall reload 2>&1";
        ssh::exec_ssh(&cfg, cmd, 15).await?;
        Ok("Проброс UDP 3074 (RouterPulse) удалён".into())
    }
}

#[tauri::command]
async fn check_gaming_dns(cfg: RouterConfig) -> Result<String, String> {
    let cmd = r#"
for d in eu.actual.battle.net prod.eac-cdn.com discord.com store.steampowered.com; do
  ip=$(nslookup "$d" 2>/dev/null | awk '/^Address/{a=$NF} END{print a}')
  [ -n "$ip" ] && echo "OK  $d -> $ip" || echo "ERR $d -> не резолвится"
done
"#;
    ssh::exec_ssh(&cfg, cmd, 15).await
}

#[tauri::command]
async fn run_ssh_command(cfg: RouterConfig, command: String) -> Result<String, String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return Err("Введите команду".into());
    }
    ssh::exec_ssh(&cfg, trimmed, 20).await
}

#[tauri::command]
async fn check_router_packages(cfg: RouterConfig) -> Result<String, String> {
    let cmd = r#"
. /etc/openwrt_release 2>/dev/null
echo "OpenWrt: ${DISTRIB_DESCRIPTION:-unknown} (${DISTRIB_TARGET:-unknown})"
echo "Kernel:  $(uname -r)"
echo ""
if command -v apk >/dev/null 2>&1; then
  echo "Менеджер пакетов: apk (OpenWrt 25+)"
  apk list -I 2>/dev/null | grep -iE '^(forkop|podkop|nikki|mihomo|sing-box|zapret|sqm-scripts|amneziawg)' | sort
elif command -v opkg >/dev/null 2>&1; then
  echo "Менеджер пакетов: opkg"
  opkg list-installed 2>/dev/null | grep -iE '^(forkop|podkop|nikki|mihomo|sing-box|zapret|sqm-scripts|amneziawg)' | sort
fi
"#;
    ssh::exec_ssh(&cfg, cmd, 15).await
}

#[tauri::command]
async fn get_wifi_credentials(cfg: RouterConfig) -> Result<Vec<(String, String)>, String> {
    let cmd = r#"
for s in $(uci show wireless | grep "=wifi-iface" | cut -d. -f2 | cut -d= -f1); do
  mode=$(uci -q get wireless.$s.mode)
  dis=$(uci -q get wireless.$s.disabled)
  [ "$mode" = "ap" ] && [ "$dis" != "1" ] && {
    ssid=$(uci -q get wireless.$s.ssid)
    key=$(uci -q get wireless.$s.key)
    [ -n "$ssid" ] && echo "$ssid|||$key"
  }
done | sort -u
"#;
    let out = ssh::exec_ssh(&cfg, cmd, 10).await?;
    let mut res = Vec::new();
    for line in out.lines() {
        if let Some((ssid, key)) = line.split_once("|||") {
            res.push((ssid.trim().to_string(), key.trim().to_string()));
        }
    }
    Ok(res)
}

#[tauri::command]
async fn set_device_block(cfg: RouterConfig, mac: String, block: bool) -> Result<String, String> {
    let clean_mac: String = mac
        .chars()
        .filter(|c| c.is_ascii_hexdigit() || *c == ':')
        .collect::<String>()
        .to_uppercase();
    if clean_mac.len() < 17 {
        return Err("Некорректный MAC-адрес".into());
    }
    let id_hex: String = clean_mac.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    let rule_name = format!("rp_block_{id_hex}");
    let cmd = if block {
        format!(
            "uci set firewall.{rule_name}=rule && uci set firewall.{rule_name}.name='RouterPulse Block {clean_mac}' && uci set firewall.{rule_name}.src='lan' && uci set firewall.{rule_name}.dest='wan' && uci set firewall.{rule_name}.src_mac='{clean_mac}' && uci set firewall.{rule_name}.proto='all' && uci set firewall.{rule_name}.target='REJECT' && uci commit firewall && /etc/init.d/firewall reload 2>&1"
        )
    } else {
        format!(
            "uci -q delete firewall.{rule_name}; uci commit firewall && /etc/init.d/firewall reload 2>&1"
        )
    };
    ssh::exec_ssh(&cfg, &cmd, 15).await?;
    Ok(if block {
        format!("Интернет для {clean_mac} поставлен на паузу")
    } else {
        format!("Интернет для {clean_mac} разблокирован")
    })
}

#[tauri::command]
async fn set_night_schedule(cfg: RouterConfig, mac: String, enable: bool) -> Result<String, String> {
    let clean_mac: String = mac
        .chars()
        .filter(|c| c.is_ascii_hexdigit() || *c == ':')
        .collect::<String>()
        .to_uppercase();
    if clean_mac.len() < 17 {
        return Err("Некорректный MAC-адрес".into());
    }
    let id_hex: String = clean_mac.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    let rule_name = format!("rp_night_{id_hex}");
    let cmd = if enable {
        format!(
            "uci set firewall.{rule_name}=rule && uci set firewall.{rule_name}.name='RouterPulse Night {clean_mac}' && uci set firewall.{rule_name}.src='lan' && uci set firewall.{rule_name}.dest='wan' && uci set firewall.{rule_name}.src_mac='{clean_mac}' && uci set firewall.{rule_name}.proto='all' && uci set firewall.{rule_name}.start_time='22:30:00' && uci set firewall.{rule_name}.stop_time='07:30:00' && uci set firewall.{rule_name}.target='REJECT' && uci commit firewall && /etc/init.d/firewall reload 2>&1"
        )
    } else {
        format!(
            "uci -q delete firewall.{rule_name}; uci commit firewall && /etc/init.d/firewall reload 2>&1"
        )
    };
    ssh::exec_ssh(&cfg, &cmd, 15).await?;
    Ok(if enable {
        format!("Ночной режим (22:30–07:30) включён для {clean_mac}")
    } else {
        format!("Ночной режим отключён для {clean_mac}")
    })
}

#[tauri::command]
async fn pin_static_ip(cfg: RouterConfig, mac: String, ip: String, name: String) -> Result<String, String> {
    let clean_mac: String = mac
        .chars()
        .filter(|c| c.is_ascii_hexdigit() || *c == ':')
        .collect::<String>()
        .to_uppercase();
    let clean_ip: String = ip
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    let clean_name: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if clean_mac.len() < 17 || !clean_ip.contains('.') {
        return Err("Некорректный MAC или IP".into());
    }
    let id_hex: String = clean_mac.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    let sec = format!("rp_host_{id_hex}");
    let host_label = if clean_name.is_empty() { "device".to_string() } else { clean_name };
    let cmd = format!(
        "uci set dhcp.{sec}=host && uci set dhcp.{sec}.name='{host_label}' && uci set dhcp.{sec}.mac='{clean_mac}' && uci set dhcp.{sec}.ip='{clean_ip}' && uci commit dhcp && /etc/init.d/dnsmasq reload 2>&1"
    );
    ssh::exec_ssh(&cfg, &cmd, 12).await?;
    Ok(format!("IP {clean_ip} закреплён за {clean_mac}"))
}

#[tauri::command]
async fn wake_on_lan(cfg: RouterConfig, mac: String) -> Result<String, String> {
    let clean: String = mac
        .chars()
        .filter(|c| c.is_ascii_hexdigit() || *c == ':')
        .collect();
    if clean.len() < 17 {
        return Err("Некорректный MAC-адрес".into());
    }
    let cmd = format!("etherwake -i br-lan -b {clean} 2>&1 || echo 'OK'");
    ssh::exec_ssh(&cfg, &cmd, 8).await
}

#[tauri::command]
async fn run_diagnostic(cfg: RouterConfig, kind: String, target: String) -> Result<String, String> {
    let safe_target: String = target
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
        .collect();
    let cmd = match kind.as_str() {
        "ping" => {
            let t = if safe_target.is_empty() { "1.1.1.1".to_string() } else { safe_target };
            format!("ping -c 4 -W 2 {t} 2>&1")
        }
        "http_check" => {
            let t = if safe_target.is_empty() { "youtube.com".to_string() } else { safe_target };
            format!("curl -sS -o /dev/null -w 'HTTP %{{http_code}} | Время: %{{time_total}}s | IP: %{{remote_ip}}\\n' --max-time 6 https://{t} 2>&1 || wget -S --spider --timeout=6 https://{t} 2>&1 | head -n 8")
        }
        "check_proxy" => "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop check_proxy 2>&1; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop check_proxy 2>&1; else echo 'Команда доступна для Forkop / Podkop'; fi".to_string(),
        "check_nft" => "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop check_nft 2>&1; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop check_nft 2>&1; else nft list tables 2>&1; fi".to_string(),
        "check_fakeip" => "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop check_fakeip 2>&1; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop check_fakeip 2>&1; else echo 'Команда доступна для Forkop / Podkop'; fi".to_string(),
        "list_update" => "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop list_update 2>&1; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop list_update 2>&1; else echo 'Команда доступна для Forkop / Podkop'; fi".to_string(),
        "flush_dns" => "/etc/init.d/dnsmasq restart 2>&1 && echo 'DNS-кэш сброшен'".to_string(),
        "wan_history" => "logread 2>/dev/null | grep -iE 'link is (up|down)|wan.*(up|down)|carrier|100Mbps|1Gbps' | tail -n 40 || echo 'Событий отвала не найдено'".to_string(),
        "wifi_scan" => "for i in $(iw dev 2>/dev/null | awk '/Interface/{print $2}' | head -n 2); do echo \"=== $i ===\"; iwinfo \"$i\" scan 2>/dev/null | grep -E 'ESSID:|Channel:|Signal:' | head -n 36; done".to_string(),
        "speedtest" => "curl -sS -o /dev/null -w 'Скорость скачивания: %{speed_download} B/s | Время: %{time_total}s\n' --max-time 12 'https://speed.cloudflare.com/__down?bytes=15000000' 2>&1 | awk '{if($3+0>0){printf \"Скорость скачивания (Cloudflare 15MB): %.1f Мбит/с (за %s)\n\", ($3*8)/1000000, $6} else print}'".to_string(),
        _ => return Err("Неизвестная команда диагностики".into()),
    };
    ssh::exec_ssh(&cfg, &cmd, 25).await
}

#[tauri::command]
async fn backup_router_config(cfg: RouterConfig) -> Result<String, String> {
    use base64::Engine;
    let b64 = ssh::exec_ssh(&cfg, "sysupgrade -b - 2>/dev/null | base64", 25).await?;
    let clean: String = b64.chars().filter(|c| !c.is_whitespace()).collect();
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(clean)
        .map_err(|e| format!("Ошибка декодирования архива: {e}"))?;
    if bytes.is_empty() {
        return Err("Роутер вернул пустой бэкап".into());
    }
    let dl = dirs::download_dir()
        .or_else(dirs::desktop_dir)
        .ok_or("Не удалось найти папку Загрузки")?;
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let path = dl.join(format!("openwrt-backup-{ts}.tar.gz"));
    std::fs::write(&path, bytes).map_err(|e| format!("Ошибка сохранения файла: {e}"))?;
    Ok(path.display().to_string())
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Недопустимый URL".into());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn toggle_service(
    cfg: RouterConfig,
    service: String,
    enable: bool,
) -> Result<String, String> {
    let cmd = match (service.as_str(), enable) {
        ("forkop", true) => "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop start; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop start; elif [ -f /etc/init.d/nikki ]; then /etc/init.d/nikki start; elif [ -f /etc/init.d/mihomo ]; then /etc/init.d/mihomo start; elif [ -f /etc/init.d/homeproxy ]; then /etc/init.d/homeproxy start; else /etc/init.d/sing-box start; fi",
        ("forkop", false) => "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop stop; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop stop; elif [ -f /etc/init.d/nikki ]; then /etc/init.d/nikki stop; elif [ -f /etc/init.d/mihomo ]; then /etc/init.d/mihomo stop; elif [ -f /etc/init.d/homeproxy ]; then /etc/init.d/homeproxy stop; else /etc/init.d/sing-box stop; fi",
        ("sqm", true) => "uci set sqm.@queue[0].enabled='1' && uci commit sqm && /etc/init.d/sqm restart",
        ("sqm", false) => "uci set sqm.@queue[0].enabled='0' && uci commit sqm && /etc/init.d/sqm stop",
        ("zapret", true) => "/etc/init.d/zapret start",
        ("zapret", false) => "/etc/init.d/zapret stop",
        _ => return Err("Неизвестный сервис".to_string()),
    };
    ssh::exec_ssh(&cfg, cmd, 15).await
}

fn guess_game(sport: u16, dport: u16, org: &str) -> String {
    let o = org.to_lowercase();
    if o.contains("roblox") {
        "Roblox".into()
    } else if sport == 3074 || dport == 3074 || (dport >= 30000 && dport <= 45999 && (o.contains("constant") || o.contains("vultr") || o.contains("choopa"))) {
        "CoD / Warzone".into()
    } else if (dport >= 27000 && dport <= 27060) || o.contains("valve") {
        "Steam / CS2".into()
    } else if o.contains("riot") {
        "Valorant / Riot".into()
    } else if o.contains("epic") || (dport >= 9000 && dport <= 9100) {
        "Fortnite / Epic".into()
    } else if o.contains("discord") {
        "Discord Voice".into()
    } else if dport == 443 {
        "QUIC / HTTPS UDP".into()
    } else {
        "Онлайн-игра (UDP)".into()
    }
}

#[tauri::command]
async fn fetch_gaming_snapshot(cfg: RouterConfig, filter_ip: String) -> Result<GamingSnapshot, String> {
    let raw = ssh::exec_ssh(&cfg, "cat /proc/net/nf_conntrack 2>/dev/null", 8).await?;
    let mut talkers: HashMap<String, (u64, usize)> = HashMap::new();
    let mut candidates: Vec<(String, String, u16, u16, u64, u64)> = Vec::new();

    for line in raw.lines() {
        let is_udp = line.contains(" udp ");
        let mut src = "";
        let mut dst = "";
        let mut sport = 0u16;
        let mut dport = 0u16;
        let mut total_pkts = 0u64;
        let mut total_bytes = 0u64;

        for tok in line.split_whitespace() {
            if src.is_empty() && tok.starts_with("src=") {
                src = &tok[4..];
            } else if dst.is_empty() && tok.starts_with("dst=") {
                dst = &tok[4..];
            } else if sport == 0 && tok.starts_with("sport=") {
                sport = tok[6..].parse().unwrap_or(0);
            } else if dport == 0 && tok.starts_with("dport=") {
                dport = tok[6..].parse().unwrap_or(0);
            } else if let Some(p) = tok.strip_prefix("packets=") {
                total_pkts += p.parse::<u64>().unwrap_or(0);
            } else if let Some(b) = tok.strip_prefix("bytes=") {
                total_bytes += b.parse::<u64>().unwrap_or(0);
            }
        }

        if (src.starts_with("192.168.") || src.starts_with("10."))
            && dport != 5353
            && !dst.starts_with("224.")
            && !dst.starts_with("239.")
            && !dst.starts_with("192.168.")
        {
            let entry = talkers.entry(src.to_string()).or_insert((0, 0));
            entry.0 += total_bytes;
            entry.1 += 1;
        }

        if !is_udp || total_pkts < 25 || dport == 53 || sport == 53 || dport == 5353 || dport == 123 {
            continue;
        }
        // Only real LAN IPv4 devices (filters out router's own WAN VPN tunnels and IPv6 mDNS)
        if !(src.starts_with("192.168.") || src.starts_with("10.")) {
            continue;
        }
        if !dst.contains('.')
            || dst.starts_with("192.168.")
            || dst.starts_with("10.")
            || dst.starts_with("127.")
            || dst.starts_with("224.")
            || dst.starts_with("239.")
            || dst.starts_with("255.")
        {
            continue;
        }
        if !filter_ip.trim().is_empty() && src != filter_ip.trim() {
            continue;
        }
        candidates.push((src.to_string(), dst.to_string(), sport, dport, total_pkts, total_bytes));
    }

    candidates.sort_by(|a, b| b.5.cmp(&a.5));
    candidates.truncate(6);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(3))
        .build()
        .ok();

    let mut flows = Vec::new();
    for (src_ip, dst_ip, sport, dport, packets, bytes) in candidates {
        let mut country = String::new();
        let mut city = String::new();
        let mut org = String::new();
        if let Some(ref cl) = client {
            if let Ok(resp) = cl.get(format!("https://ipinfo.io/{dst_ip}/json")).send().await {
                if let Ok(v) = resp.json::<serde_json::Value>().await {
                    country = v.get("country").and_then(|x| x.as_str()).unwrap_or("").to_string();
                    city = v.get("city").and_then(|x| x.as_str()).unwrap_or("").to_string();
                    org = v.get("org").and_then(|x| x.as_str()).unwrap_or("").to_string();
                }
            }
        }
        let game_hint = guess_game(sport, dport, &org);
        flows.push(GameFlow {
            src_ip,
            dst_ip,
            sport,
            dport,
            packets,
            bytes,
            country,
            city,
            org,
            game_hint,
        });
    }

    let mut top_talkers: Vec<TopTalker> = talkers
        .into_iter()
        .map(|(ip, (bytes, flows))| TopTalker { ip, bytes, flows })
        .collect();
    top_talkers.sort_by(|a, b| b.bytes.cmp(&a.bytes));
    top_talkers.truncate(6);

    Ok(GamingSnapshot { flows, top_talkers })
}

#[tauri::command]
async fn check_app_update() -> Result<AppUpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .user_agent("RouterPulse-Updater")
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get("https://api.github.com/repos/dmitrymx/RouterPulse/releases/latest")
        .send()
        .await
        .map_err(|e| format!("GitHub недоступен: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub вернул статус {}", resp.status()));
    }
    let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let tag = val
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or(&current)
        .trim_start_matches('v')
        .to_string();
    let release_url = val
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/dmitrymx/RouterPulse/releases")
        .to_string();
    let notes = val
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let download_url = val
        .get("assets")
        .and_then(|a| a.as_array())
        .and_then(|arr| {
            #[cfg(target_os = "windows")]
            {
                arr.iter().find_map(|item| {
                    let name = item.get("name")?.as_str()?;
                    if name.ends_with(".exe") {
                        item.get("browser_download_url")?.as_str().map(|s| s.to_string())
                    } else {
                        None
                    }
                })
            }
            #[cfg(target_os = "macos")]
            {
                let dmgs: Vec<(&str, &str)> = arr
                    .iter()
                    .filter_map(|item| {
                        let name = item.get("name")?.as_str()?;
                        if !name.to_lowercase().ends_with(".dmg") {
                            return None;
                        }
                        let url = item.get("browser_download_url")?.as_str()?;
                        Some((name, url))
                    })
                    .collect();

                let arch = std::env::consts::ARCH;
                let arch_match = dmgs.iter().find(|(name, _)| {
                    let lower = name.to_lowercase();
                    if arch == "aarch64" {
                        lower.contains("aarch64") || lower.contains("arm64")
                    } else if arch == "x86_64" {
                        lower.contains("x86_64") || lower.contains("x64") || lower.contains("amd64")
                    } else {
                        false
                    }
                });
                let universal_match = dmgs
                    .iter()
                    .find(|(name, _)| name.to_lowercase().contains("universal"));

                arch_match
                    .or(universal_match)
                    .or_else(|| dmgs.first())
                    .map(|(_, url)| (*url).to_string())
            }
            #[cfg(not(any(target_os = "windows", target_os = "macos")))]
            {
                let _ = arr;
                None
            }
        });

    let parse_ver = |s: &str| -> (u32, u32, u32) {
        let mut p = s.split('.').map(|x| x.parse::<u32>().unwrap_or(0));
        (p.next().unwrap_or(0), p.next().unwrap_or(0), p.next().unwrap_or(0))
    };
    let has_update = !tag.is_empty() && parse_ver(&tag) > parse_ver(&current);
    Ok(AppUpdateInfo {
        current_version: current,
        latest_version: tag,
        has_update,
        release_url,
        download_url,
        notes,
    })
}

#[tauri::command]
async fn apply_app_update(app: tauri::AppHandle, download_url: String) -> Result<(), String> {
    if !download_url.starts_with("https://github.com/") {
        return Err("Недопустимый URL обновления".into());
    }

    #[cfg(target_os = "windows")]
    {
        let cur_exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let new_exe = cur_exe.with_extension("new.exe");

        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(60))
            .user_agent("RouterPulse-Updater")
            .build()
            .map_err(|e| e.to_string())?;
        let bytes = client
            .get(&download_url)
            .send()
            .await
            .map_err(|e| format!("Ошибка загрузки: {e}"))?
            .bytes()
            .await
            .map_err(|e| format!("Ошибка чтения файла: {e}"))?;

        if bytes.len() < 100_000 {
            return Err("Скачанный файл повреждён".into());
        }
        std::fs::write(&new_exe, &bytes).map_err(|e| format!("Ошибка записи: {e}"))?;

        let ps = format!(
            "Start-Sleep -Seconds 1; Move-Item -Force '{}' '{}'; Start-Process '{}'",
            new_exe.display(),
            cur_exe.display(),
            cur_exe.display()
        );
        Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
            .spawn()
            .map_err(|e| format!("Ошибка запуска обновлятеля: {e}"))?;

        app.exit(0);
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        let _ = app;
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(120))
            .user_agent("RouterPulse-Updater")
            .build()
            .map_err(|e| e.to_string())?;
        let bytes = client
            .get(&download_url)
            .send()
            .await
            .map_err(|e| format!("Ошибка загрузки: {e}"))?
            .bytes()
            .await
            .map_err(|e| format!("Ошибка чтения файла: {e}"))?;

        if bytes.len() < 100_000 {
            return Err("Скачанный файл повреждён".into());
        }

        let raw_name = download_url
            .rsplit('/')
            .next()
            .unwrap_or("RouterPulse-update.dmg")
            .split('?')
            .next()
            .unwrap_or("RouterPulse-update.dmg");
        let safe_name: String = raw_name
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
            .collect();
        let file_name = if safe_name.to_lowercase().ends_with(".dmg") {
            safe_name
        } else {
            "RouterPulse-update.dmg".to_string()
        };

        let target_dir = dirs::download_dir().unwrap_or_else(std::env::temp_dir);
        let dmg_path = target_dir.join(file_name);
        std::fs::write(&dmg_path, &bytes).map_err(|e| format!("Ошибка сохранения DMG: {e}"))?;

        Command::new("open")
            .arg(&dmg_path)
            .spawn()
            .map_err(|e| format!("Ошибка открытия DMG: {e}"))?;

        Ok(())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let _ = (app, download_url);
        Err("Автообновление не поддерживается на этой платформе".into())
    }
}

#[tauri::command]
async fn run_speedtest(cfg: RouterConfig, server: String) -> Result<SpeedtestResult, String> {
    let (server_name, ping_host, dl_url, ul_url) = match server.as_str() {
        "ru" => (
            "РФ (Яндекс / Москва)",
            "ya.ru",
            "https://speed.cloudflare.com/__down?bytes=10000000",
            "https://speed.cloudflare.com/__up",
        ),
        "de" => (
            "Европа (Cloudflare 20MB)",
            "1.1.1.1",
            "https://speed.cloudflare.com/__down?bytes=20000000",
            "https://speed.cloudflare.com/__up",
        ),
        _ => (
            "Европа (Cloudflare)",
            "1.1.1.1",
            "https://speed.cloudflare.com/__down?bytes=10000000",
            "https://speed.cloudflare.com/__up",
        ),
    };

    // 1. Real ICMP Ping from router (3 packets)
    let ping_out = ssh::exec_ssh(&cfg, &format!("ping -c 3 -W 1 {ping_host} 2>&1"), 8)
        .await
        .unwrap_or_default();
    let mut ping_sum = 0.0;
    let mut ping_ok = 0.0;
    for line in ping_out.lines() {
        if let Some(idx) = line.find("time=") {
            if let Some(tok) = line[idx + 5..].split_whitespace().next() {
                if let Ok(ms) = tok.trim_end_matches("ms").parse::<f64>() {
                    ping_sum += ms;
                    ping_ok += 1.0;
                }
            }
        }
    }
    let ping_ms = if ping_ok > 0.0 { ping_sum / ping_ok } else { 0.0 };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| e.to_string())?;

    // 2. Multi-threaded Download (4 parallel streams x 10 MB) + Loaded Ping (Bufferbloat)
    let dl_start = std::time::Instant::now();
    let dl_futs = (0..4).map(|_| {
        let cl = client.clone();
        let u = dl_url.to_string();
        async move {
            match cl.get(&u).send().await {
                Ok(r) => r.bytes().await.map(|b| b.len() as u64).unwrap_or(0),
                Err(_) => 0,
            }
        }
    });
    let loaded_ping_fut = async {
        ssh::exec_ssh(&cfg, &format!("ping -c 3 -W 1 {ping_host} 2>&1"), 8)
            .await
            .unwrap_or_default()
    };
    let (dl_vec, loaded_ping_out) = tokio::join!(futures::future::join_all(dl_futs), loaded_ping_fut);
    let dl_bytes: u64 = dl_vec.into_iter().sum();
    let dl_secs = dl_start.elapsed().as_secs_f64().max(0.05);

    let mut l_sum = 0.0;
    let mut l_ok = 0.0;
    for line in loaded_ping_out.lines() {
        if let Some(idx) = line.find("time=") {
            if let Some(tok) = line[idx + 5..].split_whitespace().next() {
                if let Ok(ms) = tok.trim_end_matches("ms").parse::<f64>() {
                    l_sum += ms;
                    l_ok += 1.0;
                }
            }
        }
    }
    let loaded_ping_ms = if l_ok > 0.0 { l_sum / l_ok } else { ping_ms };
    let bufferbloat_ms = (loaded_ping_ms - ping_ms).max(0.0);
    let bufferbloat_grade = if bufferbloat_ms < 5.0 {
        "A+"
    } else if bufferbloat_ms < 30.0 {
        "A"
    } else if bufferbloat_ms < 60.0 {
        "B"
    } else if bufferbloat_ms < 200.0 {
        "C"
    } else if bufferbloat_ms < 400.0 {
        "D"
    } else {
        "F"
    }
    .to_string();
    let download_mbps = (dl_bytes as f64 * 8.0) / (dl_secs * 1_000_000.0);

    // 3. Multi-threaded Upload (4 parallel streams x 4 MB)
    let payload = vec![0u8; 4 * 1024 * 1024];
    let ul_start = std::time::Instant::now();
    let ul_futs = (0..4).map(|_| {
        let cl = client.clone();
        let u = ul_url.to_string();
        let body = payload.clone();
        async move {
            let len = body.len() as u64;
            match cl.post(&u).body(body).send().await {
                Ok(r) if r.status().is_success() => len,
                _ => 0,
            }
        }
    });
    let ul_bytes: u64 = futures::future::join_all(ul_futs).await.into_iter().sum();
    let ul_secs = ul_start.elapsed().as_secs_f64().max(0.05);
    let upload_mbps = (ul_bytes as f64 * 8.0) / (ul_secs * 1_000_000.0);

    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    Ok(SpeedtestResult {
        server_name: server_name.to_string(),
        ping_ms,
        loaded_ping_ms,
        bufferbloat_ms,
        bufferbloat_grade,
        download_mbps,
        upload_mbps,
        timestamp,
    })
}

#[tauri::command]
async fn measure_jitter(cfg: RouterConfig, target: String) -> Result<JitterResult, String> {
    let safe: String = target
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
        .collect();
    let host = if safe.is_empty() { "1.1.1.1".to_string() } else { safe };
    // BusyBox ping on OpenWrt does not support fractional -i 0.2
    let cmd = format!("ping -c 5 -W 1 {host} 2>&1");
    let out = ssh::exec_ssh(&cfg, &cmd, 15).await?;

    let mut times = Vec::new();
    for line in out.lines() {
        if let Some(idx) = line.find("time=") {
            let rest = &line[idx + 5..];
            if let Some(num_str) = rest.split_whitespace().next() {
                if let Ok(ms) = num_str.trim_end_matches("ms").parse::<f64>() {
                    times.push(ms);
                }
            }
        }
    }

    let sent = 5u32;
    let received = times.len() as u32;
    let loss_pct = ((sent.saturating_sub(received)) as f64 / sent as f64) * 100.0;
    let (min_ms, avg_ms, max_ms, jitter_ms) = if times.is_empty() {
        (0.0, 0.0, 0.0, 0.0)
    } else {
        let min = times.iter().cloned().fold(f64::INFINITY, f64::min);
        let max = times.iter().cloned().fold(0.0f64, f64::max);
        let avg = times.iter().sum::<f64>() / times.len() as f64;
        let mut diffs = 0.0;
        for w in times.windows(2) {
            diffs += (w[1] - w[0]).abs();
        }
        let jitter = if times.len() > 1 {
            diffs / (times.len() - 1) as f64
        } else {
            0.0
        };
        (min, avg, max, jitter)
    };

    Ok(JitterResult {
        target: host,
        sent,
        received,
        loss_pct,
        min_ms,
        avg_ms,
        max_ms,
        jitter_ms,
    })
}

#[tauri::command]
async fn get_forkop_sections(cfg: RouterConfig) -> Result<Vec<ForkopSectionInfo>, String> {
    let raw = ssh::exec_ssh(
        &cfg,
        "if [ -x /usr/bin/forkop ]; then uci show forkop 2>/dev/null; elif [ -x /usr/bin/podkop ]; then uci show podkop 2>/dev/null; fi",
        8,
    )
    .await?;
    let mut order: Vec<String> = Vec::new();
    let mut map: HashMap<String, ForkopSectionInfo> = HashMap::new();

    for line in raw.lines() {
        let l = line.trim();
        let Some((lhs, rhs)) = l.split_once('=') else { continue };
        let val = rhs.trim_matches('\'').trim_matches('"');
        let parts: Vec<&str> = lhs.split('.').collect();
        if parts.len() == 2 && val == "section" {
            let id = parts[1].to_string();
            order.push(id.clone());
            map.insert(
                id.clone(),
                ForkopSectionInfo {
                    id: id.clone(),
                    label: id,
                    action: String::new(),
                    community_lists: Vec::new(),
                    domains_count: 0,
                },
            );
        } else if parts.len() == 3 {
            if let Some(sec) = map.get_mut(parts[1]) {
                match parts[2] {
                    "label" => sec.label = val.to_string(),
                    "action" => sec.action = val.to_string(),
                    "community_lists" => {
                        sec.community_lists = rhs
                            .split_whitespace()
                            .map(|s| s.trim_matches('\'').trim_matches('"').to_string())
                            .filter(|s| !s.is_empty())
                            .collect();
                    }
                    "domain_suffix" => {
                        sec.domains_count += rhs.split_whitespace().count();
                    }
                    "domain_suffix_text" => {
                        sec.domains_count += val.split(',').filter(|s| !s.trim().is_empty()).count();
                    }
                    _ => {}
                }
            }
        }
    }

    Ok(order.into_iter().filter_map(|id| map.remove(&id)).collect())
}

#[tauri::command]
async fn add_forkop_rule(cfg: RouterConfig, section: String, value: String) -> Result<String, String> {
    let sec: String = section
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
        .collect();
    if sec.is_empty() {
        return Err("Некорректная секция Forkop".into());
    }
    let clean = value
        .trim()
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .split('/')
        .next()
        .unwrap_or("")
        .trim();
    // Allow CIDR if user typed IP/mask
    let raw_val = value.trim();
    let is_ip_or_cidr = raw_val
        .chars()
        .all(|c| c.is_ascii_digit() || c == '.' || c == '/')
        && raw_val.contains('.');

    let (opt, final_val) = if is_ip_or_cidr {
        let v = if raw_val.contains('/') {
            raw_val.to_string()
        } else {
            format!("{raw_val}/32")
        };
        ("ip_cidr", v)
    } else {
        let dom: String = clean
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
            .collect();
        if !dom.contains('.') || dom.len() < 4 {
            return Err("Введи корректный домен (например, example.com) или IP".into());
        }
        ("domain_suffix", dom.to_lowercase())
    };

    let cmd = format!(
        "E=$( [ -x /usr/bin/forkop ] && echo forkop || ([ -x /usr/bin/podkop ] && echo podkop) ); [ -n \"$E\" ] && uci add_list $E.{sec}.{opt}='{final_val}' && uci commit $E && /usr/bin/$E reload 2>&1 || echo 'Поддерживается для Forkop / Podkop'"
    );
    ssh::exec_ssh(&cfg, &cmd, 20).await?;
    Ok(format!("Добавлено {final_val} в {sec} ({opt}) и применён reload"))
}

#[tauri::command]
async fn update_forkop_subscription(cfg: RouterConfig) -> Result<String, String> {
    ssh::exec_ssh(
        &cfg,
        "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop subscription_update_async; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop list_update; else echo 'Не поддерживается для этого движка'; fi",
        12,
    )
    .await
}

#[tauri::command]
async fn get_forkop_logs(cfg: RouterConfig) -> Result<String, String> {
    ssh::exec_ssh(
        &cfg,
        "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop check_logs 2>&1 | tail -n 80; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop check_logs 2>&1 | tail -n 80; else logread 2>/dev/null | grep -iE 'sing-box|mihomo|nikki|homeproxy' | tail -n 80; fi",
        10,
    )
    .await
}

#[tauri::command]
async fn restart_forkop(cfg: RouterConfig) -> Result<String, String> {
    ssh::exec_ssh(
        &cfg,
        "if [ -x /usr/bin/forkop ]; then /usr/bin/forkop restart; elif [ -x /usr/bin/podkop ]; then /usr/bin/podkop restart; elif [ -f /etc/init.d/nikki ]; then /etc/init.d/nikki restart; elif [ -f /etc/init.d/mihomo ]; then /etc/init.d/mihomo restart; elif [ -f /etc/init.d/homeproxy ]; then /etc/init.d/homeproxy restart; else /etc/init.d/sing-box restart 2>&1; fi",
        20,
    )
    .await
}

#[tauri::command]
async fn reboot_router(cfg: RouterConfig) -> Result<String, String> {
    ssh::exec_ssh(&cfg, "reboot", 6).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let show_i = MenuItem::with_id(app, "show", "Открыть RouterPulse", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &quit_i])?;

            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("RouterPulse — OpenWrt & Forkop")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            if w.is_visible().unwrap_or(false) {
                                let _ = w.hide();
                            } else {
                                let _ = w.show();
                                let _ = w.unminimize();
                                let _ = w.set_focus();
                            }
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_saved_config,
            save_router_config,
            get_autostart,
            set_autostart,
            send_notification,
            test_connection,
            fetch_router_stats,
            get_proxies,
            select_proxy,
            ping_proxies,
            get_connections,
            close_connection,
            close_all_connections,
            set_game_dscp,
            check_nat_3074,
            set_nat_3074,
            check_gaming_dns,
            run_ssh_command,
            check_router_packages,
            get_wifi_credentials,
            set_device_block,
            set_night_schedule,
            pin_static_ip,
            wake_on_lan,
            run_diagnostic,
            backup_router_config,
            open_url,
            toggle_service,
            fetch_gaming_snapshot,
            check_app_update,
            apply_app_update,
            run_speedtest,
            measure_jitter,
            get_forkop_sections,
            add_forkop_rule,
            update_forkop_subscription,
            get_forkop_logs,
            restart_forkop,
            reboot_router
        ])
        .build(tauri::generate_context!())
        .expect("error while building RouterPulse")
        .run(|app_handle, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                if let Some(w) = app_handle.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app_handle, event);
        });
}
