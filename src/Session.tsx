import {useEffect,useRef,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {Play,Square} from "lucide-react";
import type {RouterConfig,JitterResult} from "./types";
import {summarize,type Probe} from "./metrics";

export function useSession(cfg:RouterConfig,ip:string,vpn:number|null,settings:boolean){
 const [started,start]=useState(0);
 const [rows,save]=useState<Probe[]>([]);
 const live=useRef(vpn);live.current=vpn;
 const [target,setTarget]=useState("1.1.1.1");
 useEffect(()=>{start(0);save([])},[ip,cfg.host]);
 useEffect(()=>{if(settings)start(0)},[settings]);
 useEffect(()=>{
   if(!started||settings)return;
   let off=false,timer=0;
   async function tick(){
    if(Date.now()-started>=3600000){start(0);return}
    const time=Date.now();
    const p:Probe={time,sent:0,received:0,avg:0,max:0,vpn:null};
    try{
     const r=await invoke<JitterResult>("measure_jitter",{cfg,target,extended:false});
     Object.assign(p,{sent:r.sent,received:r.received,avg:r.avg_ms,max:r.max_ms});
    }catch{ /* A failed SSH request is not a lost ICMP packet. */ }
    if(off)return;
    p.vpn=live.current;
    save(prev=>[...prev,p].slice(-240));
    timer=window.setTimeout(tick,Math.max(1000,15000-(Date.now()-time)));
   }
   tick();return ()=>{off=true;clearTimeout(timer)};
 },[started,settings,target,cfg.host,ip]);
 return {started,rows,target,setTarget:(v:string)=>{save([]);setTarget(v)},begin:()=>{save([]);start(Date.now())},stop:()=>start(0)}
}

export function Session({session,card,muted,ip,busy}:{session:ReturnType<typeof useSession>;card:string;muted:string;ip:string;busy:boolean}){
 const {started,rows,target}=session;
 const result=summarize(rows);
 const recent=rows.slice(-40);
 const top=Math.max(50,...recent.map(r=>r.max));
 return <section className={"rounded-2xl border p-4 "+card}>
  <header className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="text-sm font-semibold">Игровой сеанс {started?"· запись":rows.length?"· завершён":""}</h3>
   <div className="flex gap-2">
    <select aria-label="Контрольный адрес" disabled={!!started} className="rounded-lg border border-slate-400/40 bg-transparent px-2 text-xs" value={target} onChange={e=>session.setTarget(e.target.value)}>
     {["1.1.1.1","8.8.8.8","9.9.9.9"].map(t=><option className="bg-white text-slate-900" key={t}>{t}</option>)}
    </select>
    <button disabled={busy&&!started} onClick={started?session.stop:session.begin} className={"flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-white "+(started?"bg-rose-600":"bg-blue-600")}>
    {started?<Square size={13}/>:<Play size={13}/>}{started?"Остановить":"Начать замеры"}</button>
   </div>
  </header>
  <p className={"mt-2 text-xs leading-5 "+muted}>5 ICMP-запросов с роутера каждые 15 с, до часа. UDP через VPN · {ip||"вся сеть"}. В свёрнутом окне возможны паузы. Вход в настройки завершает запись.</p>
  {!!(started||rows.length)&&<>
    <div className="mt-4 grid grid-cols-4 gap-2">
    {[["Среднее",result.avg===null?"—":result.avg.toFixed(1)+" мс"],["Пик",result.max===null?"—":result.max.toFixed(1)+" мс"],["Потери ICMP",result.loss===null?"—":result.loss.toFixed(1)+"%"],["Ошибки замера",result.errors]].map(([k,v])=><div key={k} className="rounded-xl bg-slate-400/10 p-3"><span className={"block text-xs "+muted}>{k}</span><b>{v}</b></div>)}
    </div>
    <div className="mt-3 flex h-16 items-end gap-1">{recent.map(r=><div className={"max-w-6 flex-1 rounded-t "+(!r.sent?"bg-slate-400":r.received<r.sent?"bg-rose-500":"bg-teal-500")} key={r.time}
      style={{height:Math.max(7,100*r.max/top)+"%"}} title={new Date(r.time).toLocaleTimeString()+" · "+r.received+"/"+r.sent+" · пик "+r.max+" мс · VPN "+(r.vpn??"нет данных")}/>)}</div>
    <details className="mt-3 text-xs"><summary className="cursor-pointer">Замеры · {rows.length} · {result.received}/{result.sent} ответов</summary>
     <div className="mt-2 max-h-40 overflow-auto">{rows.slice().reverse().map(r=><div className="py-1" key={r.time}>{new Date(r.time).toLocaleTimeString()} · {r.sent?r.received+"/"+r.sent+" ответов":"ошибка"} · {r.received?r.avg.toFixed(1)+" мс":"—"} · UDP через VPN {r.vpn??"нет данных"}</div>)}</div>
    </details>
  </>}
 </section>
}
