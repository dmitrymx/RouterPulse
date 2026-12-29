export interface RouterConfig {
  host: string;
  ssh_port: number;
  username: string;
  password: string;
  clash_port: number;
  clash_secret: string;
  device_names: Record<string, string>;
}

export interface ConnectionTestResult {
  ssh_ok: boolean;
  clash_ok: boolean;
  router_hostname: string;
  clash_version: string;
  error: string | null;
}

export interface LanDevice {
  ip: string;
  mac: string;
  hostname: string;
  online: boolean;
  wifi_signal: number | null;
  blocked: boolean;
}

export interface AwgPeer {
  name: string;
  endpoint: string;
  allowed_ips: string;
  latest_handshake: number;
  rx_bytes: number;
  tx_bytes: number;
}

export interface ServiceStatus {
  forkop: boolean;
  sqm: boolean;
  zapret: boolean;
  awg0: boolean;
  game_dscp: boolean;
  game_dscp_port: string;
  game_dscp_ip: string;
}

export interface PortLink {
  name: string;
  up: boolean;
  speed_mbps: number;
}

export interface RouterStats {
  hostname: string;
  proxy_engine: string;
  uptime_secs: number;
  load_1m: number;
  cpu_count: number;
  features: string[];
  cpu_temp_c: number | null;
  mem_total_kb: number;
  mem_avail_kb: number;
  flash_used_pct: number;
  wan_iface: string;
  wan_ip: string;
  wan_rx_bytes: number;
  wan_tx_bytes: number;
  services: ServiceStatus;
  ports: PortLink[];
  devices: LanDevice[];
  awg_peers: AwgPeer[];
}

export interface ProxyGroup {
  name: string;
  group_type: string;
  now: string;
  all: string[];
}

export interface ProxyNode {
  name: string;
  proxy_type: string;
  delay: number | null;
}

export interface ProxiesResponse {
  groups: ProxyGroup[];
  nodes: Record<string, ProxyNode>;
}

export interface ActiveConnection {
  id: string;
  source_ip: string;
  host: string;
  dst_port: string;
  src_port: string;
  dst_ip: string;
  network: string;
  chains: string[];
  upload: number;
  download: number;
  service: string;
}

export interface GameFlow {
  src_ip: string;
  dst_ip: string;
  sport: number;
  dport: number;
  packets: number;
  bytes: number;
  country: string;
  city: string;
  org: string;
  game_hint: string;
}

export interface TopTalker {
  ip: string;
  bytes: number;
  flows: number;
}

export interface GamingSnapshot {
  flows: GameFlow[];
  top_talkers: TopTalker[];
}

export interface AppUpdateInfo {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  release_url: string;
  download_url: string | null;
  notes: string;
}

export interface SpeedtestResult {
  server_name: string;
  ping_ms: number;
  loaded_ping_ms?: number;
  bufferbloat_ms?: number;
  bufferbloat_grade?: string;
  download_mbps: number;
  upload_mbps: number;
  timestamp: number;
}

export interface JitterResult {
  target: string;
  sent: number;
  received: number;
  loss_pct: number;
  min_ms: number;
  avg_ms: number;
  max_ms: number;
  jitter_ms: number;
  samples: number[];
}

export interface ForkopSectionInfo {
  id: string;
  label: string;
  action: string;
  community_lists: string[];
  domains_count: number;
}

export interface ConnectionsSnapshot {
  upload_total: number;
  download_total: number;
  connections: ActiveConnection[];
}
