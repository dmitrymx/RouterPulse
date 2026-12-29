export type Point={t:number;rx:number;tx:number;temp:number|null;load:number;ram:number;count:number;fail:number};
export function record(history:Point[],p:Point) {
 const last=history.at(-1);
 const rows=history.filter(x=>x.t>=p.t-30*86400000);
 if(last && Math.floor(last.t/60000)===Math.floor(p.t/60000)){
   rows[rows.length-1]={...p,rx:last.rx+p.rx,tx:last.tx+p.tx,fail:last.fail+p.fail,count:last.count+p.count};
 }else rows.push(p);
 return rows;
}
export function delta(old:number,next:number){return old>0&&next>=old?next-old:0}
export function escapeWifi(s:string){return s.replace(/([\\;,:"])/g,"\\$1")}
export type Probe={time:number;sent:number;received:number;avg:number;max:number;vpn:number|null};
export function summarize(rows:Probe[]){
 let sent=0,received=0,sum=0,errors=0,max=0;
 for(const p of rows){
   sent+=p.sent;received+=p.received;sum+=p.avg*p.received;
   if(!p.sent)errors++;
   max=Math.max(max,p.max);
 }
 return {sent,received,loss:sent?100*(sent-received)/sent:null,avg:received?sum/received:null,max:received?max:null,errors};
}
