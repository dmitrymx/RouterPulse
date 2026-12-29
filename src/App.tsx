import {Session,useSession} from "./Session";
import {History,GuestCode,useHistory} from "./History";
import {ChartColumn,LockKeyhole,LockKeyholeOpen,ArrowUpRight} from "lucide-react";
import {Monitor} from "./Monitor";
import {route} from "./routes";
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Gamepad2,
  Globe,
  HardDrive,
  Laptop,
  Moon,
  Pencil,
  Pin,
  Play,
  Power,
  RefreshCw,
  Router,
  Search,
  Settings,
  Shield,
  Signal,
  Smartphone,
  Sparkles,
  Sun,
  Terminal,
  Thermometer,
  Trash2,
  Wifi,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import type {
  ActiveConnection,
  AppUpdateInfo,
  ConnectionsSnapshot,
  ConnectionTestResult,
  ForkopSectionInfo,
  GamingSnapshot,
  JitterResult,
  ProxiesResponse,
  RouterConfig,
  RouterStats,
  SpeedtestResult,
} from "./types";

type Tab = "history" | "dashboard" | "gaming" | "vpn" | "devices" | "tools" | "settings";

const DEFAULT_CFG: RouterConfig = {
  host: "192.168.1.1",
  ssh_port: 22,
  username: "root",
  password: "",
  clash_port: 9090,
  clash_secret: "",
  device_names: {},
};

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 10 ? 1 : 2)} ${units[i]}`;
}

function fmtSpeed(bytesPerSec: number): string {
  const mbps = (bytesPerSec * 8) / 1_000_000;
  if (mbps < 1) return `${((bytesPerSec * 8) / 1000).toFixed(0)} Кбит/с`;
  return `${mbps.toFixed(1)} Мбит/с`;
}

function fmtUptime(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}д ${h}ч ${m}м`;
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

function fmtHandshake(ts: number): { text: string; active: boolean } {
  if (!ts) return { text: "не было", active: false };
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  const active = diff < 180;
  if (diff < 60) return { text: `${diff} сек назад`, active };
  if (diff < 3600) return { text: `${Math.floor(diff / 60)} мин назад`, active };
  return { text: `${Math.floor(diff / 3600)} ч назад`, active: false };
}

function isGameHost(host: string): boolean {
  const h = host.toLowerCase();
  return [
    "activision",
    "callofduty",
    "demonware",
    "battle.net",
    "blizzard",
    "steam",
    "valvesoftware",
    "epicgames",
    "riotgames",
    "valorant",
    "wardogs",
    "gearup",
    "ubisoft",
    "ea.com",
    "origin.com",
    "xbox",
    "playstation",
  ].some((k) => h.includes(k));
}

function delayBadge(delay: number | null | undefined, light: boolean) {
  if (delay === undefined)
    return light ? "bg-slate-200 text-slate-600" : "bg-slate-800/80 text-slate-400";
  if (delay === null) return "bg-rose-500/15 text-rose-500";
  if (delay < 100) return "bg-emerald-500/15 text-emerald-500";
  if (delay < 220) return "bg-amber-500/15 text-amber-500";
  return "bg-rose-500/15 text-rose-500";
}

function serviceBadgeStyle(svc: string) {
  switch (svc) {
    case "YouTube":
      return "bg-red-500/15 text-red-500 border-red-500/20";
    case "Discord":
      return "bg-indigo-500/15 text-indigo-400 border-indigo-500/25";
    case "Telegram":
      return "bg-sky-500/15 text-sky-500 border-sky-500/25";
    case "Steam":
      return "bg-blue-500/15 text-blue-500 border-blue-500/25";
    case "Twitch":
      return "bg-purple-500/15 text-purple-400 border-purple-500/25";
    case "Spotify":
      return "bg-emerald-500/15 text-emerald-500 border-emerald-500/25";
    case "ChatGPT":
    case "Claude":
    case "Cursor":
      return "bg-amber-500/15 text-amber-500 border-amber-500/25";
    default:
      return "bg-slate-500/15 text-slate-400 border-slate-500/20";
  }
}

