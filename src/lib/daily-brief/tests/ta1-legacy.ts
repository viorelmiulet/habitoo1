/**
 * TA1 — încărcarea „Top acțiuni” exact cum era înainte de TA1 (copie din istoricul proiectului: citirea listei,
 * estimarea de preț pe anunț și calculul medianei), păstrată numai ca etalon: testul compară rezultatul ei, pe date
 * inventate, cu al încărcării noi. Nu este folosită de aplicație.
 */
/* eslint-disable */
// @ts-nocheck
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { actionAgentScope, buildHomeActions, selectActions, type ActionData } from '../actions';
import { checkListing } from '@/lib/listing-check/rules';
import { normalizePropertyType } from '@/lib/market/normalize';


type PriceSubject = { id: string; type: string | null; transaction: string | null; city: string | null; area: number | null; rooms: number | null; currency: string };
type PriceComparable = PriceSubject & { title: string; price: number; source: string; url: string | null };
type PriceEstimate = { status: 'insufficient'; comparables: []; criteria: string[] } | { status: 'ready'; min: number; max: number; median: number; currency: string; comparables: PriceComparable[]; criteria: string[] };
const key = (s: string | null) => (s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const transaction = (s: string | null) => /rent|inchiri|chirie/.test(key(s)) ? 'rent' : /sale|vanz|vânz/.test(key(s)) ? 'sale' : key(s);

/** Asking prices only. Never infer missing currency, geography or surface. */
function estimatePrice(subject: PriceSubject, rows: PriceComparable[]): PriceEstimate {
  const criteria = ['Același tip de proprietate, tranzacție, oraș și monedă', 'Suprafață între 75% și 125% din suprafața anunțului', 'Diferență de cel mult o cameră, când camerele sunt cunoscute', 'Interval: quartilele prețurilor cerute; nu sunt tranzacții confirmate'];
  const seen = new Set<string>();
  const comparables = rows.filter(c => {
    const identity = c.url || c.id;
    if (c.id === subject.id || seen.has(c.id) || seen.has(identity) || c.source.toLowerCase().includes('facebook')) return false;
    if (!subject.type || !subject.transaction || !subject.city || !subject.area || !c.area || !Number.isFinite(c.price) || c.price <= 0) return false;
    if (!normalizePropertyType(subject.type) || normalizePropertyType(c.type) !== normalizePropertyType(subject.type) || transaction(c.transaction) !== transaction(subject.transaction) || key(c.city) !== key(subject.city) || c.currency !== subject.currency) return false;
    if (c.area < subject.area * .75 || c.area > subject.area * 1.25 || (c.rooms !== null && subject.rooms !== null && Math.abs(c.rooms - subject.rooms) > 1)) return false;
    seen.add(c.id); seen.add(identity); return true;
  });
  if (comparables.length < 5) return { status: 'insufficient', comparables: [], criteria };
  const prices = comparables.map(c => c.price).sort((a,b) => a-b);
  const q = (p: number) => { const at = (prices.length-1)*p; const lo=prices[Math.floor(at)] ?? 0; const hi=prices[Math.ceil(at)] ?? lo; return lo+(hi-lo)*(at-Math.floor(at)); };
  return { status: 'ready', min: q(.25), max: q(.75), median: q(.5), currency: subject.currency, comparables, criteria };
}

function legacyPriceAlert(estimate: PriceEstimate, price: number | null, publishedAt: string | null, leadDates: string[], now: Date): boolean {
  const from = now.getTime()-30*86400000;
  return estimate.status === 'ready' && price !== null && price-estimate.median > estimate.median*.10 && !!publishedAt && Number.isFinite(Date.parse(publishedAt)) && Date.parse(publishedAt) <= from && !leadDates.some(date => !Number.isFinite(Date.parse(date)) || Date.parse(date) >= from);
}
const columns = 'id,title,property_type,transaction_kind,city,usable_surface,surface,rooms,price,currency' as const;
async function readComplete<T>(query: (a: number,b: number) => PromiseLike<{data:T[]|null;error:unknown}>): Promise<T[]> {
  const all:T[]=[];
  for(let a=0;;a+=500){ const r=await query(a,a+499); if(r.error)throw new Error('Comparabilele nu au putut fi încărcate.'); all.push(...r.data??[]); if((r.data?.length??0)<500)return all; }
}
async function loadPriceEstimate(db: SupabaseClient<Database>, organizationId: string, propertyId: string, agentId?:string) {
  const {data:p,error}=await db.from('properties').select(columns).eq('id',propertyId).eq('organization_id',organizationId).is('deleted_at',null).maybeSingle();
  if(error || !p)throw new Error('Anunțul nu este disponibil.');
  const subject:PriceSubject={id:p.id,type:p.property_type,transaction:p.transaction_kind,city:p.city,area:p.usable_surface??p.surface,rooms:p.rooms,currency:p.currency??''};
  const own = await readComplete((a,b)=>{
    let q=db.from('properties').select(columns).eq('organization_id',organizationId).eq('status','active').is('deleted_at',null).is('archived_at',null).neq('id',propertyId);
    if(agentId)q=q.eq('assigned_to',agentId);
    return q.order('id').range(a,b);
  });
  const rows:PriceComparable[]=own.map(c=>({id:c.id,type:c.property_type,transaction:c.transaction_kind,city:c.city,area:c.usable_surface??c.surface,rooms:c.rooms,currency:c.currency??'',price:c.price??0,title:c.title,source:'Habitoo · ofertele accesibile ale agenției',url:null}));
  if(p.city){
    const map=await readComplete((a,b)=>db.from('listings').select('id,title,property_type,transaction_type,city,surface,rooms,price,currency,source,url').eq('city',p.city??'').neq('source','facebook').order('id').range(a,b));
    rows.push(...map.map(c=>({id:`map:${c.id}`,title:c.title??'Ofertă MAP',type:c.property_type,transaction:c.transaction_type,city:c.city,area:c.surface,rooms:c.rooms,price:c.price??0,currency:c.currency??'',source:`MAP · ${c.source}`,url:c.url})));
  }
  const {data:analysis,error:ae}=await db.from('acp_analyses').select('id').eq('property_id',propertyId).eq('organization_id',organizationId).eq('status','completed').order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(ae)throw new Error('Analiza ACP nu a putut fi citită.');
  if(analysis){
    const acp=await readComplete((a,b)=>db.from('acp_comparables').select('id,source_property_id,source_name,source_type,snapshot').eq('analysis_id',analysis.id).eq('is_selected',true).eq('is_outlier',false).order('id').range(a,b));
    for(const c of acp){
      // Caller RLS governs private comparables. Owner/client data is never copied.
      if(c.source_property_id && !own.some(o=>o.id===c.source_property_id))continue;
      const s=c.snapshot as {title?:string;url?:string;subject?:{propertyType?:string;transactionType?:string;city?:string;usableArea?:number;rooms?:number;price?:number;currency?:string}}|null;
      const v=s?.subject;if(!v)continue;
      rows.push({id:c.source_property_id??c.id,title:s?.title??'Ofertă comparabilă',url:typeof s?.url==='string' && /^https?:\/\//.test(s.url)?s.url:null,source:c.source_name??c.source_type,type:v.propertyType??null,transaction:v.transactionType??null,city:v.city??null,area:v.usableArea??null,rooms:v.rooms??null,price:v.price??0,currency:v.currency??''});
    }
  }
  return estimatePrice(subject,rows);
}
async function completeRows<T>(query:(a:number,b:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>):Promise<T[]> {
 const out:T[]=[];for(let a=0;;a+=500){const r=await query(a,a+499);if(r.error)throw new Error('Acțiunile nu au putut fi încărcate.');out.push(...r.data??[]);if((r.data?.length??0)<500)return out;}
}
export async function legacyLoadDailyBrief(db:SupabaseClient<Database>,organizationId:string,userId:string,now=new Date(),agentId?:string):Promise<ActionData> {
 const admin=await db.rpc('is_org_admin');if(admin.error)throw new Error('Accesul nu a putut fi verificat.');
 const scope=actionAgentScope(userId,admin.data===true,agentId);
 const { isAiFeatureEnabled } = await import('@/lib/ai/features/features.server');
 const leadAiEnabled=await isAiFeatureEnabled(organizationId,'ai_lead_assist');
 const profiles=admin.data===true?await completeRows((a,b)=>db.from('profiles').select('id,full_name').eq('organization_id',organizationId).eq('is_active',true).order('id').range(a,b)):[];
 if(scope && admin.data===true && !profiles.some(p=>p.id===scope))throw new Error('Agentul nu aparține agenției.');
 const scoped=(q:any)=>scope?q.eq('assigned_to',scope):q;
 const [leads,requests,activities,events,properties,matches,listings,contracts,proposals,images,preferences]=await Promise.all([
  completeRows((a,b)=>scoped(db.from('leads').select('id,stage,source,created_at,last_interaction_at,next_followup_at,assigned_to,contact_id,property_id,request_id').eq('organization_id',organizationId).is('deleted_at',null)).order('id').range(a,b)),
  completeRows((a,b)=>scoped(db.from('requests').select('id,title,status,source,created_at,assigned_to,contact_id').eq('organization_id',organizationId).eq('status','active')).order('id').range(a,b)),
  completeRows((a,b)=>db.from('activities').select('id,title,kind,starts_at,done,status,created_at,updated_at,assigned_to,lead_id,request_id,contact_id,property_id').eq('organization_id',organizationId).neq('status','cancelled').order('id').range(a,b)),
  completeRows((a,b)=>db.from('lead_events').select('lead_id,created_at,actor_id').eq('organization_id',organizationId).order('id').range(a,b)),
  completeRows((a,b)=>scoped(db.from('properties').select('*').eq('organization_id',organizationId).eq('status','active').is('deleted_at',null).is('archived_at',null)).order('id').range(a,b)),
  completeRows((a,b)=>{let q=db.from('active_match_alerts').select('id,property_id,request_id,score,created_at,agent_id,status,sent_at').eq('organization_id',organizationId).eq('status','new').is('sent_at',null);if(scope)q=q.eq('agent_id',scope);return q.order('id').range(a,b);}),
  completeRows((a,b)=>db.from('portal_listings').select('property_id,status,published_at').eq('organization_id',organizationId).order('id').range(a,b)),
  completeRows((a,b)=>scoped(db.from('contracts').select('id,title,kind,status,sent_at,signed_at,duration_days,assigned_to').eq('organization_id',organizationId)).order('id').range(a,b)),
  completeRows((a,b)=>db.from('collaboration_proposals').select('id,property_id,status,created_at').eq('owner_organization_id',organizationId).neq('requester_organization_id',organizationId).eq('status','pending').order('id').range(a,b)),
  completeRows((a,b)=>db.from('property_images').select('property_id,is_primary,is_confidential,include_in_publish,storage_path,source_url,url').eq('organization_id',organizationId).order('id').range(a,b)),
  completeRows((a,b)=>db.from('home_action_preferences').select('action_key,ignored,snoozed_until').eq('user_id',userId).eq('organization_id',organizationId).order('action_key').range(a,b)),
 ]);
 const cities=[...new Set((properties as any[]).map(p=>p.city).filter(Boolean))] as string[];
 const map:any[]=[];for(let i=0;i<cities.length;i+=100)map.push(...await completeRows((a,b)=>db.from('listings').select('id,title,city,zone,is_owner,first_seen_at,source').in('city',cities.slice(i,i+100)).eq('is_owner',true).neq('source','facebook').gte('first_seen_at',new Date(now.getTime()-86400000).toISOString()).order('id').range(a,b)));
 const checks:{propertyId:string;issues:ReturnType<typeof checkListing>['issues']}[]=[];
 const ps=properties as Database['public']['Tables']['properties']['Row'][];
 // Shared listing rules; portal-specific failures/requirements deliberately never enter Home.
 for(const p of ps){const result=checkListing({property:p,images:images.filter(x=>x.property_id===p.id).map(x=>({isPrimary:x.is_primary===true,isConfidential:x.is_confidential===true,includeInPublish:x.include_in_publish===true,storagePath:x.storage_path,sourceUrl:x.source_url,url:x.url})),publications:[],portalReports:[],zoneMedianPerSqm:null,duplicateDescription:false});checks.push({propertyId:p.id,issues:result.issues});}
 const scoreRows=leadAiEnabled?await completeRows((a,b)=>db.from('lead_ai_insights').select('lead_id,score,score_reason,updated_at').eq('organization_id',organizationId).eq('status','done').order('updated_at',{ascending:false}).order('id').range(a,b)):[];
 const leadScores=scoreRows.filter((row,index)=>scoreRows.findIndex(r=>r.lead_id===row.lead_id)===index);
 const priceEstimates: NonNullable<Parameters<typeof buildHomeActions>[0]['priceEstimates']>=[];
 if(await isAiFeatureEnabled(organizationId,'acp_ai')){
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  for(const p of ps){
   if(!listings.some(l=>l.property_id===p.id && l.published_at && Date.parse(l.published_at)<=now.getTime()-30*86400000))continue;
   // All property leads, not only the current agent's leads: absence must be factual.
   const {data:recent,count,error}=await supabaseAdmin.from('leads').select('created_at',{count:'exact'}).eq('organization_id',organizationId).eq('property_id',p.id).is('deleted_at',null).gte('created_at',new Date(now.getTime()-30*86400000).toISOString()).limit(1);
   if(error || count===null || count>0)continue;
   try{priceEstimates.push({propertyId:p.id,estimate:await loadPriceEstimate(db,organizationId,p.id,scope??undefined),leadDates:(recent??[]).map(l=>l.created_at)});}catch{/* Missing comparables never create an alert. */}
  }
 }
 const actions=buildHomeActions({now,scope,leads,requests,activities,events,properties,matches,listings,contracts,proposals,checks,map,leadScores,priceEstimates});
 return {version:2,actions:selectActions(actions,preferences,now),computedAt:now.toISOString(),agents:profiles.map(p=>({id:p.id,name:p.full_name})),isAdmin:admin.data===true};
}
