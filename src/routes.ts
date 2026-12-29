import type { ActiveConnection, ProxiesResponse } from "./types";

export type Flow = Pick<ActiveConnection,"source_ip"|"src_port"|"dst_ip"|"dst_port"|"network"> & {bytes:number};
export function flowKey(f: Omit<Flow,"bytes">) {
  return f.dst_ip && f.source_ip && f.src_port && f.dst_port && f.network ?
    JSON.stringify([f.network.toLowerCase(), f.source_ip, f.src_port, f.dst_ip, f.dst_port]) : "";
}
export function route(c:ActiveConnection,p:ProxiesResponse|null) {
  const name=c.chains[0] || "";
  const type=p?.nodes[name]?.proxy_type?.toLowerCase();
  if (type==="direct" || (!type && /^(direct|bypass)$/i.test(name))) return "Direct";
  if (type==="reject" || type==="block") return "Блок";
  if (type && /^(vless|vmess|trojan|ss|shadowsocks|shadowsocksr|wireguard|hysteria2?|tuic|socks5?|http|snell|anytls|ssh|mieru|shadowtls|naive|tailscale)$/.test(type)) return "VPN";
  return "Неизвестно";
}
