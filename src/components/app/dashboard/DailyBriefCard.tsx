import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { CalendarCheck,ChevronRight,RefreshCw,Sparkles,Clock,X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { getDailyBrief,getDailyBriefPrices,ignoreHomeActionGroup,setHomeActionPreference } from '@/lib/daily-brief/daily-brief.functions';
import { groupHomeActions,mergePriceActions,type ActionKind } from '@/lib/daily-brief/actions';
import { briefDate,LIST_WAIT_MS,PRICE_WAIT_MS,stopAfter } from '@/lib/daily-brief/brief';
import { cn } from '@/lib/utils';
import { Stagger,rowIn } from '@/components/motion';
/** Câte acțiuni arată un grup deschis înainte de „Vezi toate”. */
export const GROUP_PREVIEW=5;
/** De câte ori la rând mai cere cardul prețurile rămase, după prima cerere. */
const PRICE_ROUNDS=4;
/** Cererea se oprește când cardul renunță la ea (pagina e părăsită, filtrul se schimbă) sau la limita de timp. */
async function limited<T>(signal:AbortSignal|undefined,ms:number,run:(signal:AbortSignal)=>Promise<T>):Promise<T>{const stop=stopAfter(signal,ms);try{return await run(stop.signal);}finally{stop.done();}}
const ROW_BUTTON='h-7 gap-1 px-2 text-xs';
export function DailyBriefCard({userId,organizationId}:{userId:string;organizationId:string}){
 const [agent,setAgent]=useState('all');
 // Grupurile sunt închise implicit; „Vezi toate” deschide grupul cu lista completă.
 const [open,setOpen]=useState<ReadonlySet<ActionKind>>(new Set());const [full,setFull]=useState<ReadonlySet<ActionKind>>(new Set());
 const toggle=(set:ReadonlySet<ActionKind>,kind:ActionKind,on:boolean)=>{const next=new Set(set);if(on)next.add(kind);else next.delete(kind);return next;};
 const load=useServerFn(getDailyBrief);const loadPrices=useServerFn(getDailyBriefPrices);const save=useServerFn(setHomeActionPreference);const ignoreGroup=useServerFn(ignoreHomeActionGroup);const client=useQueryClient();
 const filter=agent==='all'?{}:{agentId:agent};const key=['daily-brief',userId,organizationId,briefDate(new Date()),agent];
 // Lista calculată cel mai recent azi apare imediat; cea nouă o înlocuiește când sosește.
 const kept=useQuery({queryKey:[...key,'kept'],queryFn:()=>load({data:{cached:true}}),enabled:agent==='all',staleTime:Infinity,gcTime:0,retry:false});
 const query=useQuery({queryKey:key,queryFn:({signal})=>limited(signal,LIST_WAIT_MS,s=>load({data:filter,signal:s})),staleTime:60000,retry:false});
 // „Actualizează” reface și estimările de preț; reîmprospătarea de după „Ignoră” sau „Amână” le păstrează pe cele de azi.
 const [force,setForce]=useState(false);
 const refresh=useMutation({mutationFn:(_again:boolean)=>limited(undefined,LIST_WAIT_MS,s=>load({data:{...filter,refresh:true},signal:s})),onSuccess:(data,again)=>{setForce(again);client.setQueryData(key,data);}});
 // Lista apare fără prețuri; acțiunile de preț se cer după ea și se adaugă când sunt gata. Dacă eșuează, lista rămâne.
 const prices=useQuery({queryKey:[...key,'prices',query.dataUpdatedAt,force],enabled:query.data?.data.pricesPending===true,staleTime:Infinity,gcTime:0,retry:false,queryFn:async({signal})=>{
  let result=await limited(signal,PRICE_WAIT_MS,s=>loadPrices({data:{...filter,...(force?{refresh:true}:{})},signal:s}));
  for(let round=0;result.pending&&round<PRICE_ROUNDS;round+=1)result=await limited(signal,PRICE_WAIT_MS,s=>loadPrices({data:filter,signal:s}));
  return result;
 }});
 // Rândul dispare imediat; dacă salvarea eșuează, revine. Lista se reîmprospătează în fundal.
 const [hidden,setHidden]=useState<ReadonlySet<string>>(new Set());
 const hide=(ids:string[],on:boolean)=>setHidden(prev=>{const next=new Set(prev);for(const id of ids){if(on)next.add(id);else next.delete(id);}return next;});
 const preference=useMutation({mutationFn:(v:{actionId:string;mode:'snooze'|'ignore'})=>save({data:{...v,...filter}}),onMutate:v=>hide([v.actionId],true),onError:(_e,v)=>hide([v.actionId],false),onSuccess:()=>refresh.mutate(false)});
 const ignoreAll=useMutation({mutationFn:(v:{kind:ActionKind;ids:string[]})=>ignoreGroup({data:{kind:v.kind,actionIds:v.ids,...filter}}),onMutate:v=>hide(v.ids,true),onError:(_e,v)=>hide(v.ids,false),onSuccess:()=>refresh.mutate(false)});
 const shown=query.data??(agent==='all'?kept.data:null)??null;
 const pricing=!!query.data?.data.pricesPending;
 const updating=(!query.data&&!!shown&&query.isPending)||(pricing&&prices.isFetching);
 const waiting=!shown&&(query.isPending||(agent==='all'&&kept.isPending&&!query.isError));
 const data=shown?.data;const listed=pricing&&prices.data?mergePriceActions(data?.actions??[],prices.data.actions):data?.actions??[];const actions=listed.filter(a=>!hidden.has(a.id));
 const incomplete=!!data?.partial||(pricing&&!prices.isFetching&&(prices.isError||prices.data?.pending===true));const groups=groupHomeActions(actions);
 return <section id="home-actions" aria-label="Top acțiuni" className="hb-panel min-w-0">
 <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarCheck className="size-5 text-gold-dark"/>Top acțiuni{updating?<span role="status" className="text-xs font-normal text-muted-foreground">Se actualizează…</span>:null}</h2><div className="flex flex-wrap gap-2">
 {data?.isAdmin?<Select value={agent} onValueChange={setAgent}><SelectTrigger className="w-52" aria-label="Filtrează după agent"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Toată agenția</SelectItem>{data.agents.map(a=><SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select>:null}
 <Button variant="outline" size="sm" disabled={waiting||refresh.isPending} onClick={()=>refresh.mutate(true)}><RefreshCw className="size-4"/>Actualizează</Button></div></div>
 {waiting?<div className="mt-4 space-y-2" role="status" aria-busy="true" data-testid="home-actions-skeleton"><span className="sr-only">Se încarcă…</span>{[0,1,2,3].map(i=><Skeleton key={i} className="h-9"/>)}</div>:null}
 {query.isError||refresh.isError||preference.isError||ignoreAll.isError?<p role="alert" className="mt-3 text-sm text-destructive">Acțiunile nu au putut fi actualizate. Încearcă din nou.</p>:null}
 {incomplete?<p role="status" data-testid="home-actions-partial" className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"><span>O parte din acțiuni nu s-a putut încărca.</span><Button variant="outline" size="sm" className={ROW_BUTTON} disabled={refresh.isPending||prices.isFetching} onClick={()=>{if(data?.partial)refresh.mutate(true);else void prices.refetch();}}>Reîncearcă</Button></p>:null}
 {shown?.sentence?<p className="mt-3 flex items-start gap-2 text-sm"><Sparkles className="mt-0.5 size-4 shrink-0 text-gold-dark"/>{shown.sentence}</p>:null}
 {data&&!actions.length?<p className="mt-4 text-sm text-muted-foreground">Nimic de rezolvat acum.</p>:null}
 <Stagger className="mt-4 divide-y divide-border">{groups.map((group,index)=>{
  const isOpen=open.has(group.kind);const isFull=full.has(group.kind);const panel=`home-actions-${group.kind}`;
  const shown=isFull?group.actions:group.actions.slice(0,GROUP_PREVIEW);
  return <div key={group.kind} data-action-group={group.kind} className={rowIn(index)}>
   <div className="row-hover grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md">
    <button type="button" aria-expanded={isOpen} aria-controls={panel} onClick={()=>setOpen(toggle(open,group.kind,!isOpen))} className="flex min-h-11 min-w-0 items-center gap-2 rounded-md text-left text-sm font-semibold outline-hidden focus-visible:ring-3 focus-visible:ring-ring">
     <ChevronRight aria-hidden className={cn('size-4 shrink-0 text-muted-foreground transition-transform',isOpen&&'rotate-90')}/><span className="truncate">{group.label} ({group.actions.length})</span>
    </button>
    <div className="flex shrink-0 gap-1">
     <Button variant="ghost" size="sm" className={ROW_BUTTON} aria-label={`Vezi toate: ${group.label}`} onClick={()=>{setOpen(toggle(open,group.kind,true));setFull(toggle(full,group.kind,true));}}>Vezi toate</Button>
     <Button variant="ghost" size="sm" className={ROW_BUTTON} aria-label={`Ignoră toate: ${group.label}`} onClick={()=>ignoreAll.mutate({kind:group.kind,ids:group.actions.map(a=>a.id)})}><X className="size-3.5"/>Ignoră toate</Button>
    </div>
   </div>
   {isOpen?<div id={panel} className="pb-2 pl-6">
    <ol className="divide-y divide-border/60">{shown.map(a=><li key={a.id} className="row-hover grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md py-1">
     <p className="min-w-0 truncate text-sm" title={`${a.title} · ${a.reason}`}><span className="font-medium">{a.title}</span><span className="text-muted-foreground"> · {a.reason}</span></p>
     <div className="flex shrink-0 items-center gap-1">
      <Button asChild variant="outline" size="sm" className={ROW_BUTTON}><Link to={a.to} search={a.search as never}>{a.button}</Link></Button>
      <Button variant="ghost" size="sm" className={ROW_BUTTON} aria-label="Amână 1 zi" onClick={()=>preference.mutate({actionId:a.id,mode:'snooze'})}><Clock className="size-3.5"/><span className="max-sm:sr-only">Amână 1 zi</span></Button>
      <Button variant="ghost" size="sm" className={ROW_BUTTON} aria-label="Ignoră" onClick={()=>preference.mutate({actionId:a.id,mode:'ignore'})}><X className="size-3.5"/><span className="max-sm:sr-only">Ignoră</span></Button>
     </div>
    </li>)}</ol>
    {group.actions.length>GROUP_PREVIEW&&isFull?<Button className={cn('mt-1',ROW_BUTTON)} variant="ghost" size="sm" onClick={()=>setFull(toggle(full,group.kind,false))}>Arată primele {GROUP_PREVIEW}</Button>:null}
   </div>:null}
  </div>;})}</Stagger>
 </section>;
}
