import {useEffect,useRef,useState} from "react";
import QRCode from "qrcode";
import {Download, ShieldCheck, Activity, Radio, Server, Timer} from "lucide-react";
import {delta,escapeWifi,record,type Point} from "./metrics";
import type {RouterStats} from "./types";

export function GuestCode({ssid,password}:{ssid:string;password:string}){
 const [img,setImg]=useState("");
 useEffect(()=>{
   let active=true;setImg("");
   const data="WIFI:T:"+(password?"WPA":"nopass")+";S:"+escapeWifi(ssid)+";P:"+escapeWifi(password)+";;";
   QRCode.toDataURL(data,{width:256,margin:4}).then(url=>{if(active)setImg(url)}).catch(()=>{if(active)setImg("error")});
   return ()=>{active=false};
 },[ssid,password]);
 return img&&img!=="error"?<img src={img} width="144" height="144" alt={"QR "+ssid} className="rounded-lg"/>:<span>{img?"Ошибка QR":"…"}</span>
}

function load(key:string):Point[]{
 try {const arr=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(arr)?arr.filter(p=>p&&Number.isFinite(p.t)):[]}catch{return []}
}
export function useHistory(host:string) {
 const key="pulse2:"+host;
 const [rows,setRows]=useState<Point[]>(()=>load(key));
 const [warning,warn]=useState(false);
 const prev=useRef<RouterStats|null>(null);
 const data=useRef(rows);
 useEffect(()=>{
   prev.current=null;data.current=load(key);setRows(data.current);
   function save(){try{localStorage.setItem(key,JSON.stringify(data.current));warn(false)}catch{warn(true)}}
   const id=setInterval(save,60000);
   window.addEventListener("pagehide",save);
   return ()=>{clearInterval(id);window.removeEventListener("pagehide",save);save()};
 },[key]);
 function add(s:RouterStats|null){
   const old=prev.current;
   const same=s&&old&&s.wan_iface===old.wan_iface&&s.uptime_secs>=old.uptime_secs;
   const point={t:Date.now(),rx:same?delta(old.wan_rx_bytes,s.wan_rx_bytes):0,tx:same?delta(old.wan_tx_bytes,s.wan_tx_bytes):0,
    temp:s?.cpu_temp_c??null,load:s?.load_1m??0,ram:s?.mem_total_kb?Math.round(100*(1-s.mem_avail_kb/s.mem_total_kb)):0,
    count:s?1:0,fail:s?0:1};
   prev.current=s;
   data.current=record(data.current,point);setRows(data.current);
 }
 return {rows,add,warning,clear:()=>{prev.current=null;data.current=[];setRows([]);localStorage.removeItem(key)}}
}
const bytes=(n:number)=>n>=1073741824?(n/1073741824).toFixed(2)+" ГБ":n>=1048576?(n/1048576).toFixed(1)+" МБ":Math.round(n/1024)+" КБ";
const time=(t:number)=>new Date(t).toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
export function History({history,card,muted,stats,api,engine,now}:{history:ReturnType<typeof useHistory>;card:string;muted:string;stats:RouterStats|null;api:boolean;engine:string;now:number}){
 const [hours,setHours]=useState(24);
 const [metric,choose]=useState("Трафик");
 const rows=history.rows.filter(r=>r.t>now-hours*3600000);
 const total=(key:"rx"|"tx"|"fail"|"count")=>rows.reduce((v,r)=>v+r[key],0);
 const steps=hours===720?30:hours===168?28:24;
 const span=hours*3600000/steps;
 const buckets=Array.from({length:steps},(_,i)=>({t:now-(steps-i)*span,a:0,b:0,n:0}));
 for(const p of rows){
   const b=buckets[steps-1-Math.floor((now-p.t)/span)] || buckets[steps-1];
   if(metric==="Трафик"){b.a+=p.rx;b.b+=p.tx;b.n+=p.count}
   else if(p.count&&(metric!=="°C"||p.temp!==null)){
    b.a=Math.max(b.a,metric==="°C"?p.temp!:metric==="RAM"?p.ram:p.load);b.n++;
   }
 }
 const max=Math.max(1,...buckets.map(b=>b.a+b.b));
 function csv(){
   const out=["time_utc,rx_bytes,tx_bytes,temp_c,load_1m,ram_pct,ok,errors",...rows.map(r=>[new Date(r.t).toISOString(),r.rx,r.tx,r.temp,r.load,r.ram,r.count,r.fail].join(","))];
   const url=URL.createObjectURL(new Blob([out.join("\r\n")],{type:"text/csv"}));
   const a=document.createElement("a");a.href=url;a.download="routerpulse-"+hours+"h.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
 }
 const fmt=(b:typeof buckets[number])=>!b.n?"Нет данных":metric==="Трафик"?"↓ "+bytes(b.a)+"  ↑ "+bytes(b.b):b.a.toFixed(1);
 const features=stats?.features||[];
 return <div className="space-y-4">
  <header className="flex items-center justify-between"><h2 className="text-xl font-semibold">История сети</h2><button className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm text-white" onClick={csv} disabled={!rows.length}><Download size={15}/> Скачать CSV</button></header>
  <div className="lab-tabs">{[1,24,168,720].map((h,i)=><button key={h} aria-pressed={hours===h} onClick={()=>setHours(h)}>{["Час","Сутки","7 дней","30 дней"][i]}</button>)}</div>
  <div className="grid grid-cols-3 gap-3">{[["Получено",bytes(total("rx")),Radio],["Отправлено",bytes(total("tx")),Activity],["Ошибки опроса",total("fail")+" / "+(total("count")+total("fail")),Timer]].map(([label,value,Icon])=><div key={String(label)} className={"rounded-2xl border p-4 "+card}><div className={"flex items-center gap-2 text-xs "+muted}><Icon size={16}/>{String(label)}</div><strong className="mt-2 block text-xl">{total("count")||total("fail")?String(value):"—"}</strong></div>)}</div>
  <section className={"rounded-2xl border p-5 "+card}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{metric==="Трафик"?"Объём по интервалам":"Максимум по минутным снимкам"}</h3>
    <div className="flex gap-1">{["Трафик","°C","RAM","Нагрузка"].map(m=><button key={m} className={"rounded-lg px-3 py-1.5 text-xs "+(m===metric?"bg-blue-600 text-white":muted)} onClick={()=>choose(m)}>{m}</button>)}</div></div>
    <div className="mt-5 flex h-36 gap-1.5">{buckets.map(b=><div key={b.t} title={time(b.t)+" · "+fmt(b)} className="flex flex-1 flex-col justify-end overflow-hidden rounded-md bg-slate-400/10 hover:bg-slate-400/25">
    <div className="bg-indigo-400" style={{height:b.b/max*100+"%"}}/><div className="bg-teal-500" style={{height:b.a/max*100+"%",minHeight:b.n?2:0}}/></div>)}</div>
    <div className={"mt-2 flex justify-between text-xs "+muted}><span>{time(buckets[0].t)}</span>{metric==="Трафик"&&<span><b className="text-teal-600">↓ Входящий</b>　<b className="text-indigo-500">↑ Исходящий</b></span>}<span>Сейчас</span></div>
    <p className={"mt-4 text-xs leading-5 "+muted}>Локально за 30 дней. Данные собираются при открытом окне. Трафик учитывается по разнице счётчиков WAN, с возможными пропусками. Ошибка опроса не обязательно означает обрыв интернета.</p>
    {history.warning&&<p>Запись истории на диск недоступна.</p>}
  </section>
  <section className={"rounded-2xl border p-4 "+card}><h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Server size={16}/> Возможности роутера</h3>
    <div className="flex flex-wrap gap-2">{[["SSH",!!stats],["Clash API",api],["Список потоков",features.includes("conntrack")],["Wi-Fi",features.includes("iw")],["SQM",features.includes("sqm")],["Резервная копия",features.includes("sysupgrade")],[engine,!!stats&&engine!=="VPN"]].map(([label,ok])=><span className={"rounded-lg px-3 py-2 text-xs "+(ok?"bg-teal-500/10 text-teal-600":"bg-slate-400/10 "+muted)} key={String(label)}>{ok?"✓ ":"? "}{label}</span>)}</div>
    <p className={"mt-2 text-xs "+muted}>✓ Обнаружено　? Не удалось подтвердить</p>
  </section>
  <button className={"flex items-center gap-1 text-xs "+muted} onClick={()=>{if(confirm("Удалить историю показателей этого роутера?"))history.clear()}}><ShieldCheck size={14}/> Очистить историю</button>
 </div>
}
