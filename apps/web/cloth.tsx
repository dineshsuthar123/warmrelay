import {useMemo, useState, useLayoutEffect, useRef} from "react";
import {ArrowRight, ArrowUpRight, Clock3, Flag, CheckCheck, Truck, ClipboardCheck, X} from "lucide-react";
import type {Board,Need,Lot} from "../../packages/contracts";
import {canSend,open} from "../../packages/domain";
import {totals, sortedNeeds, coverage, eligibility, contains, matches, short, site, type Task} from "./presentation";
import {StableList,Empty,age,date,time,stamp,blankets} from "./ui";
import type {ViewProps,Nav} from "./board";

export const alternatives = (n:number)=>n+" possible "+(n===1?"match":"matches");
export function stockCondition(b:Board,l:Lot,point=site(b,l.collectionPointId)){
 const now=Date.parse(b.now);
 if(!l.availableQty)return "No available stock";
 if(!point)return "Collection point unavailable";
 if(canSend(now,l,point))return "Ready for collection";
 if(!l.accepted)return "Inspection not accepted";
 if(!open(now,point))return "Outside collection point hours";
 return l.start>b.now?"Collection window not open":"Collection window closed";
}
export function needCondition(b:Board,n:Need,location=site(b,n.receivingSiteId)){
 return eligibility(b.now,n,location)||(n.openBalance>0?"Open":n.openBalance<0?"Above target":n.targetQty?"Covered":"No demand");
}
export function RequestFacts({b,n}:{b:Board;n:Need}){
 const c=coverage(n);
 return <>
 <span className="need-figures">{n.targetQty} requested · {c.commitment} committed · {n.fulfilledQty} received</span>
 {c.totalExcess>0&&<span className="excess">Above target by {c.totalExcess} · {c.activeExcess} active · {c.historicalExcess} already received</span>}
 <small className="metadata"><span><Clock3/>{date(n.start)===date(n.end)?time(n.start):stamp(n.start)} – {stamp(n.end)}</span> IST</small>
 <small>Confirmed {age(b.now,n.confirmedAt)} · Request #{short(n.id)}</small></>
}
function ReceivingField({b,n,name,condition,count,inspect,opened}:{b:Board;n:Need;name:string;condition:string;count?:number;inspect:(e:React.MouseEvent<HTMLButtonElement>)=>void;opened?:boolean}){
 const c=coverage(n), denominator=(n.targetQty+c.totalExcess)||1;
 return <button className="coverage-row cloth-need" aria-expanded={opened} onClick={inspect}>
 <span className="place">{name}</span>
 <span className="need-grade">{n.urgency==="HIGH"?<span><Flag/> High priority</span>:"Standard priority"} · {condition}</span>
 <span className="balance"><strong>{c.unassigned}</strong> unassigned</span>
 <span className="warp" aria-hidden="true"><i style={{width:n.fulfilledQty*100/denominator+"%"}}/><i style={{width:c.commitment*100/denominator+"%"}}/></span>
 <RequestFacts b={b} n={n}/>
 <span className="cloth-action">{opened?"Close inspection":count===undefined?"Review request":count?"Inspect "+alternatives(count):"Check request"} {opened?<X/>:<ArrowRight/>}</span>
 </button>
}
export function Coverage({b,n,go}:{b:Board;n:Need;go:Nav}){
 return <ReceivingField b={b} n={n} condition={needCondition(b,n)} name={site(b,n.receivingSiteId)?.name??"Site unavailable"} inspect={()=>go("need/"+n.id)}/>
}

// Use every authorized entity. A suggestion is a pairing, never a new lot.
export function clothData(b:Board,all:Task[]){
 const points=new Map(b.locations.map(p=>[p.id,p]));
 const sources=new Map<string,Task[]>(), byNeed=new Map<string,Task[]>(), ready=new Set<string>();
 const reasons=new Set<string>();
 for(const lot of b.lots) {
  const p=points.get(lot.collectionPointId);
  if(p&&lot.availableQty&&canSend(Date.parse(b.now),lot,p))ready.add(lot.id);
  else if(lot.availableQty)reasons.add(stockCondition(b,lot,p));
 }
 for(const t of all){
  const a=byNeed.get(t.n.id)??[]; a.push(t);byNeed.set(t.n.id,a);
  if(!t.m){
   const list=sources.get(t.n.id)??[];
   list.push(t);sources.set(t.n.id,list)
  }
 }
 const fields=sortedNeeds(b).map(n=>{
  const point=points.get(n.receivingSiteId);
  const pairs=sources.get(n.id)??[];
  const lots=[...new Map(pairs.map(t=>[t.l.id,t])).values()];
  return {id:n.id,n,condition:needCondition(b,n,point),name:point?.name??"Site unavailable",lots,count:pairs.length,points:new Set(lots.map(t=>t.from.id)).size,related:byNeed.get(n.id)??[]};
 });
 return {fields,totals:totals(b),ready,reasons:[...reasons],points};
}
type Field=ReturnType<typeof clothData>["fields"][number];