function SmoothAreaChart({
  data,
  color,
  id,
}: {
  data: number[];
  color: string;
  id: string;
}) {
  const max = Math.max(...data, 2048);
  const pts = data.map((v, i) => ({
    x: (i / Math.max(data.length - 1, 1)) * 100,
    y: 94 - (v / max) * 80,
  }));

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cx = ((prev.x + curr.x) / 2).toFixed(1);
    d += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  const area = `${d} L 100 100 L 0 100 Z`;

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-16 w-full">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function App() {
  const [theme, setTheme] = useState<"dark" | "light">(
    () => (localStorage.getItem("rp_theme") as "dark" | "light") || "light"
  );
  const light = theme === "light";

  const [cfg, setCfg] = useState<RouterConfig>(DEFAULT_CFG);
  const [configured, setConfigured] = useState(false);
  const [panel,setPanel]=useState("Маршруты");
  const [geo,setGeo]=useState(false);
  const [gameIp,setGameIp]=useState(()=>localStorage.getItem("lab-device")||"");
  const [privateIp,mask]=useState(()=>localStorage.getItem("lab-mask")!=="0");
  const [pings,logPing]=useState<(JitterResult & {stamp:string})[]>([]);
  const [lastSeen,seenAt]=useState(0);
  const [clock,nowAt]=useState(Date.now);
  const [watch,watchVpn]=useState(false);
  const [events,addEvent]=useState<string[]>([]);
  const previous=useRef(new Set<string>());
  const generation=useRef(0);
  const polling=useRef(false);
  const savedCfg=useRef(DEFAULT_CFG);
  const [policy,setPolicy]=useState(()=>localStorage.getItem("rp-policy")||"10");
  const [limit,setLimit]=useState(()=>Number(localStorage.getItem("rp-heat")||75));
  const [watchGroup,setWatchGroup]=useState(()=>localStorage.getItem("rp-group")||"");
  const [messages,setMessages]=useState<string[]>([]);
  const [notice,setNotice]=useState("");
  const [revision,restartMonitor]=useState(0);
  const [unlockedUntil,unlock]=useState(0);
  const writable=unlockedUntil>clock;
  const [historyHost,trackHost]=useState("");
  const history=useHistory(historyHost);
  const [loadingCfg, setLoadingCfg] = useState(true);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [showPass, setShowPass] = useState(false);
  const [autostart, setAutostart] = useState(false);
  const [autoCheckUpdate, setAutoCheckUpdate] = useState(
    () => localStorage.getItem("rp_auto_update") === "1"
  );
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);


  const [testing, setTesting] = useState(false);
  const [testRes, setTestRes] = useState<ConnectionTestResult | null>(null);
  const [sshError, setSshError] = useState<string | null>(null);

  const [stats, setStats] = useState<RouterStats | null>(null);
  const [proxies, setProxies] = useState<ProxiesResponse | null>(null);
  const [sections, setSections] = useState<ForkopSectionInfo[]>([]);
  const [ruleInput, setRuleInput] = useState("");
  const [ruleTargetSec, setRuleTargetSec] = useState("user_vpn");
  const [onlyVpnConns, setOnlyVpnConns] = useState(false);
  const [conns, setConns] = useState<ConnectionsSnapshot | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string>("");
  const [pinging, setPinging] = useState(false);
  const [stars,setStars]=useState<string[]>(()=>{
    try{const a=JSON.parse(localStorage.getItem("rp-stars")||"[]");return Array.isArray(a)?a:[]}catch{return []}
  });
  const [switching,switchBusy]=useState(false);
  const editDscp=useRef(false);
  const [delays, setDelays] = useState<Record<string, number | null>>({});
  const [vpnSearch, setVpnSearch] = useState("");
  const [sortByPing, setSortByPing] = useState(true);

  const [selectedDeviceIp, setSelectedDeviceIp] = useState<string | null>(null);
  const [deviceSearch, setDeviceSearch] = useState("");
  const [onlyOnline, setOnlyOnline] = useState(false);
  const [editingIp, setEditingIp] = useState<string | null>(null);
  const [editNameVal, setEditNameVal] = useState("");

  const [pingHost, setPingHost] = useState("youtube.com");
  const [diagOut, setDiagOut] = useState<string>("");
  const [diagBusy, setDiagBusy] = useState(false);

  const [gaming, setGaming] = useState<GamingSnapshot | null>(null);
  const [gamingBusy, setGamingBusy] = useState(false);
  const [onlyGamesFilter, setOnlyGamesFilter] = useState(true);
  const [jitterRes, setJitterRes] = useState<JitterResult | null>(null);
  const [jitterBusy, setJitterBusy] = useState(false);

  const [speedServer, setSpeedServer] = useState<"ru" | "cf" | "de">("ru");
  const [speedBusy, setSpeedBusy] = useState(false);
  const [speedHistory, setSpeedHistory] = useState<SpeedtestResult[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("rp_speed_history") || "[]");
    } catch {
      return [];
    }
  });

  const [logsModal, setLogsModal] = useState<string | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [dscpPort, setDscpPort] = useState<string>("3074");
  const [dscpIp, setDscpIp] = useState<string>("");
  const [natStatus, setNatStatus] = useState<string | null>(null);
  const [dnsOut, setDnsOut] = useState<string | null>(null);
  const [sshCmd, setSshCmd] = useState<string>("tc -s qdisc show");
  const [sshBusy, setSshBusy] = useState<boolean>(false);
  const [wifiList, setWifiList] = useState<[string, string][] | null>(null);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem("rp_alerts") !== "0";
    } catch {
      return true;
    }
  });
  const prevWanIpRef = useRef<string | null>(null);
  const knownMacsRef = useRef<Set<string> | null>(null);


  const sendAlert = (title: string, body: string) => {
    if (!alertsEnabled) return;
    showToast(`${title}: ${body}`);
    void invoke("desktop_alert",{title,body}).catch(()=>{});
  };

  useEffect(()=>{
    if(!configured)return;
    void invoke("monitor_alerts",{enabled:alertsEnabled,limit,group:watchGroup})
      .then(()=>setNotice("")).catch(e=>setNotice(String(e)));
  },[configured,alertsEnabled,limit,watchGroup,revision]);
  useEffect(()=>{
    if(tab!=="settings")return;
    const read=()=>invoke<string[]>("alert_log").then(setMessages).catch(()=>{});
    void read();const id=setInterval(read,5000);return ()=>clearInterval(id);
  },[tab]);

  useEffect(() => {
    if (!stats) return;
    if (stats.services.game_dscp&&!editDscp.current) {
      if (stats.services.game_dscp_port) setDscpPort(stats.services.game_dscp_port);
      if (stats.services.game_dscp_ip) setDscpIp(stats.services.game_dscp_ip);
    }
    const wan = stats.wan_ip?.trim() || "";
    if (prevWanIpRef.current && !wan) {
      sendAlert("RouterPulse — WAN отвалился", "Пропал внешний IP на интерфейсе WAN");
    }
    prevWanIpRef.current = wan;

  }, [stats]);

  useEffect(() => {
    const list = stats?.devices || [];
    if (!list.length) return;
    const macs = new Set(list.map((d) => d.mac.toLowerCase()));
    if (knownMacsRef.current === null) {
      knownMacsRef.current = macs;
      return;
    }
    for (const d of list) {
      const m = d.mac.toLowerCase();
      if (!knownMacsRef.current.has(m)) {
        knownMacsRef.current.add(m);
        sendAlert(
          "RouterPulse — Новое устройство",
          `${d.hostname || d.ip || d.mac} (${d.ip})`
        );
      }
    }
  }, [stats?.devices]);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmReboot, setConfirmReboot] = useState(false);

  const prevWan = useRef<{ rx: number; tx: number; ts: number } | null>(null);

  const [rxHistory, setRxHistory] = useState<number[]>(Array(28).fill(0));
  const [txHistory, setTxHistory] = useState<number[]>(Array(28).fill(0));
  const [rxSpeed, setRxSpeed] = useState(0);
  const [txSpeed, setTxSpeed] = useState(0);

  const toggleTheme = () => {
    const next = light ? "dark" : "light";
    setTheme(next);
    localStorage.setItem("rp_theme", next);
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const changeLock=async(enabled:boolean,mode=policy,ask=true)=>{
    const minutes=mode==="30"?30:mode==="10"?10:0;
    if(enabled&&ask&&!window.confirm("Разрешить изменения "+(minutes?"на "+minutes+" мин":"до выхода")+"? Это влияет на настоящий роутер."))return;
    try{await invoke("allow_changes",{enabled,minutes});unlock(!enabled?0:minutes?Date.now()+minutes*60000:Infinity)}
    catch(e){setNotice(String(e))}
  };
  useEffect(()=>{if(configured&&policy==="always")void changeLock(true,policy,false)},[configured,policy]);
  useEffect(()=>{
    document.querySelector("main")?.scrollTo(0,0);
    if(tab!=="tools")setWifiList(null);

  },[tab]);
  useEffect(()=>{
    if(!wifiList)return;
    const id=setTimeout(()=>setWifiList(null),60000);
    return ()=>clearTimeout(id);
  },[wifiList]);
  const openExternal = (url: string) => {
    invoke("open_url", { url }).catch(() => {});
  };

  useEffect(() => {
    Promise.all([
      invoke<RouterConfig | null>("get_saved_config"),
      invoke<boolean>("get_autostart").catch(() => false),
    ])
      .then(([saved, auto]) => {
        setAutostart(auto);
        if (saved && saved.host) {
          setCfg(savedCfg.current = {
            ...DEFAULT_CFG,
            ...saved,
            device_names: saved.device_names ?? {},
          });
          trackHost(saved.host);setConfigured(true);
        }
      })
      .finally(() => setLoadingCfg(false));
  }, []);

  const handleCheckUpdate = async (silent = false) => {
    setCheckingUpdate(true);
    try {
      const info = await invoke<AppUpdateInfo>("check_app_update");
      setUpdateInfo(info);
      if (!silent) {
        showToast(
          info.has_update
            ? `Доступна новая версия v${info.latest_version}!`
            : `Установлена последняя версия v${info.current_version}`
        );
      }
    } catch (e) {
      if (!silent) showToast(`Ошибка проверки: ${e}`);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleApplyUpdate = () => openExternal("https://github.com/dmitrymx/RouterPulse/releases");

  useEffect(() => {
    if (autoCheckUpdate) {
      handleCheckUpdate(true);
    }
  }, []);

  useEffect(()=>{
    const id=setInterval(()=>nowAt(Date.now()),1000);return ()=>clearInterval(id);
  },[]);
  const fresh=!!stats&&!sshError&&clock-lastSeen<12500;
  const [apiTime,apiAt]=useState(0);
  const apiFresh=!!conns&&clock-apiTime<13000;
  const vpnUdp=useMemo(()=>!proxies||!conns||!apiFresh?null:conns.connections.filter(c=>
    (!gameIp||c.source_ip===gameIp)&&c.network.toLowerCase()==="udp"&&route(c,proxies)==="VPN"),[proxies,conns,gameIp,apiFresh]);
  const session=useSession(cfg,gameIp,vpnUdp?.length??null,tab==="settings");
  const recording=!!session.started;
  useEffect(()=>{
    if(!vpnUdp)return;
    const added=vpnUdp.filter(c=>!previous.current.has(c.id));
    previous.current=new Set(vpnUdp.map(c=>c.id));
    if(!watch||!gameIp||!added.length)return;
    const lines=added.map(c=>new Date().toLocaleTimeString()+" · "+c.source_ip+" → "+(c.host||c.dst_ip)+":"+c.dst_port+" · "+c.chains.join(" ← "));
    addEvent(old=>[...lines,...old].slice(0,40));
    sendAlert("UDP через VPN",lines[0]);
  },[vpnUdp,watch,gameIp]);
  const refreshProxies = async (c = cfg) => {
    const gen=generation.current;
    try {
      const p = await invoke<ProxiesResponse>("get_proxies", { cfg: c });
      if(gen!==generation.current)return;
      setProxies(p);
      if (p.groups.length > 0) {
        const preferred =
          p.groups.find((g) => g.group_type === "Selector") ?? p.groups[0];
        setSelectedGroup(old=>p.groups.some(g=>g.name===old)?old:preferred.name);
      }
    } catch { if(gen===generation.current)setProxies(null); }
    try {
      const secs = await invoke<ForkopSectionInfo[]>("get_forkop_sections", { cfg: c });
      if(gen===generation.current)setSections(secs);
    } catch {
      if(gen===generation.current)setSections([])
    }
  };

  const refreshAll = async (c = cfg) => {
    if (document.hidden || polling.current) return;
    polling.current=true;
    const gen=generation.current;
    try {
    try {
      const s = await invoke<RouterStats>("fetch_router_stats", { cfg: c });
      if(gen!==generation.current)return;
      seenAt(Date.now()); setSshError(null);
      const now = Date.now();
      if (prevWan.current) {
        const dt = Math.max(0.5, (now - prevWan.current.ts) / 1000);
        const drx = Math.max(0, s.wan_rx_bytes - prevWan.current.rx) / dt;
        const dtx = Math.max(0, s.wan_tx_bytes - prevWan.current.tx) / dt;
        setRxSpeed(drx);
        setTxSpeed(dtx);
        setRxHistory((h) => [...h.slice(1), drx]);
        setTxHistory((h) => [...h.slice(1), dtx]);
      }
      prevWan.current = { rx: s.wan_rx_bytes, tx: s.wan_tx_bytes, ts: now };
      history.add(s);setStats(s);
    } catch (e) {
      if(gen!==generation.current)return;
      history.add(null);prevWan.current=null;setStats(null);setRxSpeed(0);setTxSpeed(0);
      setRxHistory(Array(28).fill(0));setTxHistory(Array(28).fill(0));
      setSshError(String(e));
    }

    try {
      const cn = await invoke<ConnectionsSnapshot>("get_connections", { cfg: c });
      if(gen===generation.current){setConns(cn);apiAt(Date.now())}
    } catch { if(gen===generation.current)setConns(null); }
    } finally {polling.current=false}
  };

  useEffect(() => {
    if (!configured || tab === "settings" || historyHost!==cfg.host) return;
    const gen=generation.current;
    const poll=async()=>{
      if(!document.hidden){void refreshAll(cfg);return}
      if((!recording&&(!watch||!gameIp))||polling.current)return;
      polling.current=true;
      try{
        const data=await invoke<ConnectionsSnapshot>("get_connections",{cfg});
        if(gen===generation.current){setConns(data);apiAt(Date.now())}
      }catch{if(gen===generation.current)setConns(null)}
      finally{polling.current=false}
    };
    poll();void refreshProxies(cfg);
    const id=setInterval(poll,3000);
    const nodes=setInterval(()=>{if(!document.hidden)void refreshProxies(cfg)},60000);
    document.addEventListener("visibilitychange",poll);
    return ()=>{generation.current++;clearInterval(id);clearInterval(nodes);document.removeEventListener("visibilitychange",poll)};
  }, [configured,cfg,tab,watch,gameIp,historyHost,recording]);

  const handleSaveAndConnect = async () => {
    if(!/^[a-z0-9][a-z0-9.-]*$/i.test(cfg.host)||!/^[a-z0-9_][a-z0-9_-]*$/i.test(cfg.username)||![cfg.ssh_port,cfg.clash_port].every(n=>Number.isInteger(n)&&n>0&&n<=65535)){
      setTestRes({ssh_ok:false,clash_ok:false,router_hostname:"",clash_version:"",error:"Проверьте адрес без http://, имя пользователя и порты 1–65535."});return
    }
    setTesting(true);
    setTestRes(null);
    try {
      const res = await invoke<ConnectionTestResult>("test_connection", { cfg });
      setTestRes(res);
      if (res.ssh_ok) {
        await invoke("save_router_config", { cfg });
        if(savedCfg.current.host!==cfg.host){setWatchGroup("");localStorage.removeItem("rp-group")}
        if(policy!=="always")void changeLock(false);
        restartMonitor(v=>v+1);
        savedCfg.current=cfg;trackHost(cfg.host);
        editDscp.current=false;setDelays({});setStats(null);setProxies(null);setConns(null);setGaming(null);setSelectedGroup("");
        setJitterRes(null);logPing([]);addEvent([]);previous.current.clear();seenAt(0);
        knownMacsRef.current=null;prevWan.current=null;prevWanIpRef.current=null;
        setSshError(null);
        setConfigured(true);
        setTab("dashboard");
        showToast("Подключено к роутеру!");
      }
    } catch (e) {
      setTestRes({
        ssh_ok: false,
        clash_ok: false,
        router_hostname: "",
        clash_version: "",
        error: String(e),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleToggleAutostart = async () => {
    const next = !autostart;
    try {
      await invoke("set_autostart", { enable: next });
      setAutostart(next);
      showToast(next ? "Автозапуск включён" : "Автозапуск отключён");
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    }
  };

  const activeGroup = useMemo(
    () => proxies?.groups.find((g) => g.name === selectedGroup) ?? null,
    [proxies, selectedGroup]
  );

  const visibleNodes = useMemo(() => {
    if (!activeGroup || !proxies) return [];
    const q = vpnSearch.trim().toLowerCase();
    let list = activeGroup.all.filter((n) => !q || n.toLowerCase().includes(q));
    if (sortByPing) {
      list = [...list].sort((a, b) => {
        const da = a in delays ? delays[a] : proxies.nodes[a]?.delay ?? undefined;
        const db = b in delays ? delays[b] : proxies.nodes[b]?.delay ?? undefined;
        const va = typeof da === "number" ? da : 999999;
        const vb = typeof db === "number" ? db : 999999;
        return va - vb;
      });
    }
    return list.sort((a,b)=>Number(stars.includes(b))-Number(stars.includes(a)));
  }, [activeGroup, proxies, vpnSearch, sortByPing, delays, stars]);

  const handlePingGroup = async () => {
    if (!activeGroup) return;
    setPinging(true);
    try {
      const res = await invoke<Record<string, number | null>>("ping_proxies", {
        cfg,
        names: activeGroup.all,
      });
      setDelays((prev) => ({ ...prev, ...res }));
      showToast(`Пинг завершён (${activeGroup.all.length} узлов)`);
    } catch (e) {
      showToast(`Ошибка пинга: ${e}`);
    } finally {
      setPinging(false);
    }
  };

  const handlePickFastest = async () => {
    if (!activeGroup || !proxies) return;
    let bestName: string | null = null;
    let bestDelay = Infinity;
    for (const name of activeGroup.all) {
      if (/^(direct|reject|block|selector|urltest|fallback|loadbalance)$/i.test(proxies.nodes[name]?.proxy_type||""))continue;
      const d = name in delays ? delays[name] : proxies.nodes[name]?.delay;
      if (typeof d === "number" && d > 0 && d < bestDelay) {
        bestDelay = d;
        bestName = name;
      }
    }
    if (!bestName) {
      showToast("Сначала нажми «Быстрый пинг»");
      return;
    }
    await handleSelectProxy(bestName);
  };

  const handleSelectProxy = async (proxyName: string) => {
    if (!activeGroup||switching) return;
    if(activeGroup.now===proxyName){showToast("Этот узел уже выбран");return}
    if(!writable){showToast("Разрешите изменения в боковом меню");return}
    if(!window.confirm("Переключить "+activeGroup.name+" на "+proxyName+"? Активные соединения могут прерваться."))return;
    switchBusy(true);
    try {
      await invoke("select_proxy", {
        cfg,
        group: activeGroup.name,
        proxy: proxyName,
      });
      await refreshProxies();
      showToast(`Сервер: ${proxyName}`);
    } catch (e) {
      showToast(`Ошибка переключения: ${e}`);
    } finally {switchBusy(false)}
  };

  const handleToggleService = async (
    service: "forkop" | "sqm" | "zapret",
    enable: boolean
  ) => {
    if(!window.confirm((enable?"Включить ":"Выключить ")+service+"? Соединения могут прерваться."))return;
    setBusyMsg(`${enable ? "Включаю" : "Выключаю"} ${service.toUpperCase()}...`);
    try {
      await invoke("toggle_service", { cfg, service, enable });
      await refreshAll();
      if (service === "forkop") await refreshProxies();
      showToast(`${service.toUpperCase()}: ${enable ? "включён" : "выключен"}`);
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleUpdateSub = async () => {
    if(!window.confirm("Обновить подписку Forkop? Список серверов может измениться."))return;
    setBusyMsg("Запускаю обновление подписки Forkop...");
    try {
      await invoke("update_forkop_subscription", { cfg });
      showToast("Подписка обновляется в фоне на роутере");
      setTimeout(() => refreshProxies(), 4500);
    } catch (e) {
      showToast(`Ошибка обновления: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleOpenLogs = async () => {
    setBusyMsg("Загружаю логи Forkop...");
    try {
      const text = await invoke<string>("get_forkop_logs", { cfg });
      setLogsModal(text || "Логи пусты");
    } catch (e) {
      showToast(`Ошибка логов: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRestartForkop = async () => {
    if(!window.confirm("Перезапустить прокси? VPN временно отключится."))return;
    setBusyMsg("Перезапускаю прокси…");
    try {
      await invoke("restart_forkop", { cfg });
      showToast("Команда перезапуска выполнена");
      setTimeout(() => {
        refreshAll();
        refreshProxies();
      }, 2500);
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleReboot = async () => {
    setConfirmReboot(false);
    setBusyMsg("Перезагружаю роутер...");
    try {
      await invoke("reboot_router", { cfg });
      showToast("Роутер ушёл в перезагрузку");
    } catch (e) {
      showToast(`Перезагрузка не подтверждена: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleCloseConn = async (id: string) => {
    try {
      await invoke("close_connection", { cfg, id });
      const cn = await invoke<ConnectionsSnapshot>("get_connections", { cfg });
      setConns(cn);
      showToast("Соединение закрыто");
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    }
  };

  const handleCloseAllConns = async () => {
    try {
      await invoke("close_all_connections", { cfg });
      const cn = await invoke<ConnectionsSnapshot>("get_connections", { cfg });
      setConns(cn);
      showToast("Все соединения VPN сброшены");
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    }
  };

  const handleWake = async (mac: string, label: string) => {
    try {
      await invoke("wake_on_lan", { cfg, mac });
      showToast(`Magic Packet отправлен на ${label}`);
    } catch (e) {
      showToast(`Ошибка WoL: ${e}`);
    }
  };

  const handleToggleBlock = async (mac: string, block: boolean) => {
    setBusyMsg(block ? "Ставлю интернет на паузу..." : "Снимаю паузу...");
    try {
      const msg = await invoke<string>("set_device_block", { cfg, mac, block });
      await refreshAll();
      showToast(msg);
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleToggleNight = async (mac: string) => {
    setBusyMsg("Настраиваю ночной режим (22:30–07:30)...");
    try {
      const msg = await invoke<string>("set_night_schedule", {
        cfg,
        mac,
        enable: true,
      });
      showToast(msg);
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handlePinIp = async (mac: string, ip: string, name: string) => {
    setBusyMsg(`Закрепляю IP ${ip}...`);
    try {
      const msg = await invoke<string>("pin_static_ip", { cfg, mac, ip, name });
      showToast(msg);
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleBackup = async () => {
    setBusyMsg("Создаю бэкап конфигов OpenWrt...");
    try {
      const savedPath = await invoke<string>("backup_router_config", { cfg });
      showToast(`Бэкап сохранён: ${savedPath}`);
    } catch (e) {
      showToast(`Ошибка бэкапа: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleAddRule = async (sectionId: string, val: string) => {
    if (!val.trim()) return;
    setBusyMsg(`Добавляю ${val.trim()} в ${sectionId} и применяю reload...`);
    try {
      const msg = await invoke<string>("add_forkop_rule", {
        cfg,
        section: sectionId,
        value: val.trim(),
      });
      setRuleInput("");
      showToast(msg);
      await refreshProxies();
    } catch (e) {
      showToast(`Ошибка: ${e}`);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleScanGaming = async () => {
    setPanel("Серверы");setGaming(null);setGamingBusy(true);
    try {
      const snap = await invoke<GamingSnapshot>("fetch_gaming_snapshot", {
        cfg,
        filterIp: gameIp,geo,
      });
      setGaming(snap);
    } catch (e) {
      showToast(`Ошибка сканирования: ${e}`);
    } finally {
      setGamingBusy(false);
    }
  };

  const handleRunSpeedtest = async () => {
    setSpeedBusy(true);
    try {
      const res = await invoke<SpeedtestResult>("run_speedtest", {
        cfg,
        server: speedServer,
      });
      setSpeedHistory((prev) => {
        const next = [res, ...prev].slice(0, 15);
        localStorage.setItem("rp_speed_history", JSON.stringify(next));
        return next;
      });
      showToast(
        `Готово: ↓ ${res.download_mbps.toFixed(1)} / ↑ ${res.upload_mbps.toFixed(1)} Мбит/с`
      );
    } catch (e) {
      showToast(`Ошибка замера: ${e}`);
    } finally {
      setSpeedBusy(false);
    }
  };

  const handleMeasureJitter = async (target: string, extended=false) => {
    setPanel("Диагностика");
    setJitterBusy(true);setJitterRes(null);
    try {
      const res = await invoke<JitterResult>("measure_jitter", { cfg, target, extended });
      setJitterRes(res);logPing(h=>[{...res,stamp:new Date().toLocaleTimeString()},...h].slice(0,30));
    } catch (e) {
      showToast(`Ошибка теста: ${e}`);
    } finally {
      setJitterBusy(false);
    }
  };

  const handleDiag = async (kind: string, target = "") => {
    setDiagBusy(true);
    setDiagOut("Выполняю команду на роутере...");
    try {
      const out = await invoke<string>("run_diagnostic", { cfg, kind, target });
      setDiagOut(out || "Готово (пустой вывод)");
    } catch (e) {
      setDiagOut(`Ошибка: ${e}`);
    } finally {
      setDiagBusy(false);
    }
  };

  const saveCustomDeviceName = async (ip: string) => {
    const nextNames = { ...cfg.device_names };
    if (editNameVal.trim()) nextNames[ip] = editNameVal.trim();
    else delete nextNames[ip];
    const nextCfg = { ...cfg, device_names: nextNames };
    savedCfg.current=nextCfg;setCfg(nextCfg);
    setEditingIp(null);
    await invoke("save_router_config", { cfg: nextCfg }).catch(() => {});
  };

  const connsByIp = useMemo(() => {
    const map: Record<string, ActiveConnection[]> = {};
    for (const c of conns?.connections ?? []) {
      if (!c.source_ip) continue;
      (map[c.source_ip] ??= []).push(c);
    }
    return map;
  }, [conns]);

  const filteredDevices = useMemo(() => {
    const q = deviceSearch.trim().toLowerCase();
    return (stats?.devices ?? []).filter((d) => {
      if (onlyOnline && !d.online) return false;
      if (!q) return true;
      const custom = cfg.device_names[d.ip] ?? "";
      return (
        d.ip.includes(q) ||
        d.mac.toLowerCase().includes(q) ||
        d.hostname.toLowerCase().includes(q) ||
        custom.toLowerCase().includes(q)
      );
    });
  }, [stats, deviceSearch, onlyOnline, cfg.device_names]);

  // Theme helper classes
  const bgApp = light ? "bg-[#f3f5f9] text-slate-900" : "bg-[#090d16] text-slate-100";
  const bgSidebar = light
    ? "border-slate-200/90 bg-white/95"
    : "border-white/[0.06] bg-[#0c111d]";
  const card = light
    ? "border-slate-200/90 bg-white shadow-sm"
    : "border-white/[0.07] bg-[#101624]/85 backdrop-blur";
  const subCard = light
    ? "border-slate-200/80 bg-slate-50"
    : "border-white/[0.05] bg-[#090d16]/75";
  const inputCls = light
    ? "border-slate-300 bg-white text-slate-900 focus:border-blue-500"
    : "border-white/10 bg-[#090d16] text-white focus:border-blue-500";
  const textMain = light ? "text-slate-900" : "text-white";
  const textMuted = light ? "text-slate-600" : "text-slate-400";

  if (loadingCfg) {
    return (
      <div className={`flex h-screen items-center justify-center ${bgApp}`}>
        Загрузка RouterPulse...
      </div>
    );
  }

  // Setup / Settings screen
  if (!configured || tab === "settings") {
    return (
      <div
        className={`flex h-screen overflow-y-auto items-start justify-center p-5 ${
          light
            ? "bg-gradient-to-br from-slate-100 via-blue-50/40 to-emerald-50/40"
            : "bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#131d35] via-[#090d16] to-[#070a11]"
        }`}
      >
        <div
          className={`my-auto w-full max-w-lg rounded-2xl border p-6 shadow-xl ${card} ${textMain}`}
        >
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-emerald-500 text-white shadow-lg shadow-blue-500/25">
                <Router className="h-5 w-5" />
              </div>
              <div>
                <h1 className={`text-lg font-semibold ${textMain}`}>
                  RouterPulse
                </h1>
                <p className={`text-xs ${textMuted}`}>
                  Подключение к OpenWrt
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={toggleTheme}
                title="Сменить тему"
                className={`rounded-lg p-2 ${textMuted} hover:bg-slate-500/10`}
              >
                {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>
              {configured && (
                <button
                  onClick={() => {setCfg(savedCfg.current); setTab("dashboard")}}
                  className={`rounded-lg px-3 py-1.5 text-xs ${textMuted} hover:bg-slate-500/10`}
                >
                  Назад
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-3 gap-3">
              <details className="col-span-3 mb-2 rounded-xl border border-blue-500/20 bg-blue-500/5 p-3 text-xs leading-5">
            <summary className="cursor-pointer font-semibold">Первый запуск · как подключиться</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li>Подключитесь к своей локальной сети. Укажите адрес OpenWrt и порт SSH.</li>
              <li>Для нового роутера откройте PowerShell или Терминал и введите <code className="select-all">ssh -p {cfg.ssh_port} {cfg.username}@{cfg.host}</code>. Сверьте отпечаток ключа с доверенным источником до подтверждения. Завершите сеанс командой exit.</li>
              <li>Введите пароль роутера. Clash API нужен только для функций прокси. Используйте его в доверенной сети.</li>
              <li>После сохранения профиль защищён средствами системы. По умолчанию включено наблюдение.</li>
            </ol>
          </details>
          <div className="col-span-2">
                <label className={`mb-1 block text-xs ${textMuted}`}>
                  IP роутера
                </label>
                <input
                  value={cfg.host}
                  onChange={(e) => setCfg({ ...cfg, host: e.target.value })}
                  placeholder="192.168.1.1"
                  className={`w-full rounded-xl border px-3 py-2 outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className={`mb-1 block text-xs ${textMuted}`}>
                  SSH порт
                </label>
                <input
                  type="number"
                  value={cfg.ssh_port}
                  onChange={(e) =>
                    setCfg({ ...cfg, ssh_port: Number(e.target.value) || 22 })
                  }
                  className={`w-full rounded-xl border px-3 py-2 outline-none ${inputCls}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={`mb-1 block text-xs ${textMuted}`}>
                  Логин LuCI / SSH
                </label>
                <input
                  value={cfg.username}
                  onChange={(e) => setCfg({ ...cfg, username: e.target.value })}
                  placeholder="root"
                  className={`w-full rounded-xl border px-3 py-2 outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className={`mb-1 block text-xs ${textMuted}`}>
                  Пароль от LuCI / SSH
                </label>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    value={cfg.password}
                    onChange={(e) =>
                      setCfg({ ...cfg, password: e.target.value })
                    }
                    placeholder="Введите пароль"
                    className={`w-full rounded-xl border py-2 pl-3 pr-9 outline-none ${inputCls}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPass ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={`mb-1 block text-xs ${textMuted}`}>
                  Clash API порт
                </label>
                <input
                  type="number"
                  value={cfg.clash_port}
                  onChange={(e) =>
                    setCfg({
                      ...cfg,
                      clash_port: Number(e.target.value) || 9090,
                    })
                  }
                  className={`w-full rounded-xl border px-3 py-2 outline-none ${inputCls}`}
                />
              </div>
              <div className="col-span-2">
                <label className={`mb-1 block text-xs ${textMuted}`}>
                  Clash Secret (если задан)
                </label>
                <input
                  type="password"
                  value={cfg.clash_secret}
                  onChange={(e) =>
                    setCfg({ ...cfg, clash_secret: e.target.value })
                  }
                  placeholder="Необязательно"
                  className={`w-full rounded-xl border px-3 py-2 outline-none ${inputCls}`}
                />
              </div>
            </div>

            <div
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${subCard}`}
            >
              <span className={`text-xs ${textMain}`}>
                Запускать при входе в систему
              </span>
              <button
                type="button"
                onClick={handleToggleAutostart}
                className={`relative h-5 w-9 rounded-full transition ${
                  autostart ? "bg-emerald-500" : "bg-slate-400/50"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${
                    autostart ? "left-4.5" : "left-0.5"
                  }`}
                />
              </button>
            </div>

            <section className={`space-y-3 rounded-xl border p-3 text-xs ${subCard}`}>
              <label className="flex items-center justify-between gap-2">Доступ к изменениям
              <select value={policy} className={`rounded-lg border p-2 ${inputCls}`} onChange={e=>{
                const next=e.target.value;
                if(next==="always"&&!confirm("Открывать управление при каждом запуске без таймера? Любой за этим компьютером сможет менять настройки роутера."))return;
                localStorage.setItem("rp-policy",next);setPolicy(next);
                if(next!=="always")void changeLock(false,next)
              }}>
              <option value="10">10 минут</option><option value="30">30 минут</option><option value="session">До выхода</option><option value="always">Всегда разрешать</option>
              </select></label>
              <p className={textMuted}>{policy==="always"?"Автоблокировка выключена. Замок в меню блокирует до перезапуска.":"Разрешите изменения кнопкой в боковом меню. Закрытие в трей не завершает работу."}</p>
              <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={alertsEnabled} onChange={e=>{setAlertsEnabled(e.target.checked);localStorage.setItem("rp_alerts",e.target.checked?"1":"0")}}/>Уведомления и фоновый контроль</label>
              {alertsEnabled&&<>
              <label className="flex items-center justify-between">Порог температуры
                <select className={`rounded-lg border p-2 ${inputCls}`} value={limit} onChange={e=>{setLimit(+e.target.value);localStorage.setItem("rp-heat",e.target.value)}}>{[60,65,70,75,80,85,90].map(t=><option key={t} value={t}>{t} °C</option>)}</select></label>
              <label className="flex items-center justify-between">Проверять VPN
                <select className={`max-w-[65%] rounded-lg border p-2 ${inputCls}`} value={watchGroup} onChange={e=>{setWatchGroup(e.target.value);localStorage.setItem("rp-group",e.target.value)}}>
                  <option value="">Не проверять</option>
                  {watchGroup&&!proxies?.groups.some(g=>g.name===watchGroup)&&<option value={watchGroup}>{watchGroup} · нет данных</option>}
                  {proxies?.groups.map(g=><option key={g.name} value={g.name}>{g.name}</option>)}
                </select></label>
              <p className={textMuted}>Примерно раз в минуту, включая трей. Для VPN выберите группу Clash. Проверка активного узла обращается к www.gstatic.com. После трёх ошибок придёт предупреждение, после восстановления — уведомление. Автопереключения нет.</p>
              <button className="rounded-lg bg-blue-600 px-3 py-2 text-white" onClick={()=>invoke("desktop_alert",{title:"RouterPulse",body:"Проверка уведомлений"}).then(()=>setNotice("Запрос передан системе. Проверьте центр уведомлений.")).catch(e=>setNotice(String(e)))}>Проверить уведомления</button>
              </>}
              {notice&&<p>{notice}</p>}
              {!!messages.length&&<details><summary>Журнал уведомлений · {messages.length}</summary><div className="max-h-32 overflow-y-auto">{messages.map((x,i)=><p key={i} className="mt-1 break-all">{new Date(Number(x.split("|")[0])*1000).toLocaleTimeString()} · {x.slice(x.indexOf("|")+1)}</p>)}</div></details>}
            </section>
            {testRes && (
              <div
                className={`space-y-1.5 rounded-xl border p-3 text-xs ${subCard}`}
              >
                <div className="flex items-center justify-between">
                  <span className={textMuted}>SSH (OpenWrt):</span>
                  <span
                    className={
                      testRes.ssh_ok
                        ? "font-medium text-emerald-500"
                        : "font-medium text-rose-500"
                    }
                  >
                    {testRes.ssh_ok
                      ? `OK (${testRes.router_hostname})`
                      : "Ошибка авторизации"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className={textMuted}>Clash API:</span>
                  <span
                    className={
                      testRes.clash_ok
                        ? "font-medium text-emerald-500"
                        : "font-medium text-amber-500"
                    }
                  >
                    {testRes.clash_ok
                      ? `OK (${testRes.clash_version})`
                      : "Недоступен"}
                  </span>
                </div>
                {testRes.error && (
                  <p className="pt-1 text-[11px] text-rose-500">
                    {testRes.error}
                  </p>
                )}
              </div>
            )}

            <button
              onClick={handleSaveAndConnect}
              disabled={testing}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-emerald-600 py-2.5 font-medium text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110 disabled:opacity-50"
            >
              {testing ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" /> Проверка связи...
                </>
              ) : (
                "Подключиться и сохранить"
              )}
            </button>

            <div
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${subCard}`}
            >
              <span className={`text-xs ${textMain}`}>
                Проверять обновления при запуске
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !autoCheckUpdate;
                  setAutoCheckUpdate(next);
                  localStorage.setItem("rp_auto_update", next ? "1" : "0");
                }}
                className={`relative h-5 w-9 rounded-full transition ${
                  autoCheckUpdate ? "bg-emerald-500" : "bg-slate-400/50"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${
                    autoCheckUpdate ? "left-4.5" : "left-0.5"
                  }`}
                />
              </button>
            </div>

            <div
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${subCard}`}
            >
              <div className="text-xs">
                <span className={textMain}>Версия: v2.0.0</span>
                {updateInfo?.has_update && (
                  <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-500">
                    Доступна v{updateInfo.latest_version}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {updateInfo?.has_update && (
                  <button
                    type="button"
                    onClick={handleApplyUpdate}

                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    Релизы
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCheckUpdate(false)}
                  disabled={checkingUpdate}
                  className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-500 hover:bg-blue-500/20 disabled:opacity-50"
                >
                  {checkingUpdate ? "..." : "Проверить"}
                </button>
              </div>
            </div>

            {/* About Developer */}
            <div
              className={`mt-3 rounded-xl border px-3.5 py-2.5 text-[11px] ${subCard}`}
            >
              <div className={`font-medium ${textMain}`}>
                О разработчике: Максимов Д.А.
              </div>
              <div className={`mt-1 flex items-center gap-3 ${textMuted}`}>
                <button
                  onClick={() => openExternal("https://t.me/dmitrymx")}
                  className="text-blue-500 hover:underline"
                >
                  Telegram: @dmitrymx
                </button>
                <span>•</span>
                <button
                  onClick={() => openExternal("https://mxmvdev.ru")}
                  className="text-blue-500 hover:underline"
                >
                  mxmvdev.ru
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const memUsedPct = stats?.mem_total_kb
    ? Math.round(
        ((stats.mem_total_kb - stats.mem_avail_kb) / stats.mem_total_kb) * 100
      )
    : 0;
  const onlineCount = stats?.devices.filter((d) => d.online).length ?? 0;
  const engineLabel =
    stats?.proxy_engine === "forkop"
      ? "Forkop"
      : stats?.proxy_engine === "podkop"
      ? "Podkop"
      : stats?.proxy_engine === "nikki"
      ? "Nikki"
      : stats?.proxy_engine === "mihomo"
      ? "Mihomo"
      : stats?.proxy_engine === "homeproxy"
      ? "HomeProxy"
      : ({"passwall":"PassWall","passwall2":"PassWall 2","openclash":"OpenClash","xray":"Xray","sing-box":"sing-box"} as Record<string,string>)[stats?.proxy_engine||""]||"VPN";
  const rulesSupported=["forkop","podkop"].includes(stats?.proxy_engine||"");
  const engineControl=rulesSupported||["nikki","mihomo","homeproxy","sing-box"].includes(stats?.proxy_engine||"");
  const supports=(key:string)=>stats?.features?.includes(key)??false;

  return (
    <div className={`pulse flex h-screen ${light?"day":"night"} ${bgApp}`}>
      {/* Sidebar */}
      <aside className={`flex w-56 shrink-0 flex-col overflow-y-auto border-r p-4 ${bgSidebar}`}>
        <div className="mb-6 flex items-center gap-2.5 px-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-emerald-500 text-white shadow-md shadow-blue-500/20">
            <Router className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className={`truncate text-sm font-semibold ${textMain}`}>
              RouterPulse <small className="opacity-60">2.0</small>
            </div>
            <div className={`truncate text-[11px] ${textMuted}`}>
              <button title="Скрыть или показать IP на обзоре" onClick={()=>{localStorage.setItem("lab-mask",privateIp?"0":"1");mask(!privateIp)}}>{privateIp?"Показать IP":stats?.wan_ip || cfg.host}</button>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 text-sm">
          {[
            { id: "dashboard", label: "Обзор", icon: Activity },
            { id: "history", label:"История",icon:ChartColumn },
            { id: "gaming", label: "Гейминг", icon: Gamepad2 },
            { id: "vpn", label: engineLabel==="VPN"?"VPN":`VPN / ${engineLabel}`, icon: Globe },
            {
              id: "devices",
              label: `Устройства (${onlineCount})`,
              icon: Laptop,
            },
            { id: "tools", label: "Инструменты", icon: Wrench },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id} aria-current={active?"page":undefined}
                onClick={() => setTab(item.id as Tab)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 font-medium transition ${
                  active
                    ? light
                      ? "bg-blue-50 text-blue-600 ring-1 ring-blue-500/20"
                      : "bg-gradient-to-r from-blue-500/20 to-emerald-500/10 text-blue-300 ring-1 ring-blue-500/25"
                    : `${textMuted} hover:bg-slate-500/10`
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>
        {recording&&<button className="mb-1 rounded-xl bg-teal-500/10 px-2 py-2 text-xs font-medium text-teal-600" onClick={()=>{setPanel("Диагностика");setTab("gaming")}}>● Сеанс · {session.rows.length}</button>}
        <button className={"lockbox "+(writable?"editing":"")} onClick={()=>changeLock(!writable)} aria-pressed={writable}>
          {writable?<LockKeyholeOpen size={16}/>:<LockKeyhole size={16}/>}
          <span>{writable?(unlockedUntil===Infinity?"Управление":"Управление · "+Math.ceil((unlockedUntil-clock)/60000)+" мин"):"Наблюдение"}<small>{writable?"Заблокировать":"Разрешить изменения"}</small></span>
        </button>
        <div
          className={`space-y-1 border-t pt-3 ${
            light ? "border-slate-200" : "border-white/[0.06]"
          }`}
        >
          {updateInfo?.has_update && (
            <button
              onClick={handleApplyUpdate}

              className="mb-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-medium text-white shadow hover:bg-emerald-500 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Релизы на GitHub</button>
          )}
          <button
            onClick={toggleTheme}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs ${textMuted} hover:bg-slate-500/10`}
          >
            {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            {light ? "Тёмная тема" : "Светлая тема"}
          </button>
          <button
            onClick={() => setTab("settings")}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs ${textMuted} hover:bg-slate-500/10`}
          >
            <Settings className="h-4 w-4" /> Настройки
          </button>
          <button
            disabled={!writable||!fresh} onClick={() => setConfirmReboot(true)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-rose-500 hover:bg-rose-500/10"
          >
            <Power className="h-4 w-4" /> Перезагрузить
          </button>

          <div className="px-3 pt-2 text-[10px] text-slate-500">
            <div>Максимов Д.А.</div>
            <button
              onClick={() => openExternal("https://mxmvdev.ru")}
              className="text-blue-500/80 hover:underline"
            >
              mxmvdev.ru
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`relative min-w-0 flex-1 overflow-y-auto p-6 ${
          light
            ? "bg-[#f3f5f9]"
            : "bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-[#111a2e]/50 via-[#090d16] to-[#090d16]"
        }`}
      >
        {sshError && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
            <span>SSH: {sshError}</span>
            <button
              onClick={() => setTab("settings")}
              className="rounded-lg bg-rose-500/20 px-2.5 py-1 font-medium hover:bg-rose-500/30"
            >
              Настройки связи
            </button>
          </div>
        )}

        {busyMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-500">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            {busyMsg}
          </div>
        )}

        {tab==="history"&&<History history={history} card={card} muted={textMuted} now={clock} stats={fresh?stats:null} engine={engineLabel} api={apiFresh}/>}
        {/* DASHBOARD TAB */}
        {tab === "dashboard" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className={`text-xl font-semibold tracking-tight ${textMain}`}>
                    {stats?.hostname||"Роутер"}
                  </h2>
                  <span className={"rounded-full px-2.5 py-1 text-xs "+(fresh?"bg-emerald-500/15 text-emerald-600":"bg-amber-500/10 text-amber-600")}>
                    {fresh?"● Онлайн":sshError?"Нет связи":lastSeen?"Данные устарели":"Подключение…"}
                  </span>
                </div>
                <div
                  className={`mt-0.5 flex flex-wrap items-center gap-3 text-xs ${textMuted}`}
                >
                  <span>WAN: {stats?.wan_iface || "—"}</span>
                  {!privateIp && stats?.wan_ip && <span>IP: {stats.wan_ip}</span>}
                  <span>
                    Аптайм: {stats ? fmtUptime(stats.uptime_secs) : "—"}
                  </span>
                  {stats?.cpu_temp_c != null && (
                    <span className="flex items-center gap-1 font-medium text-amber-500">
                      <Thermometer className="h-3.5 w-3.5" />
                      {stats.cpu_temp_c.toFixed(0)}°C
                    </span>
                  )}
                </div>
              </div>
              {activeGroup && (
                <button
                  onClick={() => setTab("vpn")}
                  className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-500 transition hover:bg-emerald-500/20"
                >
                  <Shield className="h-4 w-4" />
                  <span className="max-w-[230px] truncate">
                    {activeGroup.now || "VPN активен"}
                  </span>
                </button>
              )}
            </div>

            <button onClick={()=>setTab("history")} className="summary-bar">
              <span><b>Состояние сети</b><small>{lastSeen?"Последний ответ · "+new Date(lastSeen).toLocaleTimeString():"Ожидание данных"}</small></span>
              <span><b>{fresh?(stats?.wan_ip?"IP получен":"Нет IPv4"):"—"}</b><small>Внешний интерфейс</small></span>
              <span><b>{apiFresh?"Доступен":"Нет данных"}</b><small>Clash API</small></span>
              <span><b>{vpnUdp?.length??"—"}</b><small>{gameIp?"VPN · UDP устройства":"UDP через VPN"}</small></span>
              <ArrowUpRight size={18}/>
            </button>
            {/* Speed Area Charts */}
            <div className="grid grid-cols-2 gap-4">
              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="mb-1 flex items-center justify-between">
                  <span className={`flex items-center gap-1.5 text-xs ${textMuted}`}>
                    <ArrowDown className="h-4 w-4 text-emerald-500" /> Входящая
                  </span>
                  <span className="text-lg font-semibold text-emerald-500">
                    {fresh?fmtSpeed(rxSpeed):"—"}
                  </span>
                </div>
                <SmoothAreaChart data={rxHistory} color="#10b981" id="rxGrad" />
                <div className={`mt-1 text-right text-[11px] ${textMuted}`}>
                  Всего: {stats ? fmtBytes(stats.wan_rx_bytes) : "—"}
                </div>
              </div>

              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="mb-1 flex items-center justify-between">
                  <span className={`flex items-center gap-1.5 text-xs ${textMuted}`}>
                    <ArrowUp className="h-4 w-4 text-blue-500" /> Исходящая
                  </span>
                  <span className="text-lg font-semibold text-blue-500">
                    {fresh?fmtSpeed(txSpeed):"—"}
                  </span>
                </div>
                <SmoothAreaChart data={txHistory} color="#3b82f6" id="txGrad" />
                <div className={`mt-1 text-right text-[11px] ${textMuted}`}>
                  Всего: {stats ? fmtBytes(stats.wan_tx_bytes) : "—"}
                </div>
              </div>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-3 gap-4">
              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className={`flex items-center gap-2 text-xs ${textMuted}`}>
                  <Cpu className="h-4 w-4 text-indigo-500" /> <span title="Средняя системная нагрузка за минуту. Шкала до числа ядер, не процент CPU">Нагрузка · 1 мин {stats?.cpu_count ? " / "+stats.cpu_count+" яд." : ""}</span>
                </div>
                <div className={`mt-2 text-2xl font-semibold ${textMain}`}>
                  {stats ? stats.load_1m.toFixed(2) : "—"}
                </div>
                <div
                  className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${
                    light ? "bg-slate-200" : "bg-slate-800"
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-indigo-500 transition-all"
                    style={{
                      width: `${Math.min(100, stats?.cpu_count ? stats.load_1m * 100 / stats.cpu_count : 0)}%`,
                    }}
                  />
                </div>
              </div>

              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className={`flex items-center gap-2 ${textMuted}`}>
                    <HardDrive className="h-4 w-4 text-cyan-500" /> RAM / Flash
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      (stats?.flash_used_pct ?? 0) > 85
                        ? "text-rose-500"
                        : textMuted
                    }`}
                  >
                    Flash {fresh?stats?.flash_used_pct+"%":"—"}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className={`text-2xl font-semibold ${textMain}`}>
                    {fresh?memUsedPct+"%":"—"}
                  </span>
                  <span className={`text-xs ${textMuted}`}>
                    {stats
                      ? `${Math.round(
                          (stats.mem_total_kb - stats.mem_avail_kb) / 1024
                        )} / ${Math.round(stats.mem_total_kb / 1024)} МБ`
                      : ""}
                  </span>
                </div>
                <div
                  className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${
                    light ? "bg-slate-200" : "bg-slate-800"
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-cyan-500 transition-all"
                    style={{ width: `${fresh?memUsedPct+"%":"—"}` }}
                  />
                </div>
              </div>

              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className={`flex items-center gap-2 text-xs ${textMuted}`}>
                  <Wifi className="h-4 w-4 text-emerald-500" /> Соединения VPN
                </div>
                <div className={`mt-2 text-2xl font-semibold ${textMain}`}>
                  {apiFresh&&conns&&proxies?conns.connections.filter(c=>route(c,proxies)==="VPN").length:"—"}
                </div>
                <div className={`mt-1.5 text-[11px] ${textMuted}`}>
                  Онлайн устройств: {fresh?onlineCount:"—"}
                </div>
              </div>
            </div>

            {/* Service Toggles */}
            <div className={`rounded-2xl border p-4 ${card}`}>
              <h3 className={`mb-3 text-sm font-medium ${textMain}`}>
                Управление сервисами
              </h3>
              <div className="grid grid-cols-3 gap-3">
                {(
                  [
                    { key: "forkop", label: engineLabel==="VPN"?"VPN":`${engineLabel} (VPN)` },
                    { key: "sqm", label: "SQM QoS" },
                    { key: "zapret", label: "Zapret DPI" },
                  ] as const
                ).map((svc) => {
                  const on = stats?.services[svc.key] ?? false;
                  const available=svc.key==="forkop"?engineControl:supports(svc.key);
                  return (
                    <button
                      key={svc.key} disabled={!fresh||!!busyMsg||!writable||(svc.key==="forkop"?!engineControl:!supports(svc.key))}
                      title={!writable?"Включите управление в боковом меню":svc.label}
                      onClick={() => handleToggleService(svc.key, !on)}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                        on
                          ? light
                            ? "border-emerald-500/40 bg-emerald-50 text-emerald-700"
                            : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                          : `${subCard} ${textMuted} hover:border-slate-400/40`
                      }`}
                    >
                      <span className="text-xs font-semibold">
                        {svc.label}{!available&&<small className="block">Не обнаружено</small>}
                      </span>
                      <span
                        hidden={!available} className={`relative h-5 w-9 rounded-full transition ${
                          on ? "bg-emerald-500" : "bg-slate-400/50"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${
                            on ? "left-4.5" : "left-0.5"
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Physical Ports Link Speed */}
            {stats?.ports && stats.ports.length > 0 && (
              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className={`text-sm font-medium ${textMain}`}>
                    Порты роутера (скорость линка)
                  </h3>
                  <span className={`text-[11px] ${textMuted}`}>
                    100 Мбит/с подсвечивается оранжевым
                  </span>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {stats.ports.map((p) => {
                    const degraded = p.up && p.speed_mbps > 0 && p.speed_mbps < 1000;
                    return (
                      <div
                        key={p.name}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                          !p.up
                            ? `${subCard} ${textMuted} opacity-60`
                            : degraded
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-500"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            !p.up
                              ? "bg-slate-500"
                              : degraded
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                          }`}
                        />
                        <span className="font-semibold uppercase">{p.name}</span>
                        <span className="text-[11px]">
                          {!p.up
                            ? "нет кабеля"
                            : p.speed_mbps > 0
                            ? `${p.speed_mbps} Мбит/с${degraded ? " ⚠️" : ""}`
                            : "UP"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* AmneziaWG Peers */}
            <div className={`rounded-2xl border p-4 ${card}`}>
              <div className="mb-3 flex items-center justify-between">
                <h3
                  className={`flex items-center gap-2 text-sm font-medium ${textMain}`}
                >
                  <Smartphone className="h-4 w-4 text-blue-500" /> AmneziaWG
                  (awg0)
                </h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    stats?.services.awg0
                      ? "bg-emerald-500/15 text-emerald-500"
                      : "bg-slate-500/15 text-slate-400"
                  }`}
                >
                  {stats?.services.awg0 ? "Интерфейс поднят" : "Выключен"}
                </span>
              </div>
              {stats?.awg_peers.length ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {stats.awg_peers.map((p, idx) => {
                    const hs = fmtHandshake(p.latest_handshake);
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${subCard}`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              hs.active
                                ? "bg-emerald-500 shadow-sm shadow-emerald-500"
                                : "bg-slate-400"
                            }`}
                          />
                          <div>
                            <div className={`font-medium ${textMain}`}>
                              {p.name ? `${p.name} (${p.allowed_ips})` : p.allowed_ips}
                            </div>
                            <div className={`text-[11px] ${textMuted}`}>
                              Handshake: {hs.text}
                            </div>
                          </div>
                        </div>
                        <div className={`text-right text-[11px] ${textMuted}`}>
                          <div>↓ {fmtBytes(p.rx_bytes)}</div>
                          <div>↑ {fmtBytes(p.tx_bytes)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className={`text-xs ${textMuted}`}>Нет активных пиров</p>
              )}
            </div>
          </div>
        )}

        {/* GAMING TAB */}
        {tab === "gaming" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className={`text-xl font-semibold ${textMain}`}>
                  Игровые соединения
                </h2>
                <p className={`text-xs ${textMuted}`}>
                  {gameIp || "Все устройства"} · {vpnUdp?"UDP через VPN: "+vpnUdp.length:"VPN без данных"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleScanGaming}
                  disabled={gamingBusy}
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-md shadow-blue-600/20 hover:bg-blue-500 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${gamingBusy ? "animate-spin" : ""}`}
                  />
                  {gamingBusy ? "Сканирую..." : "Поиск игр"}
                </button>
                <button
                  onClick={() => handleMeasureJitter("1.1.1.1")}
                  disabled={jitterBusy||recording}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium ${card} hover:border-emerald-500/40 disabled:opacity-50`}
                >
                  {jitterBusy ? "Тест..." : "Ping 1.1.1.1"}
                </button>
              </div>
            </div>

            <nav aria-label="Гейминг" className={"lab-tabs "+(light?"lab-light":"")}>
              {["Маршруты","Диагностика","Серверы","Настройка сети"].map(label=>
                <button key={label} aria-pressed={panel===label} onClick={()=>setPanel(label)}>{label}</button>)}
            </nav>
            {panel==="Маршруты"&&<>
            <Monitor cfg={cfg} stats={stats} conns={apiFresh?conns:null} proxies={proxies} ip={gameIp} select={ip=>{
              localStorage.setItem("lab-device",ip);setGameIp(ip);previous.current.clear();addEvent([]);setGaming(null);watchVpn(false)
            }} card={card} muted={textMuted} light={light} ping={handleMeasureJitter} busy={jitterBusy||recording}/>
            <div className={`rounded-2xl border p-4 text-xs ${card}`}>
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" disabled={!gameIp} checked={watch&&!!gameIp} onChange={()=>{previous.current.clear();watchVpn(!watch)}}/>Записывать новые UDP-соединения через VPN {gameIp?"· "+gameIp:"· выберите устройство"}</label>
              <p className={"mt-2 "+textMuted}>До 40 событий за сеанс, включая свёрнутое окно. В настройках опрос приостановлен. Между опросами возможны пропуски.</p>
              {events.length>0&&<details className="mt-2"><summary className="cursor-pointer">Журнал · {events.length}</summary>{events.map((line,i)=><div className="break-all py-1" key={i}>{line}</div>)}</details>}
            </div>
            </>}
            {panel==="Диагностика"&&<>
              <Session session={session} ip={gameIp} card={card} muted={textMuted} busy={jitterBusy}/>
              <div className={`rounded-2xl border p-4 ${card}`}>
                <h3 className="text-sm font-semibold">Стабильность соединения</h3>
                <p className={"my-2 text-xs leading-5 "+textMuted}>Проверка с роутера до 1.1.1.1 помогает заметить скачки задержки. Потери в игре смотрите в её сетевой статистике. ICMP может идти другим маршрутом.</p>
                <button disabled={jitterBusy||recording} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50" onClick={()=>handleMeasureJitter("1.1.1.1",true)}>Длинный тест · 30 запросов</button>
              </div>
            {jitterBusy&&<p className="text-sm">Проверяю доступность с роутера…</p>}
            {pings.length>0&&<details className={`rounded-xl border p-3 text-xs ${card}`}><summary className="cursor-pointer">История ICMP · {pings.length}</summary>
              {pings.map((r,i)=><div key={i} className="mt-2">{r.stamp} · {r.target} · {r.received}/{r.sent} ответов · {r.received?r.avg_ms.toFixed(1)+" мс · джиттер "+r.jitter_ms.toFixed(1)+" мс":"нет ответа"}</div>)}</details>}
            {/* Packet Loss & Jitter Result */}
            {jitterRes && (
              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="mb-3 flex items-center justify-between">
                  <span className={`text-xs font-medium ${textMain}`}>
                    Тест стабильности до {jitterRes.target} ({jitterRes.received}/{jitterRes.sent} пакетов)
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      jitterRes.received === 0
                        ? "bg-slate-500/15 text-slate-400"
                        : jitterRes.loss_pct === 0
                        ? "bg-emerald-500/15 text-emerald-500"
                        : jitterRes.loss_pct <= 5
                        ? "bg-amber-500/15 text-amber-500"
                        : "bg-rose-500/15 text-rose-500"
                    }`}
                  >
                    {jitterRes.received === 0
                      ? "Нет ответов ICMP · причина неизвестна"
                      : jitterRes.loss_pct === 0
                      ? "В выборке нет потерь"
                      : jitterRes.loss_pct <= 5
                      ? "Есть небольшие потери"
                      : "Есть потери ICMP"}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-3 text-center">
                  <div className={`rounded-xl border p-3 ${subCard}`}>
                    <div className={`text-[11px] ${textMuted}`}>Потери</div>
                    <div
                      className={`mt-1 text-lg font-semibold ${
                        jitterRes.loss_pct === 0
                          ? "text-emerald-500"
                          : "text-rose-500"
                      }`}
                    >
                      {jitterRes.loss_pct.toFixed(1)}%
                    </div>
                  </div>
                  <div className={`rounded-xl border p-3 ${subCard}`}>
                    <div className={`text-[11px] ${textMuted}`}>Средний пинг</div>
                    <div className={`mt-1 text-lg font-semibold ${textMain}`}>
                      {jitterRes.received?jitterRes.avg_ms.toFixed(1)+" мс":"—"}
                    </div>
                  </div>
                  <div className={`rounded-xl border p-3 ${subCard}`}>
                    <div className={`text-[11px] ${textMuted}`}>Джиттер</div>
                    <div className="mt-1 text-lg font-semibold text-blue-500">
                      {jitterRes.received>1?jitterRes.jitter_ms.toFixed(1)+" мс":"—"}
                    </div>
                  </div>
                  <div className={`rounded-xl border p-3 ${subCard}`}>
                    <div className={`text-[11px] ${textMuted}`}>Мин / Макс</div>
                    <div className={`mt-1 text-sm font-semibold ${textMain}`}>
                      {jitterRes.received?jitterRes.min_ms.toFixed(0)+" / "+jitterRes.max_ms.toFixed(0)+" мс":"—"}
                    </div>
                  </div>
                </div>
              </div>
            )}

              {jitterRes&&jitterRes.samples?.length>0&&<div className={`rounded-2xl border p-4 text-xs ${card}`}>Задержка по ответам · мс
              <div className="mt-3 flex h-20 items-end gap-1">{jitterRes.samples.map((ms,i)=><div key={i} title={(i+1)+" · "+ms+" мс"} style={{height:Math.max(3,ms/Math.max(1,jitterRes.max_ms)*100)+"%"}} className={"flex-1 rounded-t "+(ms>jitterRes.avg_ms*1.5?"bg-amber-500":"bg-sky-500")}/>)}</div></div>}
            </>}
            {panel==="Настройка сети"&&<>
            {/* Game QoS: SQM Mode + Custom DSCP Priority */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className={`flex items-center justify-between rounded-2xl border p-4 ${card}`}>
                <div className="min-w-0 pr-3">
                  <div className={`text-sm font-semibold ${textMain}`}>
                    Режим SQM (CAKE)
                  </div>
                  <div className={`mt-0.5 text-[11px] ${textMuted}`}>
                    {stats?.services.sqm
                      ? "Игровой: стабильный пинг, без буферблоата"
                      : "Закачка: без лимита скорости (максимум канала)"}
                  </div>
                </div>
                <button
                  onClick={() => handleToggleService("sqm", !stats?.services.sqm)}
                  disabled={!fresh || !writable || !!busyMsg}
                  className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all disabled:opacity-50 ${
                    stats?.services.sqm
                      ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                      : "bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25"
                  }`}
                >
                  {stats?.services.sqm ? "Игровой (SQM)" : "Без лимита"}
                </button>
              </div>

              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold ${textMain}`}>
                      DSCP-приоритет игр (EF → CAKE Voice)
                    </div>
                    <div className={`mt-0.5 text-[11px] ${textMuted}`}>
                      Метка EF для исходящего UDP. Эффект зависит от настройки очередей.
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      if (!stats) return;
                      const next = !stats.services.game_dscp;
                      setBusyMsg(next ? "Включаю DSCP EF..." : "Отключаю DSCP...");
                      try {
                        const msg = await invoke<string>("set_game_dscp", {
                          cfg,
                          enable: next,
                          port: dscpPort,
                          srcIp: dscpIp,
                        });
                        showToast(msg);
                        await refreshAll();
                      } catch (e) {
                        showToast(`Ошибка: ${e}`);
                      } finally {
                        setBusyMsg(null);
                      }
                    }}
                    disabled={!fresh || !writable || !!busyMsg}
                    className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all disabled:opacity-50 ${
                      stats?.services.game_dscp
                        ? "bg-blue-600 text-white shadow-md shadow-blue-600/20 hover:bg-blue-500"
                        : `border ${card} ${textMuted} hover:border-blue-500/40`
                    }`}
                  >
                    {stats?.services.game_dscp ? "Включён (EF)" : "Выключен"}
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={dscpPort}
                    onChange={(e) => {editDscp.current=true;setDscpPort(e.target.value)}}
                    placeholder="UDP порт (напр. 3074)"
                    className={`rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                  />
                  <input
                    type="text"
                    list="rp-device-ips"
                    value={dscpIp}
                    onChange={(e) => {editDscp.current=true;setDscpIp(e.target.value)}}
                    placeholder="IPv4 игрового устройства"
                    className={`rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                  />
                  <datalist id="rp-device-ips">
                    {(stats?.devices || []).map((d) => (
                      <option key={d.mac} value={d.ip}>
                        {d.hostname || d.ip}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            {/* NAT Type Open (UDP 3074) + Gaming DNS */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className={`text-sm font-semibold ${textMain}`}>
                      Проброс UDP 3074
                    </div>
                    <div className={`mt-0.5 text-[11px] ${textMuted}`}>
                      {natStatus === null
                        ? "Проверка проброса порта Warzone / CoD на ваш ПК"
                        : natStatus.startsWith("OPEN:")
                        ? `Найдено правило → ${natStatus.split(":")[1] || "LAN"}`
                        : "Правило для UDP 3074 не найдено. Тип NAT не проверен."}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={async () => {
                        setBusyMsg("Проверяю NAT 3074...");
                        try {
                          const res = await invoke<string>("check_nat_3074", { cfg });
                          setNatStatus(res);
                          showToast(res.startsWith("OPEN:") ? "Найдено правило UDP 3074. Тип NAT не проверен." : "Проброс 3074 не найден");
                        } catch (e) {
                          showToast(`Ошибка: ${e}`);
                        } finally {
                          setBusyMsg(null);
                        }
                      }}
                      disabled={!!busyMsg}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${card} hover:border-blue-500/40 disabled:opacity-50`}
                    >
                      Проверить
                    </button>
                    {natStatus === "CLOSED" && (
                      <button
                        onClick={async () => {
                          const ip = dscpIp.trim();
                          if(!stats?.devices.some(d=>d.ip===ip&&d.online)){showToast("Выберите активное устройство в поле IPv4 выше");return}
                          if(!window.confirm("Пробросить входящий UDP 3074 из интернета на "+ip+"? Это изменит правила межсетевого экрана."))return;
                          setBusyMsg(`Открываю UDP 3074 → ${ip}...`);
                          try {
                            const msg = await invoke<string>("set_nat_3074", {
                              cfg,
                              enable: true,
                              destIp: ip,
                            });
                            showToast(msg);
                            setNatStatus(`OPEN:${ip}:rp_nat_3074`);
                          } catch (e) {
                            showToast(`Ошибка: ${e}`);
                          } finally {
                            setBusyMsg(null);
                          }
                        }}
                        disabled={!!busyMsg||!writable||!fresh}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        Пробросить 3074
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className={`text-sm font-semibold ${textMain}`}>
                      Проверка игрового DNS
                    </div>
                    <div className={`mt-0.5 text-[11px] ${textMuted}`}>
                      Battle.net, EAC, Discord, Steam — проверка резолва с роутера
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      setBusyMsg("Проверяю игровой DNS...");
                      try {
                        const out = await invoke<string>("check_gaming_dns", { cfg });
                        setDnsOut(out.trim());
                      } catch (e) {
                        showToast(`Ошибка: ${e}`);
                      } finally {
                        setBusyMsg(null);
                      }
                    }}
                    disabled={!!busyMsg}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${card} hover:border-blue-500/40 disabled:opacity-50`}
                  >
                    Проверить DNS
                  </button>
                </div>
                {dnsOut && (
                  <pre className={`mt-2.5 overflow-auto rounded-lg border p-2 font-mono text-[10px] leading-relaxed ${subCard} ${textMain}`}>
                    {dnsOut}
                  </pre>
                )}
              </div>
            </div>

            </>}
            {panel==="Серверы"&&<>
              <label className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${card}`}><input type="checkbox" checked={geo} onChange={()=>setGeo(!geo)}/>При следующем поиске запрашивать город и оператора через ipinfo.io (передаётся IP сервера)</label>
              <p className={"text-xs "+textMuted}>Название игры определяется приблизительно по портам и оператору. Полный список TCP и UDP доступен в разделе «Маршруты».</p>
            <div className="grid grid-cols-12 gap-4">
              {/* Active Game UDP Servers */}
              <div className={`col-span-7 rounded-2xl border p-4 ${card}`}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className={`flex items-center gap-2 text-sm font-semibold ${textMain}`}>
                    <Gamepad2 className="h-4 w-4 text-emerald-500" />
                    Активные игровые UDP-серверы
                  </h3>
                  <button
                    onClick={() => setOnlyGamesFilter((v) => !v)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      onlyGamesFilter
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
                        : `${subCard} ${textMuted}`
                    }`}
                  >
                    Только игры
                  </button>
                </div>
                {(() => {
                  const list = (gaming?.flows ?? []).filter(
                    (f) => !onlyGamesFilter || f.game_hint !== "QUIC / HTTPS UDP"
                  );
                  return list.length > 0 ? (
                  <div className="space-y-2.5">
                    {list.map((f, idx) => {
                      const devName =
                        cfg.device_names[f.src_ip] ||
                        stats?.devices.find((d) => d.ip === f.src_ip)?.hostname ||
                        f.src_ip;
                      return (
                      <div
                        key={idx}
                        className={`flex items-center justify-between rounded-xl border p-3.5 ${subCard}`}
                      >
                        <div className="min-w-0 pr-3">
                          <div className="flex items-center gap-2">
                            <span className="shrink-0 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-500">
                              {f.game_hint}
                            </span>
                            <span className={`truncate text-sm font-semibold ${textMain}`}>
                              {f.dst_ip}:{f.dport}
                            </span>
                          </div>
                          <div className={`mt-1 text-xs ${textMuted}`}>
                            {f.city || f.country
                              ? `${f.city}${f.city && f.country ? ", " : ""}${f.country}`
                              : "Локация неизвестна"}
                            {f.org ? ` • ${f.org}` : ""}
                          </div>
                          <div className={`mt-0.5 text-xs ${textMuted}`}>
                            Устройство: <span className={`font-medium ${textMain}`}>{devName}</span> ({f.src_ip}) • {fmtBytes(f.bytes)}
                          </div>
                        </div>
                        <button
                          onClick={() => handleMeasureJitter(f.dst_ip)}
                          disabled={jitterBusy||recording}
                          className="shrink-0 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs font-medium text-blue-500 hover:bg-blue-500/20 disabled:opacity-50"
                        >
                          Тест потерь
                        </button>
                      </div>
                    );
                    })}
                  </div>
                ) : (
                  <div className={`py-10 text-center text-xs ${textMuted}`}>
                    {gaming
                      ? "Активных игр сейчас не найдено (нажми «Поиск игр» во время матча)."
                      : "Запустите поиск во время игры."}
                  </div>
                );
                })()}
              </div>

              {/* Top Talkers */}
              <div className={`col-span-5 rounded-2xl border p-4 ${card}`}>
                <h3 className={`mb-3 flex items-center gap-2 text-sm font-medium ${textMain}`}>
                  <Activity className="h-4 w-4 text-amber-500" />
                  Трафик устройств
                </h3>
                {gaming?.top_talkers.length ? (
                  <div className="space-y-2.5">
                    {(() => {
                      const maxB = Math.max(...gaming.top_talkers.map((t) => t.bytes), 1);
                      return gaming.top_talkers.map((t) => {
                        const pct = Math.round((t.bytes / maxB) * 100);
                        const devName =
                          cfg.device_names[t.ip] ||
                          stats?.devices.find((d) => d.ip === t.ip)?.hostname ||
                          t.ip;
                        return (
                          <div key={t.ip} className="space-y-1 text-xs">
                            <div className="flex items-center justify-between">
                              <span className={`truncate font-medium ${textMain}`}>
                                {devName}
                              </span>
                              <span className={`text-[11px] ${textMuted}`}>
                                {fmtBytes(t.bytes)} ({t.flows})
                              </span>
                            </div>
                            <div
                              className={`h-1.5 w-full overflow-hidden rounded-full ${
                                light ? "bg-slate-200" : "bg-slate-800"
                              }`}
                            >
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-amber-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                ) : (
                  <div className={`py-10 text-center text-xs ${textMuted}`}>
                    Нажми «Поиск игр», чтобы увидеть нагрузку по устройствам.
                  </div>
                )}
              </div>
            </div>
            </>}
          </div>
        )}

        {/* VPN / FORKOP TAB */}
        {tab === "vpn" && (
          <div className="space-y-4">
            <button onClick={()=>{setPanel("Маршруты");setTab("gaming")}} className={`w-full rounded-xl border p-3 text-left text-sm ${card}`}>
              {gameIp||"Все устройства"} · {vpnUdp?"UDP через VPN: "+vpnUdp.length:"Нет данных VPN"} · Открыть маршруты →
            </button>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className={`text-xl font-semibold ${textMain}`}>
                  {engineLabel} / Серверы VPN
                </h2>
                <p className={`text-xs ${textMuted}`}>
                  ★ закрепляет узел в начале списка. Переключение с подтверждением.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handlePingGroup}
                  disabled={pinging || !activeGroup}
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-md shadow-blue-600/20 hover:bg-blue-500 disabled:opacity-50"
                >
                  <Zap
                    className={`h-3.5 w-3.5 ${pinging ? "animate-pulse" : ""}`}
                  />
                  {pinging ? "Пингую..." : "Быстрый пинг"}
                </button>
                <button
                  onClick={handlePickFastest}
                  disabled={!activeGroup}
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-500 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Мин. задержка
                </button>
                <button
                  hidden={!rulesSupported} disabled={!writable} onClick={handleUpdateSub}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs ${card} hover:brightness-95`}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Подписка
                </button>
                <button
                  onClick={handleOpenLogs}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs ${card} hover:brightness-95`}
                >
                  <FileText className="h-3.5 w-3.5" /> Логи
                </button>
                <button
                  hidden={!engineControl} disabled={!writable} onClick={handleRestartForkop}
                  className={`rounded-xl border px-3 py-2 text-xs ${card} hover:brightness-95`}
                >
                  Рестарт
                </button>
              </div>
            </div>

            {proxies && proxies.groups.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {proxies.groups.map((g) => (
                      <button
                        key={g.name}
                        onClick={() => setSelectedGroup(g.name)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                          selectedGroup === g.name
                            ? "bg-blue-500/15 text-blue-500 ring-1 ring-blue-500/35"
                            : `${card} border ${textMuted}`
                        }`}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        value={vpnSearch}
                        onChange={(e) => setVpnSearch(e.target.value)}
                        placeholder="Поиск сервера..."
                        className={`w-44 rounded-xl border py-1.5 pl-8 pr-3 text-xs outline-none ${inputCls}`}
                      />
                    </div>
                    <button
                      onClick={() => setSortByPing((v) => !v)}
                      className={`rounded-xl border px-2.5 py-1.5 text-xs transition ${
                        sortByPing
                          ? "border-blue-500/40 bg-blue-500/15 text-blue-500"
                          : `${card} ${textMuted}`
                      }`}
                    >
                      По пингу
                    </button>
                  </div>
                </div>

                {/* Group explanation + quick rule add */}
                {rulesSupported&&(() => {
                  const secId = selectedGroup.replace(/-out$/, "");
                  const secInfo = sections.find((s) => s.id === secId);
                  return (
                    <div className="grid grid-cols-12 gap-3">
                      <div className={`col-span-7 rounded-2xl border p-3.5 ${card}`}>
                        <div className={`text-xs font-medium ${textMain}`}>
                          Что идёт через «{selectedGroup}»:
                        </div>
                        {secInfo ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {secInfo.community_lists.map((cl) => (
                              <span
                                key={cl}
                                className="rounded-md bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-400"
                              >
                                {cl}
                              </span>
                            ))}
                            {secInfo.domains_count > 0 && (
                              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-500">
                                +{secInfo.domains_count} ручных доменов ({secInfo.label})
                              </span>
                            )}
                            {secInfo.community_lists.length === 0 &&
                              secInfo.domains_count === 0 && (
                                <span className={`text-xs ${textMuted}`}>
                                  {secInfo.label}
                                </span>
                              )}
                          </div>
                        ) : (
                          <p className={`mt-1 text-xs ${textMuted}`}>
                            {selectedGroup === "GLOBAL"
                              ? "Системная группа Clash API (обычно переключать не нужно)."
                              : "Список сервисов подгружается из UCI..."}
                          </p>
                        )}
                      </div>

                      <div className={`col-span-5 rounded-2xl border p-3.5 ${card}`}>
                        <div className={`mb-2 text-xs font-medium ${textMain}`}>
                          Добавить сайт или IP в правило
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            value={ruleInput}
                            onChange={(e) => setRuleInput(e.target.value)}
                            onKeyDown={(e) =>
                              e.key === "Enter" &&
                              handleAddRule(ruleTargetSec, ruleInput)
                            }
                            placeholder="site.com или 1.2.3.4"
                            className={`min-w-0 flex-1 rounded-xl border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                          />
                          <select
                            value={ruleTargetSec}
                            onChange={(e) => setRuleTargetSec(e.target.value)}
                            className={`max-w-[115px] rounded-xl border px-2 py-1.5 text-[11px] outline-none ${inputCls}`}
                          >
                            <option value="user_vpn">→ VPN</option>
                            {sections
                              .filter((s) => s.action === "bypass")
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  → Direct ({s.id})
                                </option>
                              ))}
                          </select>
                          <button
                            onClick={() => handleAddRule(ruleTargetSec, ruleInput)}
                            className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {activeGroup && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {visibleNodes.map((name) => {
                      const isSelected = activeGroup.now === name;
                      const node = proxies.nodes[name];
                      const d =
                        name in delays ? delays[name] : node?.delay ?? undefined;
                      return (
                        <div className="relative min-w-0" key={name}>
                        <button aria-pressed={stars.includes(name)} title="Закрепить сервер в начале списка" aria-label={"Избранное · "+name}
                          className={"absolute left-1 top-1/2 z-10 -translate-y-1/2 px-2 py-2 text-lg "+(stars.includes(name)?"text-amber-500":"text-slate-400")}
                          onClick={()=>{const next=stars.includes(name)?stars.filter(x=>x!==name):[name,...stars];setStars(next);localStorage.setItem("rp-stars",JSON.stringify(next))}}>
                          {stars.includes(name)?"★":"☆"}</button>
                        <button disabled={switching||isSelected} title={name}
                          onClick={() => handleSelectProxy(name)}
                          className={`flex w-full items-center justify-between rounded-xl border py-3 pl-10 pr-3 text-left transition ${
                            isSelected
                              ? "border-emerald-500/50 bg-emerald-500/10"
                              : `${card} hover:border-blue-500/40`
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex items-center gap-1.5">
                              {isSelected && (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                              )}
                              <span
                                className={`truncate text-xs font-medium ${textMain}`}
                              >
                                {name}
                              </span>
                            </div>
                            <div className={`mt-0.5 text-[11px] ${textMuted}`}>
                              {node?.proxy_type || "Proxy"}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium ${delayBadge(
                              d,
                              light
                            )}`}
                          >
                            {d === undefined
                              ? "—"
                              : d === null
                              ? "timeout"
                              : `${d} ms`}
                          </span>
                        </button></div>
                      );
                    })}
                    {!visibleNodes.length&&<p className={"text-sm "+textMuted}>Серверы не найдены</p>}
                  </div>
                )}
              </>
            ) : (
              <div
                className={`rounded-2xl border p-8 text-center text-sm ${card} ${textMuted}`}
              >
                Clash API (:{cfg.clash_port}) не отвечает. Проверьте порт и секрет. Серверы и маршруты доступны только через совместимый API. Остальные функции OpenWrt работают отдельно.
              </div>
            )}
          </div>
        )}

        {/* DEVICES TAB */}
        {tab === "devices" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className={`text-xl font-semibold ${textMain}`}>
                  Устройства и активность
                </h2>
                <p className={`text-xs ${textMuted}`}>
                  Выбери устройство, чтобы увидеть сервисы, домены и маршрут VPN
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setOnlyOnline((v) => !v)}
                  className={`rounded-xl border px-3 py-1.5 text-xs transition ${
                    onlyOnline
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
                      : `${card} ${textMuted}`
                  }`}
                >
                  Только онлайн
                </button>
                <div className="relative">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={deviceSearch}
                    onChange={(e) => setDeviceSearch(e.target.value)}
                    placeholder="Поиск по имени/IP..."
                    className={`w-48 rounded-xl border py-1.5 pl-8 pr-3 text-xs outline-none ${inputCls}`}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-4">
              {/* Devices list */}
              <div className="col-span-5 max-h-[520px] space-y-2 overflow-y-auto pr-1">
                {filteredDevices.map((dev) => {
                  const devConns = connsByIp[dev.ip] ?? [];
                  const devDl = devConns.reduce((s, c) => s + c.download, 0);
                  const services = Array.from(
                    new Set(devConns.map((c) => c.service).filter(Boolean))
                  ).slice(0, 4);
                  const active = selectedDeviceIp === dev.ip;
                  const displayName =
                    cfg.device_names[dev.ip] || dev.hostname || dev.ip;
                  const isEditing = editingIp === dev.ip;

                  return (
                    <div
                      key={dev.ip}
                      onClick={() => !isEditing && setSelectedDeviceIp(dev.ip)}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        active
                          ? "border-blue-500/50 bg-blue-500/10"
                          : `${card} hover:border-blue-500/30`
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              dev.online ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          {isEditing ? (
                            <div
                              className="flex items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                autoFocus
                                value={editNameVal}
                                onChange={(e) => setEditNameVal(e.target.value)}
                                onKeyDown={(e) =>
                                  e.key === "Enter" &&
                                  saveCustomDeviceName(dev.ip)
                                }
                                className={`w-32 rounded border px-1.5 py-0.5 text-xs outline-none ${inputCls}`}
                              />
                              <button
                                onClick={() => saveCustomDeviceName(dev.ip)}
                                className="text-emerald-500"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`truncate text-xs font-medium ${textMain}`}
                            >
                              {displayName}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {dev.blocked && (
                            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-500">
                              Пауза
                            </span>
                          )}
                          {dev.wifi_signal != null && (
                            <span
                              title="Уровень Wi-Fi сигнала"
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                dev.wifi_signal >= -60
                                  ? "bg-emerald-500/15 text-emerald-500"
                                  : dev.wifi_signal >= -75
                                  ? "bg-amber-500/15 text-amber-500"
                                  : "bg-rose-500/15 text-rose-500"
                              }`}
                            >
                              {dev.wifi_signal} dBm
                            </span>
                          )}
                          <span className={`text-[11px] ${textMuted}`}>
                            {devConns.length}
                          </span>
                          {dev.mac && (
                            <>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleBlock(dev.mac, !dev.blocked);
                                }}
                                title={
                                  dev.blocked
                                    ? "Вернуть интернет"
                                    : "Пауза интернета (заблокировать)"
                                }
                                className={`rounded p-1 ${
                                  dev.blocked
                                    ? "text-emerald-500 hover:bg-emerald-500/15"
                                    : "text-rose-500/80 hover:bg-rose-500/15 hover:text-rose-500"
                                }`}
                              >
                                {dev.blocked ? (
                                  <Play className="h-3 w-3" />
                                ) : (
                                  <Ban className="h-3 w-3" />
                                )}
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleNight(dev.mac);
                                }}
                                title="Ночной режим (без интернета 22:30–07:30)"
                                className="rounded p-1 text-indigo-400 hover:bg-indigo-500/15 hover:text-indigo-500"
                              >
                                <Moon className="h-3 w-3" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePinIp(dev.mac, dev.ip, displayName);
                                }}
                                title="Закрепить статический IP (DHCP)"
                                className="rounded p-1 text-blue-500/80 hover:bg-blue-500/15 hover:text-blue-500"
                              >
                                <Pin className="h-3 w-3" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleWake(dev.mac, displayName);
                                }}
                                title="Wake-on-LAN (разбудить)"
                                className="rounded p-1 text-amber-500/80 hover:bg-amber-500/15 hover:text-amber-500"
                              >
                                <Zap className="h-3 w-3" />
                              </button>
                            </>
                          )}
                          {!isEditing && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingIp(dev.ip);
                                setEditNameVal(displayName);
                              }}
                              title="Переименовать"
                              className="rounded p-1 text-slate-400 hover:bg-slate-500/10"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div
                        className={`mt-1 flex items-center justify-between text-[11px] ${textMuted}`}
                      >
                        <span>{dev.ip}</span>
                        <button className="font-medium text-blue-500" onClick={e=>{e.stopPropagation();setGameIp(dev.ip);setPanel("Маршруты");watchVpn(false);setGaming(null);addEvent([]);previous.current.clear();setTab("gaming")}}>Маршруты ↗</button>
                        <span>
                          {devDl > 0 ? `↓ ${fmtBytes(devDl)}` : dev.mac}
                        </span>
                      </div>
                      {services.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {services.map((s) => (
                            <span
                              key={s}
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${serviceBadgeStyle(
                                s
                              )}`}
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Active connections */}
              <div className={`col-span-7 rounded-2xl border p-4 ${card}`}>
                <div className="mb-3 flex items-center justify-between">
                  <h3
                    className={`flex items-center gap-2 text-sm font-medium ${textMain}`}
                  >
                    <Signal className="h-4 w-4 text-blue-500" />
                    {selectedDeviceIp
                      ? `Подключения ${
                          cfg.device_names[selectedDeviceIp] || selectedDeviceIp
                        }`
                      : "Все активные подключения"}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setOnlyVpnConns((v) => !v)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] transition ${
                        onlyVpnConns
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500"
                          : `${subCard} ${textMuted}`
                      }`}
                    >
                      Только через VPN
                    </button>
                    {selectedDeviceIp && (
                      <button
                        onClick={() => setSelectedDeviceIp(null)}
                        className={`text-xs ${textMuted} hover:underline`}
                      >
                        Показать все
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-[470px] space-y-1.5 overflow-y-auto pr-1">
                  {(selectedDeviceIp
                    ? connsByIp[selectedDeviceIp] ?? []
                    : conns?.connections ?? []
                  )
                    .filter((c) => !onlyVpnConns || (route(c, proxies) === "VPN"))
                    .slice(0, 80)
                    .map((c) => {
                      const inVpn = (route(c, proxies) === "VPN");
                      const gameLeak = inVpn && isGameHost(c.host);
                      const directSec =
                        sections.find((s) => s.id === "cod_gearup_ip")?.id ||
                        sections.find((s) => s.action === "bypass")?.id;
                      return (
                      <div
                        key={c.id}
                        className={`group flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                          gameLeak
                            ? "border-amber-500/40 bg-amber-500/10"
                            : subCard
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="flex items-center gap-1.5">
                            {gameLeak && (
                              <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-500">
                                Возможно, игра через VPN
                              </span>
                            )}
                            {c.service && (
                              <span
                                className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${serviceBadgeStyle(
                                  c.service
                                )}`}
                              >
                                {c.service}
                              </span>
                            )}
                            <span
                              className={`truncate font-medium ${textMain}`}
                            >
                              {c.host}:{c.dst_port}
                            </span>
                          </div>
                          <div
                            className={`mt-0.5 truncate text-[10px] ${textMuted}`}
                          >
                            {c.source_ip} • {c.network.toUpperCase()} •{" "}
                            {c.chains.slice(0, 2).join(" → ")}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {inVpn && directSec && c.host && (
                            <button
                              onClick={() => handleAddRule(directSec, c.host)}
                              title={`Убрать ${c.host} из VPN (в ${directSec})`}
                              className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-500 opacity-0 transition hover:bg-amber-500/20 group-hover:opacity-100"
                            >
                              → Direct
                            </button>
                          )}
                          <div
                            className={`text-right text-[10px] ${textMuted}`}
                          >
                            <div>↓ {fmtBytes(c.download)}</div>
                            <div>↑ {fmtBytes(c.upload)}</div>
                          </div>
                          <button
                            onClick={() => handleCloseConn(c.id)}
                            title="Закрыть соединение"
                            className="rounded-lg p-1 text-slate-400 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                    })}
                  {(selectedDeviceIp
                    ? connsByIp[selectedDeviceIp] ?? []
                    : conns?.connections ?? []
                  ).length === 0 && (
                    <p className={`py-10 text-center text-xs ${textMuted}`}>
                      Нет соединений по выбранным условиям
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TOOLS / DIAGNOSTICS TAB */}
        {tab === "tools" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className={`text-xl font-semibold ${textMain}`}>
                  Инструменты и диагностика
                </h2>
                <p className={`text-xs ${textMuted}`}>
                  Диагностика, резервная копия и управление OpenWrt
                </p>
              </div>
              <button
                onClick={() => openExternal(`http://${cfg.host}`)}
                className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Открыть LuCI
              </button>
            </div>

            {/* Internetometer / Speedtest with History */}
            <div className={`rounded-2xl border p-4 ${card}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className={`text-sm font-semibold ${textMain}`}>
                    Интернетометр (Пинг • Download • Upload)
                  </h3>
                  <p className={`text-[11px] ${textMuted}`}>
                    Замеряет скорость прямо на WAN-порту роутера и сохраняет историю
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={speedServer}
                    onChange={(e) =>
                      setSpeedServer(e.target.value as "ru" | "cf" | "de")
                    }
                    className={`rounded-xl border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                  >
                    <option value="ru">РФ (Яндекс / Москва)</option>
                    <option value="cf">Европа (Cloudflare)</option>
                    <option value="de">Германия (Hetzner DE)</option>
                  </select>
                  <button
                    onClick={handleRunSpeedtest}
                    disabled={speedBusy}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white shadow hover:brightness-110 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${speedBusy ? "animate-spin" : ""}`}
                    />
                    {speedBusy ? "Измеряю..." : "Замерить"}
                  </button>
                </div>
              </div>

              {speedHistory[0] && (
                <div className="mb-3 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
                  <div className={`rounded-xl border p-3 ${subCard}`}>
                    <div className={`text-[11px] ${textMuted}`}>Пинг</div>
                    <div className={`mt-0.5 text-lg font-semibold ${textMain}`}>
                      {speedHistory[0].ping_ms.toFixed(1)} мс
                    </div>
                  </div>
                  <div className={`rounded-xl border p-3 ${subCard}`}>
                    <div className={`text-[11px] ${textMuted}`}>Буферблоат</div>
                    <div
                      className={`mt-0.5 text-lg font-bold ${
                        speedHistory[0].bufferbloat_grade === "A+" ||
                        speedHistory[0].bufferbloat_grade === "A"
                          ? "text-emerald-500"
                          : speedHistory[0].bufferbloat_grade === "B"
                          ? "text-amber-500"
                          : "text-rose-500"
                      }`}
                    >
                      {speedHistory[0].bufferbloat_grade || "—"}
                    </div>
                    {speedHistory[0].bufferbloat_ms !== undefined && (
                      <div className={`text-[10px] ${textMuted}`}>
                        +{speedHistory[0].bufferbloat_ms.toFixed(1)} мс под нагрузкой
                      </div>
                    )}
                  </div>
                  <div className={`rounded-xl border p-3 ${subCard}`}>
                    <div className={`text-[11px] ${textMuted}`}>Входящая (↓)</div>
                    <div className="mt-0.5 text-lg font-semibold text-emerald-500">
                      {speedHistory[0].download_mbps.toFixed(1)} Мбит/с
                    </div>
                    {speedHistory[1] && (
                      <div className={`text-[10px] ${speedHistory[0].download_mbps >= speedHistory[1].download_mbps ? "text-emerald-500" : "text-rose-400"}`}>
                        {speedHistory[0].download_mbps >= speedHistory[1].download_mbps ? "+" : ""}
                        {(speedHistory[0].download_mbps - speedHistory[1].download_mbps).toFixed(1)} к прошл.
                      </div>
                    )}
                  </div>
                  <div className={`rounded-xl border p-3 ${subCard}`}>
                    <div className={`text-[11px] ${textMuted}`}>Исходящая (↑)</div>
                    <div className="mt-0.5 text-lg font-semibold text-blue-500">
                      {speedHistory[0].upload_mbps.toFixed(1)} Мбит/с
                    </div>
                  </div>
                </div>
              )}

              {speedHistory.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className={textMuted}>
                      Журнал измерений ({speedHistory.length})
                    </span>
                    <button
                      onClick={() => {
                        setSpeedHistory([]);
                        localStorage.removeItem("rp_speed_history");
                      }}
                      className="text-rose-500 hover:underline"
                    >
                      Очистить
                    </button>
                  </div>
                  <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                    {speedHistory.map((item, i) => (
                      <div
                        key={i}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] ${subCard}`}
                      >
                        <span className={textMuted}>
                          {new Date(item.timestamp * 1000).toLocaleString("ru-RU", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          • {item.server_name}
                        </span>
                        <span className={`font-medium ${textMain}`}>
                          {item.ping_ms.toFixed(0)} мс •{" "}
                          <span className="text-emerald-500">
                            ↓{item.download_mbps.toFixed(1)}
                          </span>{" "}
                          /{" "}
                          <span className="text-blue-500">
                            ↑{item.upload_mbps.toFixed(1)}
                          </span>{" "}
                          Мбит/с
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Ping & HTTP Check from router */}
            <div className={`rounded-2xl border p-4 ${card}`}>
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Terminal className="h-4 w-4 text-blue-500" />
                  <span className={textMain}>Проверка сайта / Ping с роутера</span>
                </div>
                <span className={`text-[11px] ${textMuted}`}>
                  Для сайтов через VPN используй HTTPS-проверку
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  value={pingHost}
                  onChange={(e) => setPingHost(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === "Enter" && handleDiag("http_check", pingHost)
                  }
                  placeholder="youtube.com или 1.1.1.1"
                  className={`flex-1 rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
                />
                <button
                  onClick={() => handleDiag("http_check", pingHost)}
                  disabled={diagBusy}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  HTTPS-тест
                </button>
                <button
                  onClick={() => handleDiag("ping", pingHost)}
                  disabled={diagBusy}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  Ping (ICMP)
                </button>
              </div>
            </div>

            {/* Quick actions grid */}
            <div className="grid grid-cols-3 gap-3">
              {[
                {
                  label: "История отвалов WAN/портов",
                  desc: "logread • link up/down и 100Mbps",
                  action: () => handleDiag("wan_history"),
                },
                {
                  label: "Скан Wi-Fi эфира",
                  desc: "Каналы и сигнал соседских сетей",
                  action: () => handleDiag("wifi_scan"),
                },
                {
                  label: "Бэкап конфигов OpenWrt",
                  desc: "Сохранить .tar.gz в Загрузки",
                  action: handleBackup,
                  safe: true,
                },
                {
                  label: "Проверка Proxy",
                  desc: "forkop check_proxy",
                  action: () => handleDiag("check_proxy"),
                },
                {
                  label: "Проверка NFT-правил",
                  desc: "forkop check_nft",
                  action: () => handleDiag("check_nft"),
                },
                {
                  label: "Проверка FakeIP DNS",
                  desc: "forkop check_fakeip",
                  action: () => handleDiag("check_fakeip"),
                },
                {
                  label: "Обновить списки",
                  desc: "forkop list_update",
                  action: () => handleDiag("list_update"),
                },
                {
                  label: "Сбросить DNS-кэш",
                  desc: "dnsmasq restart • кратковр. обрыв DNS",
                  action: () => handleDiag("flush_dns"),
                  warn: true,
                },
                {
                  label: "Сбросить все конн. VPN",
                  desc: "DELETE /connections • оборвёт текущие сессии",
                  action: handleCloseAllConns,
                  danger: true,
                },
              ].map((btn) => (
                <button
                  key={btn.label}
                  onClick={btn.action}
                  disabled={diagBusy}
                  className={`rounded-2xl border p-3.5 text-left transition ${card} ${
                    btn.danger
                      ? "hover:border-rose-500/40"
                      : btn.warn
                      ? "hover:border-amber-500/40"
                      : btn.safe
                      ? "border-emerald-500/25 hover:border-emerald-500/50"
                      : "hover:border-blue-500/40"
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-1.5 text-xs font-medium ${
                      btn.danger
                        ? "text-rose-500"
                        : btn.warn
                        ? "text-amber-500"
                        : btn.safe
                        ? "text-emerald-500"
                        : textMain
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {btn.danger && <Trash2 className="h-3.5 w-3.5" />}
                      {btn.warn && <AlertTriangle className="h-3.5 w-3.5" />}
                      {btn.safe && <Download className="h-3.5 w-3.5" />}
                      {btn.label}
                    </span>
                    {(btn.danger || btn.warn) && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] text-amber-500">
                        риск
                      </span>
                    )}
                  </div>
                  <div className={`mt-1 text-[11px] ${textMuted}`}>
                    {btn.desc}
                  </div>
                </button>
              ))}
            </div>

            {/* SSH Terminal + Packages + Wi-Fi QR */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="mb-2 flex items-center justify-between">
                  <div className={`text-sm font-semibold ${textMain}`}>
                    SSH-терминал OpenWrt
                  </div>
                  <span className={`text-[11px] ${textMuted}`}>быстрые команды</span>
                </div>
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {[
                    { label: "CAKE очереди", cmd: "tc -s qdisc show" },
                    { label: "fw4 check", cmd: "fw4 check 2>&1 && echo OK" },
                    { label: "Логи (40)", cmd: "logread -l 40" },
                    { label: "Диск", cmd: "df -h" },
                    { label: "Маршруты", cmd: "ip route" },
                    { label: "Плата", cmd: "ubus call system board" },
                  ].map((q) => (
                    <button
                      key={q.label}
                      onClick={async () => {
                        setSshCmd(q.cmd);
                        setSshBusy(true);
                        try {
                          const out = await invoke<string>("run_ssh_command", {
                            cfg,
                            command: q.cmd,
                          });
                          setDiagOut(`$ ${q.cmd}\n${out}`);
                        } catch (e) {
                          setDiagOut(`Ошибка: ${e}`);
                        } finally {
                          setSshBusy(false);
                        }
                      }}
                      disabled={sshBusy}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${subCard} ${textMain} hover:border-blue-500/40 disabled:opacity-50`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={sshCmd}
                    onChange={(e) => setSshCmd(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === "Enter" && !sshBusy) {
                        setSshBusy(true);
                        try {
                          const out = await invoke<string>("run_ssh_command", {
                            cfg,
                            command: sshCmd,
                          });
                          setDiagOut(`$ ${sshCmd}\n${out}`);
                        } catch (err) {
                          setDiagOut(`Ошибка: ${err}`);
                        } finally {
                          setSshBusy(false);
                        }
                      }
                    }}
                    placeholder="Введите команду OpenWrt..."
                    className={`flex-1 rounded-xl border px-3 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                  />
                  <button
                    onClick={async () => {
                      setSshBusy(true);
                      try {
                        const out = await invoke<string>("run_ssh_command", {
                          cfg,
                          command: sshCmd,
                        });
                        setDiagOut(`$ ${sshCmd}\n${out}`);
                      } catch (err) {
                        setDiagOut(`Ошибка: ${err}`);
                      } finally {
                        setSshBusy(false);
                      }
                    }}
                    disabled={sshBusy}
                    className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    {sshBusy ? "..." : "Выполнить"}
                  </button>
                </div>
              </div>

              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className={`text-sm font-semibold ${textMain}`}>
                  Пакеты OpenWrt и Wi-Fi QR
                </div>
                <div className={`mt-0.5 text-[11px] ${textMuted}`}>
                  Аудит версий (apk / opkg) и быстрый QR-код подключения для гостей
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={async () => {
                      setBusyMsg("Проверяю версии пакетов...");
                      try {
                        const out = await invoke<string>("check_router_packages", { cfg });
                        setDiagOut(out);
                      } catch (e) {
                        showToast(`Ошибка: ${e}`);
                      } finally {
                        setBusyMsg(null);
                      }
                    }}
                    disabled={!!busyMsg}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${subCard} ${textMain} hover:border-blue-500/40 disabled:opacity-50`}
                  >
                    Версии OpenWrt / пакетов
                  </button>
                  <button
                    onClick={async () => {
                      setBusyMsg("Читаю Wi-Fi с роутера...");
                      try {
                        const list = await invoke<[string, string][]>("get_wifi_credentials", { cfg });
                        setWifiList(list);
                        if (!list.length) showToast("Активных Wi-Fi сетей не найдено");
                      } catch (e) {
                        showToast(`Ошибка: ${e}`);
                      } finally {
                        setBusyMsg(null);
                      }
                    }}
                    disabled={!!busyMsg}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${subCard} ${textMain} hover:border-emerald-500/40 disabled:opacity-50`}
                  >
                    QR Wi-Fi · локально
                  </button>
                </div>
                {!!wifiList?.length&&<button className="mt-3 text-xs text-blue-500" onClick={()=>setWifiList(null)}>Скрыть QR · автоматически через минуту</button>}
                {wifiList && wifiList.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-3">
                    {wifiList.map(([ssid, key]) => {

                      return (
                        <div key={ssid} className={`flex items-center gap-3 rounded-xl border p-2.5 ${subCard}`}>
                          <GuestCode ssid={ssid} password={key}/>
                          <div className="text-xs">
                            <div className={`font-semibold ${textMain}`}>{ssid}</div>
                            <div className={`mt-0.5 font-mono text-[11px] ${textMuted}`}>
                              {key ? "QR содержит пароль" : "Открытая сеть"}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Console Output */}
            {diagOut && (
              <div className={`rounded-2xl border p-4 ${card}`}>
                <div className="mb-2 flex items-center justify-between">
                  <span className={`text-xs font-medium ${textMuted}`}>
                    Вывод роутера
                  </span>
                  <button
                    onClick={() => setDiagOut("")}
                    className={`text-xs ${textMuted} hover:underline`}
                  >
                    Очистить
                  </button>
                </div>
                <pre
                  className={`max-h-60 overflow-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed ${subCard} ${textMain}`}
                >
                  {diagOut}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-40 rounded-xl border border-blue-500/20 bg-slate-900 px-4 py-2.5 text-xs text-white shadow-2xl">
            {toast}
          </div>
        )}

        {/* Logs Modal */}
        {logsModal !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm">
            <div
              className={`flex max-h-[80vh] w-full max-w-3xl flex-col rounded-2xl border p-5 shadow-2xl ${card}`}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className={`text-sm font-semibold ${textMain}`}>
                  Журнал прокси · последние 80 строк
                </h3>
                <button
                  onClick={() => setLogsModal(null)}
                  className={`rounded-lg p-1 ${textMuted} hover:bg-slate-500/10`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <pre
                className={`flex-1 overflow-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed ${subCard} ${textMain}`}
              >
                {logsModal}
              </pre>
            </div>
          </div>
        )}

        {/* Reboot Confirmation Modal */}
        {confirmReboot && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            <div className={`w-80 rounded-2xl border p-5 shadow-2xl ${card}`}>
              <h3 className={`text-base font-semibold ${textMain}`}>
                Перезагрузить роутер?
              </h3>
              <p className={`mt-1.5 text-xs ${textMuted}`}>
                Интернет и все активные закачки прервутся примерно на 1–2 минуты.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  onClick={() => setConfirmReboot(false)}
                  className={`rounded-xl px-3.5 py-2 text-xs ${textMuted} hover:bg-slate-500/10`}
                >
                  Отмена
                </button>
                <button
                  onClick={handleReboot}
                  className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500"
                >
                  Перезагрузить
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
