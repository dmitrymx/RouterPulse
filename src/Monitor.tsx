import {useEffect,useMemo,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {Shield, Radio, Search} from "lucide-react";
import type {RouterConfig,RouterStats,ConnectionsSnapshot,ProxiesResponse} from "./types";
import {route,flowKey,type Flow} from "./routes";

export function Monitor({cfg,stats,conns,proxies,ip,select,card,muted,light,ping,busy}:{
 cfg:RouterConfig;stats:RouterStats|null;conns:ConnectionsSnapshot|null;proxies:ProxiesResponse|null;
 ip:string;select:(v:string)=>void;card:string;muted:string;light:boolean;ping:(v:string)=>void;busy:boolean
}) {
 const [local,setLocal]=useState<Flow[]|null>(null);
 const [failed,setFailed]=useState(false);
 const [protocol,proto]=useState("Все");
 const [via,only]=useState(false);
 const [q,query]=useState("");
 const [limit,more]=useState(40);
 const [stamp,time]=useState("");
 useEffect(()=>{
   let off=false, timer=0;
   async function tick(){
     if(!document.hidden) {
       try {
         const data=await invoke<Flow[]>("local_flows",{cfg});
         if(!off){setLocal(data);time(new Date().toLocaleTimeString());setFailed(false)}
       } catch {if(!off){setLocal(null);setFailed(true)}}
     }
     if(!off)timer=window.setTimeout(tick,6000);
   }
   tick();return ()=>{off=true;clearTimeout(timer)};
 },[cfg]);
 const devices=new Map((stats?.devices||[]).map(d=>[d.ip,cfg.device_names[d.ip]||d.hostname||d.ip]));
 for(const f of [...(local||[]),...(conns?.connections||[])])if(f.source_ip&&!devices.has(f.source_ip))devices.set(f.source_ip,f.source_ip);
 if(ip&&!devices.has(ip))devices.set(ip,ip);
 const rows=useMemo(()=>{
   const seen=new Set<string>();
   const api=(conns?.connections||[]).map(c=>{
     const k=flowKey(c);if(k)seen.add(k);
     return {...c,bytes:c.upload+c.download,via:route(c,proxies),path:c.chains.join(" ← ")||"Нет цепочки"};
   });
   const extra=(local||[]).filter(f=>!seen.has(flowKey(f))).map(f=>({...f,host:f.dst_ip,via:"Неизвестно",path:"Только conntrack"}));
   return [...api,...extra].filter(f=>!ip||ip===f.source_ip)
    .sort((a,b)=>Number(b.via==="VPN")-Number(a.via==="VPN")||Number(b.network==="udp")-Number(a.network==="udp")||b.bytes-a.bytes)
 },[conns,local,ip,proxies]);
 const vp=rows.filter(f=>f.via==="VPN"),udp=vp.filter(f=>f.network.toLowerCase()==="udp");
 const list=rows.filter(f=>(!via||f.via==="VPN")&&(protocol==="Все"||f.network.toUpperCase()===protocol)&&
 [f.host,f.dst_ip,f.source_ip,f.src_port,f.dst_port,f.path,devices.get(f.source_ip)].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
 const control="rounded-lg border border-slate-400/30 px-2.5 py-2 text-xs "+(light?"bg-white text-slate-800":"bg-slate-900 text-slate-100");
 return <section className={"rounded-2xl border p-4 "+card}>
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="flex items-center gap-2 text-sm font-semibold"><Radio size={17} className="text-sky-500"/>Маршруты устройства</h3>
   <select aria-label="Устройство" className={control+" max-w-[280px]"} value={ip} onChange={e=>select(e.target.value)}>
    <option value="">Все устройства</option>{[...devices].map(([key,name])=><option key={key} value={key}>{name===key?key:name+" · "+key}</option>)}
   </select>
  </div>
  <div className={"my-3 rounded-xl border p-3 text-xs "+(!conns||!proxies||udp.length?"border-amber-500/30 bg-amber-500/10":"border-sky-500/25 bg-sky-500/5")}>
   <div className="flex flex-wrap items-center gap-2 font-semibold"><Shield size={16}/>
    {!conns?"VPN API недоступен":!proxies?"Типы узлов недоступны":udp.length?"UDP через VPN: "+udp.length:"UDP через VPN не обнаружен"}
    <span className={"ml-auto font-normal "+muted}>{conns&&proxies?"Через VPN: "+vp.length:""} · {failed?"Нет conntrack":stamp?"Роутер · "+stamp:"Читаю таблицу…"}</span>
   </div>
   <p className={"mt-1.5 leading-5 "+muted}>UDP используют игры, звонки и браузеры. Direct означает выход без прокси в этом движке. Если маршрут неизвестен, обход VPN не подтверждён.</p>
  </div>
  <div className="flex flex-wrap items-center gap-2">
   <label className="relative min-w-36 flex-1"><Search className="absolute left-2.5 top-2.5 opacity-60" size={14}/><input aria-label="Поиск соединений" className={control+" w-full pl-8"} placeholder="IP, порт, домен или узел" value={q} onChange={e=>query(e.target.value)}/></label>
   {["Все","UDP","TCP"].map(t=><button key={t} aria-pressed={protocol===t} className={protocol===t?"rounded-lg bg-blue-600 px-3 py-2 text-xs text-white":control} onClick={()=>proto(t)}>{t}</button>)}
   <button aria-pressed={via} onClick={()=>only(!via)} className={via?"rounded-lg bg-blue-600 px-3 py-2 text-xs text-white":control}>Только VPN</button>
  </div>
  <div className="mt-2 max-h-60 overflow-auto text-xs">
   {list.slice(0,limit).map((f,i)=><div key={i} className="grid grid-cols-[1fr_1.65fr_1fr_auto] items-center gap-2 border-b border-slate-400/15 py-2.5">
    <div className="min-w-0"><div className="truncate" title={f.source_ip}>{devices.get(f.source_ip)||f.source_ip}</div><div className={muted}>{f.network.toUpperCase()} · {f.src_port||"—"}</div></div>
    <div className="min-w-0"><div className="truncate font-medium" title={f.host+" "+f.dst_ip}>{f.host||f.dst_ip||"—"}:{f.dst_port}</div><div className={"truncate "+muted} title={f.path}>{f.path}</div></div>
    <span className={f.via==="VPN"?"font-semibold "+(light?"text-amber-700":"text-amber-300"):f.via==="Direct"?"text-teal-600":muted}>{f.via}</span>
    {/^([0-9]+\.){3}[0-9]+$/.test(f.dst_ip)?<button disabled={busy} className="text-blue-500 disabled:opacity-50" onClick={()=>ping(f.dst_ip)} title={"ICMP с роутера до "+f.dst_ip}>Ping</button>:<span className={muted}>—</span>}
   </div>)}
   {!list.length&&<p className={"py-4 text-center "+muted}>Нет записей по выбранным условиям</p>}
   {limit<list.length&&<button className="py-2 text-blue-500" onClick={()=>more(limit+40)}>Ещё записи · {list.length-limit}</button>}
  </div>
  <p className={"mt-2 text-[11px] leading-4 "+muted}>Записей: {list.length} · VPN API и conntrack могут показывать один поток дважды, если адрес скрыт. Ping проверяет ICMP с роутера, а не потери внутри игры.</p>
 </section>
}