function StockOrigin({data,go}:{data:ReturnType<typeof clothData>;go:Nav}){
 const {available,ready}=data.totals;
 return <section className="origin">
 <h2>Shared stock <span className="sr-only">across the drive</span></h2>
 <span className="stock-number">{available??"Unavailable"}</span>
 <span className="stock-unit">blankets available</span>
 <span className="stock-ready">{ready??"Unavailable"} ready for collection</span>
 {ready===0&&!!available&&<small>{data.reasons.join(" · ")}</small>}
 <button onClick={()=>go("inventory")} className="stock-open"><span aria-hidden="true" className="wool-stack"/>Inspect stock <ArrowUpRight/></button>
 </section>
}
function CustodyEdge({s}:{s:ReturnType<typeof totals>}){
 return <div className="custody-edge" role="group" aria-label="Whole drive blanket counts">
 <svg viewBox="0 0 1000 28" preserveAspectRatio="none" aria-hidden="true"><path d="M-5 23 Q64 3 125 12 T375 12 Q470 25 625 12 T875 12 Q940 19 1010 3"/></svg>
 {([["Reserved",s.reserved,Clock3],["With volunteer",s.moving,Truck],["Awaiting receipt",s.reported,ClipboardCheck],["Confirmed received",s.received,CheckCheck]] as const).map(([label,value,Icon])=><span key={label}><Icon/> <b>{value}</b> {label}</span>)}
 </div>
}
function SourceFan({field:f,choose,go,close,reason}:{field:Field;choose:(t:Task)=>void;go:Nav;close:()=>void;reason:string}){
 const panel=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{const el=panel.current!;const area=el.parentElement!;
 if(area.offsetHeight<=innerHeight)area.scrollIntoView({block:"nearest"});else el.scrollIntoView({block:"nearest"})
 },[f.id]);
 return <div ref={panel} className="source-fan" aria-label={"Sources for "+f.name} role="region">
 <h3>{f.name} · {f.count?alternatives(f.count):"No possible matches"}</h3>
 {f.count?<><p>{f.lots.length} eligible {f.lots.length===1?"lot":"lots"} at {f.points} collection {f.points===1?"point":"points"}. These options share stock. Inspection reserves nothing.</p>
 <StableList className="lot-links" items={f.lots} render={t=><button className="source-link match" key={t.l.id} onClick={()=>choose(t)}>
 <strong>{t.from.name}</strong><span>Lot #{short(t.l.id)} · {t.l.availableQty} available</span>
 <span className="cloth-action">Review {blankets(t.q)} <ArrowRight/></span>
 </button>}/></>:<p>{f.condition!=="Open"?f.condition:reason}. Review the window and remaining demand.</p>}
 <div className="row spread wrap"><button className="text" onClick={()=>go("need/"+f.id)}>Review request <ArrowUpRight/></button><button className="text" onClick={close}>Close sources <X/></button></div>
 </div>
}
function PreviewThread({origin,target}:{origin:HTMLElement|null;target:HTMLElement|null}){
 const layer=useRef<SVGSVGElement>(null);
 useLayoutEffect(()=>{
 if(!origin||!target||!layer.current)return;
 const svg=layer.current;
 function fit(){
 const r=svg.getBoundingClientRect(),a=origin!.getBoundingClientRect(),b=target!.getBoundingClientRect();
 const edge=svg.parentElement!.parentElement!.previousElementSibling!.getBoundingClientRect();
 const piece=target!.closest<HTMLElement>(".field-piece")!;
 const row=piece.getBoundingClientRect();
 const path=svg.querySelector("path")!;
 const head=svg.querySelector("polyline")!;
 const portrait=matchMedia("(max-width:740px)").matches;
 const first=!piece.previousElementSibling;
 let x=r.width*.33, y=edge.top-r.top+edge.height*.34;
 const originRight=Math.max(a.right-r.left+16,r.width*.29);
 let end=b.left-r.left-12, bottom=b.top+b.height*.62-r.top;
 let curve="";
 if(portrait) {
   x=r.width*.91; y=origin!.parentElement!.offsetHeight-8;
   end=r.width*.95; bottom=row.top-r.top+32;
   curve=`M${x} ${y} Q${r.width*.985} ${y+14} ${r.width*.986} ${y+32} L${r.width*.986} ${bottom-15} Q${r.width*.986} ${bottom} ${end} ${bottom}`;
 }else if(first){
   curve=`M${x} ${y} C${x+12} ${y+47} ${originRight-48} ${bottom-36} ${originRight} ${bottom-18} S${end-36} ${bottom+8} ${end} ${bottom}`;
 }else{
   const track=r.width*.386;
   bottom=row.top-r.top; end=row.left-r.left+row.width*.72;
   curve=`M${x} ${y} C${x+25} 60 ${originRight-30} 158 ${track} ${Math.min(330,bottom-82)} L${track} ${bottom-48} Q${track} ${bottom} ${track+Math.sign(end-track)*20} ${bottom} L${end} ${bottom}`;
 }
 path.setAttribute("d",curve);
 head.setAttribute("transform",`translate(${end} ${bottom}) rotate(${portrait||(!first&&end<r.width*.386)?180:0})`);
 }
 const resize=new ResizeObserver(fit);
 for(const el of [origin,target,svg,svg.parentElement!])resize.observe(el);
 fit();return ()=>resize.disconnect()
 },[origin,target]);
 return <svg ref={layer} aria-hidden="true" className="source-thread"><path/><polyline strokeDasharray="none" points="-9,-6 0,0 -9,6"/></svg>
}

