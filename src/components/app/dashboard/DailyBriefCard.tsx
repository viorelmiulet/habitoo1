import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { CalendarCheck,ChevronRight,RefreshCw,Sparkles,Clock,X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { getDailyBrief,ignoreHomeActionGroup,setHomeActionPreference } from '@/lib/daily-brief/daily-brief.functions';
import { groupHomeActions,type ActionKind } from '@/lib/daily-brief/actions';
import { briefDate } from '@/lib/daily-brief/brief';
import { cn } from '@/lib/utils';
import { Stagger,rowIn } from '@/components/motion';
/** Câte acțiuni arată un grup deschis înainte de „Vezi toate”. */
export const GROUP_PREVIEW=5;
const ROW_BUTTON='h-7 gap-1 px-2 text-xs';
export function DailyBriefCard({userId,organizationId}:{userId:string;organizationId:string}){
 const [agent,setAgent]=useState('all');
 // Grupurile sunt închise implicit; „Vezi toate” deschide grupul cu lista completă.
 const [open,setOpen]=useState<ReadonlySet<ActionKind>>(new Set());const [full,setFull]=useState<ReadonlySet<ActionKind>>(new Set());
 const toggle=(set:ReadonlySet<ActionKind>,kind:ActionKind,on:boolean)=>{const next=new Set(set);if(on)next.add(kind);else next.delete(kind);return next;};
 const load=useServerFn(getDailyBrief);const save=useServerFn(setHomeActionPreference);const ignoreGroup=useServerFn(ignoreHomeActionGroup);const client=useQueryClient();
 const filter=agent==='all'?{}:{agentId:agent};const key=['daily-brief',userId,organizationId,briefDate(new Date()),agent];
 const query=useQuery({queryKey:key,queryFn:()=>load({data:filter}),staleTime:60000,retry:false});
 const refresh=useMutation({mutationFn:()=>load({data:{...filter,refresh:true}}),onSuccess:data=>client.setQueryData(key,data)});
 const preference=useMutation({mutationFn:(v:{actionId:string;mode:'snooze'|'ignore'})=>save({data:{...v,...filter}}),onSuccess:()=>refresh.mutate()});
 const ignoreAll=useMutation({mutationFn:(kind:ActionKind)=>ignoreGroup({data:{kind,...filter}}),onSuccess:()=>refresh.mutate()});
 const data=query.data?.data;const actions=data?.actions??[];const groups=groupHomeActions(actions);
 const busy=preference.isPending||ignoreAll.isPending||refresh.isPending;
 return <section id="home-actions" aria-label="Top acțiuni" className="min-w-0 border-b border-border py-5 sm:py-6">
 <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarCheck className="size-5 text-gold-dark"/>Top acțiuni</h2><div className="flex flex-wrap gap-2">
 {data?.isAdmin?<Select value={agent} onValueChange={setAgent}><SelectTrigger className="w-52" aria-label="Filtrează după agent"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Toată agenția</SelectItem>{data.agents.map(a=><SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select>:null}
 <Button variant="outline" size="sm" disabled={query.isPending||refresh.isPending} onClick={()=>refresh.mutate()}><RefreshCw className="size-4"/>Actualizează</Button></div></div>
 {query.isPending?<div className="mt-4 space-y-2" role="status" aria-busy="true" data-testid="home-actions-skeleton"><span className="sr-only">Se încarcă…</span>{[0,1,2,3].map(i=><Skeleton key={i} className="h-9"/>)}</div>:null}
 {query.isError||refresh.isError||preference.isError||ignoreAll.isError?<p role="alert" className="mt-3 text-sm text-destructive">Acțiunile nu au putut fi actualizate. Încearcă din nou.</p>:null}
 {query.data?.sentence?<p className="mt-3 flex items-start gap-2 text-sm"><Sparkles className="mt-0.5 size-4 shrink-0 text-gold-dark"/>{query.data.sentence}</p>:null}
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
     <Button variant="ghost" size="sm" className={ROW_BUTTON} aria-label={`Ignoră toate: ${group.label}`} disabled={busy} onClick={()=>ignoreAll.mutate(group.kind)}><X className="size-3.5"/>Ignoră toate</Button>
    </div>
   </div>
   {isOpen?<div id={panel} className="pb-2 pl-6">
    <ol className="divide-y divide-border/60">{shown.map(a=><li key={a.id} className="row-hover grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md py-1">
     <p className="min-w-0 truncate text-sm" title={`${a.title} · ${a.reason}`}><span className="font-medium">{a.title}</span><span className="text-muted-foreground"> · {a.reason}</span></p>
     <div className="flex shrink-0 items-center gap-1">
      <Button asChild variant="outline" size="sm" className={ROW_BUTTON}><Link to={a.to} search={a.search as never}>{a.button}</Link></Button>
      <Button variant="ghost" size="sm" className={ROW_BUTTON} aria-label="Amână 1 zi" disabled={busy} onClick={()=>preference.mutate({actionId:a.id,mode:'snooze'})}><Clock className="size-3.5"/><span className="max-sm:sr-only">Amână 1 zi</span></Button>
      <Button variant="ghost" size="sm" className={ROW_BUTTON} aria-label="Ignoră" disabled={busy} onClick={()=>preference.mutate({actionId:a.id,mode:'ignore'})}><X className="size-3.5"/><span className="max-sm:sr-only">Ignoră</span></Button>
     </div>
    </li>)}</ol>
    {group.actions.length>GROUP_PREVIEW&&isFull?<Button className={cn('mt-1',ROW_BUTTON)} variant="ghost" size="sm" onClick={()=>setFull(toggle(full,group.kind,false))}>Arată primele {GROUP_PREVIEW}</Button>:null}
   </div>:null}
  </div>;})}</Stagger>
 </section>;
}
