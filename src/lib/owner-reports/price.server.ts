import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { estimatePrice, type PriceComparable, type PriceEstimate, type PriceSubject } from './price';

const columns = 'id,title,property_type,transaction_kind,city,usable_surface,surface,rooms,price,currency' as const;
export async function readComplete<T>(query: (a: number,b: number) => PromiseLike<{data:T[]|null;error:unknown}>): Promise<T[]> {
  const all:T[]=[];
  for(let a=0;;a+=500){ const r=await query(a,a+499); if(r.error)throw new Error('Comparabilele nu au putut fi încărcate.'); all.push(...r.data??[]); if((r.data?.length??0)<500)return all; }
}
type PriceRow = { id: string; title: string | null; property_type: string | null; transaction_kind: string | null; city: string | null; usable_surface: number | null; surface: number | null; rooms: number | null; price: number | null; currency: string | null };
const subjectOf = (p: PriceRow): PriceSubject => ({id:p.id,type:p.property_type,transaction:p.transaction_kind,city:p.city,area:p.usable_surface??p.surface,rooms:p.rooms,currency:p.currency??''});
const ownComparable = (c: PriceRow): PriceComparable => ({id:c.id,type:c.property_type,transaction:c.transaction_kind,city:c.city,area:c.usable_surface??c.surface,rooms:c.rooms,currency:c.currency??'',price:c.price??0,title:c.title??'',source:'Habitoo · ofertele accesibile ale agenției',url:null});
type AcpRow = { id: string; source_property_id: string | null; source_name: string | null; source_type: string; snapshot: unknown };
/** Caller RLS governs private comparables. Owner/client data is never copied. */
function acpComparables(rows: AcpRow[], visibleOwn: (id: string) => boolean): PriceComparable[] {
  const out: PriceComparable[] = [];
  for(const c of rows){
    if(c.source_property_id && !visibleOwn(c.source_property_id))continue;
    const s=c.snapshot as {title?:string;url?:string;subject?:{propertyType?:string;transactionType?:string;city?:string;usableArea?:number;rooms?:number;price?:number;currency?:string}}|null;
    const v=s?.subject;if(!v)continue;
    out.push({id:c.source_property_id??c.id,title:s?.title??'Ofertă comparabilă',url:typeof s?.url==='string' && /^https?:\/\//.test(s.url)?s.url:null,source:c.source_name??c.source_type,type:v.propertyType??null,transaction:v.transactionType??null,city:v.city??null,area:v.usableArea??null,rooms:v.rooms??null,price:v.price??0,currency:v.currency??''});
  }
  return out;
}
export async function loadPriceEstimate(db: SupabaseClient<Database>, organizationId: string, propertyId: string, agentId?:string) {
  const {data:p,error}=await db.from('properties').select(columns).eq('id',propertyId).eq('organization_id',organizationId).is('deleted_at',null).maybeSingle();
  if(error || !p)throw new Error('Anunțul nu este disponibil.');
  const subject=subjectOf(p);
  const own = await readComplete((a,b)=>{
    let q=db.from('properties').select(columns).eq('organization_id',organizationId).eq('status','active').is('deleted_at',null).is('archived_at',null).neq('id',propertyId);
    if(agentId)q=q.eq('assigned_to',agentId);
    return q.order('id').range(a,b);
  });
  const rows:PriceComparable[]=own.map(ownComparable);
  if(p.city){
    const map=await readComplete((a,b)=>db.from('listings').select('id,title,property_type,transaction_type,city,surface,rooms,price,currency,source,url').eq('city',p.city??'').neq('source','facebook').order('id').range(a,b));
    rows.push(...map.map(c=>({id:`map:${c.id}`,title:c.title??'Ofertă MAP',type:c.property_type,transaction:c.transaction_type,city:c.city,area:c.surface,rooms:c.rooms,price:c.price??0,currency:c.currency??'',source:`MAP · ${c.source}`,url:c.url})));
  }
  const {data:analysis,error:ae}=await db.from('acp_analyses').select('id').eq('property_id',propertyId).eq('organization_id',organizationId).eq('status','completed').order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(ae)throw new Error('Analiza ACP nu a putut fi citită.');
  if(analysis){
    const acp=await readComplete((a,b)=>db.from('acp_comparables').select('id,source_property_id,source_name,source_type,snapshot').eq('analysis_id',analysis.id).eq('is_selected',true).eq('is_outlier',false).order('id').range(a,b));
    rows.push(...acpComparables(acp,id=>own.some(o=>o.id===id)));
  }
  return estimatePrice(subject,rows);
}

export type PriceBatch = { estimates: Map<string, PriceEstimate>; pending: string[] };
const TIMED_OUT = Symbol('timed-out');
/**
 * Aceeași estimare ca `loadPriceEstimate`, pentru multe anunțuri odată: ofertele agenției sunt cele deja citite
 * (`own`, cu același filtru și aceeași ordine), ofertele de la particulari se citesc o dată pe oraș, iar analizele ACP
 * în loturi. Se oprește la `deadline`; anunțurile neterminate rămân în `pending`. Orașele se citesc în paralel.
 */
export async function loadPriceEstimates(db: SupabaseClient<Database>, organizationId: string, subjects: PriceRow[], own: PriceRow[], options: { deadline: number; concurrency?: number }): Promise<PriceBatch> {
  const estimates = new Map<string, PriceEstimate>();
  const left = () => options.deadline - Date.now();
  const pending = () => subjects.filter(p => !estimates.has(p.id)).map(p => p.id);
  if (!subjects.length || left() <= 0) return { estimates, pending: pending() };
  const ownRows = own.map(ownComparable);
  const ownIds = new Set(own.map(o => o.id));
  // Cea mai nouă analiză ACP încheiată a fiecărui anunț și comparabilele ei alese.
  const ids = subjects.map(p => p.id);
  const chunks: string[][] = []; for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const analyses = (await Promise.all(chunks.map(chunk => readComplete((a,b)=>db.from('acp_analyses').select('id,property_id,created_at').in('property_id',chunk).eq('organization_id',organizationId).eq('status','completed').order('created_at',{ascending:false}).order('id').range(a,b))))).flat();
  const latest = new Map<string, string>();
  for (const a of analyses) if (a.property_id && !latest.has(a.property_id)) latest.set(a.property_id, a.id);
  const analysisIds = [...latest.values()];
  const acpChunks: string[][] = []; for (let i = 0; i < analysisIds.length; i += 100) acpChunks.push(analysisIds.slice(i, i + 100));
  const acpRows = (await Promise.all(acpChunks.map(chunk => readComplete((a,b)=>db.from('acp_comparables').select('id,analysis_id,source_property_id,source_name,source_type,snapshot').in('analysis_id',chunk).eq('is_selected',true).eq('is_outlier',false).order('id').range(a,b))))).flat();
  const acpByAnalysis = new Map<string, AcpRow[]>();
  for (const c of acpRows) { const list = acpByAnalysis.get(c.analysis_id) ?? []; list.push(c); acpByAnalysis.set(c.analysis_id, list); }
  const byCity = new Map<string, PriceRow[]>();
  for (const p of subjects) { const city = p.city ?? ''; const list = byCity.get(city) ?? []; list.push(p); byCity.set(city, list); }
  const queue = [...byCity.entries()];
  const pool = db as unknown as { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };
  async function worker() {
    for (;;) {
      const next = queue.shift();
      if (!next || left() <= 0) return;
      const [city, list] = next;
      const areas = list.map(p => p.usable_surface ?? p.surface ?? 0).filter(n => n > 0);
      let map: PriceComparable[] = [];
      if (city && areas.length) {
        const read = await Promise.race([
          pool.rpc('home_price_pool', { _city: city, _min_surface: Math.floor(Math.min(...areas) * .75), _max_surface: Math.ceil(Math.max(...areas) * 1.25) }),
          new Promise<typeof TIMED_OUT>(resolve => setTimeout(() => resolve(TIMED_OUT), Math.max(0, left()))),
        ]);
        if (read === TIMED_OUT) return;
        if (read.error) throw new Error(`home_price_pool: ${read.error.message}`);
        map = ((read.data ?? []) as [string, string | null, string | null, number | null, number | null, number | null, string | null, string, string | null][])
          .map(c => ({id:`map:${c[0]}`,title:'Ofertă MAP',type:c[1],transaction:c[2],city,area:c[3],rooms:c[4],price:c[5]??0,currency:c[6]??'',source:`MAP · ${c[7]}`,url:c[8]}));
      }
      for (const p of list) {
        if (left() <= 0) return;
        const subject = subjectOf(p);
        const area = subject.area;
        const analysis = latest.get(p.id);
        const acp = analysis ? acpComparables(acpByAnalysis.get(analysis) ?? [], id => ownIds.has(id)) : [];
        // Aceleași condiții numerice pe care le aplică și estimatePrice; restul regulilor rămân acolo.
        const near = (c: PriceComparable) => !!c.area && c.price > 0 && c.currency === subject.currency && !!area && c.area >= area * .75 && c.area <= area * 1.25;
        estimates.set(p.id, estimatePrice(subject, [...ownRows.filter(near), ...map.filter(near), ...acp]));
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(options.concurrency ?? 4, queue.length)) }, worker));
  return { estimates, pending: pending() };
}