export function WorkingCloth({b,all,go,term,clear,choose,create}:ViewProps&{choose:(t:Task)=>void;create:()=>void}){
 const data=useMemo(()=>clothData(b,all),[b,all]);
 const [opened,select]=useState<string>();
 const [preview,point]=useState<string>();
 const work=useRef<HTMLDivElement>(null);
 const last=useRef<{button:HTMLElement;scroll:number}|undefined>(undefined);
 const fields=data.fields.filter(f=>!term||contains(term,f.name,f.id)||f.related.some(t=>matches(term,t)));
 const [origin,setOrigin]=useState<HTMLElement|null>(null);
 const [target,setTarget]=useState<HTMLElement|null>(null);
 const current=fields.find(f=>f.id===(preview??opened))??fields[0];
 useLayoutEffect(()=>{
  const root=work.current!;
  setOrigin(root.querySelector<HTMLElement>(".stock-unit"));
  setTarget(current?.count?Array.from(root.querySelectorAll<HTMLElement>("[data-field]")).find(el=>el.dataset.field===current.id)?.querySelector<HTMLElement>(".balance")??null:null);
 },[current?.id,current?.count,opened,fields.length,b]);
 function close(){
  select(undefined);
  const prior=last.current;
  if(prior){prior.button.focus({preventScroll:true});window.scrollTo(0,prior.scroll)}
 }
 const reason=data.totals.ready?"No eligible pairing is listed for this request":data.reasons.join(" · ")||"No stock is ready for collection";
 return <div className="cloth" ref={work} onKeyDown={e=>{if(e.key==="Escape"&&opened){e.stopPropagation();close()}}}>
 <div className="fold-edge" aria-hidden="true"/>
 <div className="cloth-body">
 <div className="spread-cloth">
 <StockOrigin data={data} go={go}/>
 {target&&<PreviewThread origin={origin} target={target}/>}
 {current?.count?<span className="thread-label">Possible match <br/>· No stock reserved</span>:null}
 <StableList className="fields" items={fields} render={f=>
 <div key={f.id} data-field={f.id} className="field-piece" data-selected={opened===f.id}
 onPointerEnter={e=>{if(e.pointerType==="mouse")point(f.id)}} onPointerLeave={()=>point(undefined)}
 onFocus={()=>point(f.id)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))point(undefined)}}>
 <ReceivingField b={b} {...f} opened={opened===f.id} inspect={e=>{
 if(opened===f.id)return close();
 last.current={button:e.currentTarget,scroll:scrollY};
 select(f.id);point(f.id)
 }}/>
 {opened===f.id&&<SourceFan field={f} go={go} choose={choose} close={close} reason={reason}/>}
 </div>}/>
 {!fields.length&&<div className="no-requests"><h2>Receiving needs</h2><Empty reset={term?clear:undefined}>{term?"No needs match that search.":"No receiving requests yet."}</Empty>
 {!term&&b.session.role==="coordinator"&&<button className="secondary" onClick={create}>Record need</button>}</div>}
 </div>
 <div className="cloth-index">
 <span>{fields.length} {fields.length===1?"request":"requests"} · {new Set(fields.map(f=>f.n.receivingSiteId)).size} receiving sites</span>
 <span>{alternatives(fields.reduce((sum,f)=>sum+f.count,0))} · shared stock</span>
 <button onClick={()=>go("needs")}>Compare requests <ArrowUpRight/></button>
 </div>
 <CustodyEdge s={data.totals}/>
 </div></div>
}
