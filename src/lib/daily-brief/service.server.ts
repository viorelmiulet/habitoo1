import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database,Json } from '@/integrations/supabase/types';
import { briefDate } from './brief';
import { applyAiOrder, mergePriceActions, type ActionData, type HomeAction, type Preference } from './actions';
import { BriefStopped, loadDailyBrief, loadPriceActions, readSummary } from './data.server';
type Db=SupabaseClient<Database>;
type Stored=ActionData & {ranking?:unknown;priceCache?:unknown};
/** `prices:'stored'` și `shareRecent` sunt ale cardului de pe Acasă: lista nu așteaptă prețurile și nu se calculează de două ori la deschideri apropiate. */
export type DailyInput={refresh?:boolean;agentId?:string;prices?:'budget'|'stored';shareRecent?:boolean;signal?:AbortSignal};
/** Cât timp o deschidere ține calculul listei pentru ea; alta, venită între timp, primește lista aceleia. */
export const SHARE_MS=15000;
/** Timpul lăsat estimărilor în cererea separată de prețuri. */
export const PRICE_STEP_BUDGET_MS=5000;
/**
 * Ia pentru cererea aceasta calculul listei de azi, atomic: rândul nou sau rândul neatins de `SHARE_MS`.
 * Fals: altă cerere a aceluiași utilizator calculează acum sau tocmai a terminat.
 */
async function claimToday(db:Db,org:string,userId:string,date:string):Promise<boolean>{
 const now=new Date();
 const created=await db.from('daily_briefs').upsert({user_id:userId,organization_id:org,brief_date:date,data:{version:2,computing:true} as unknown as NonNullable<Json>,ai_attempted:false,updated_at:now.toISOString()},{onConflict:'user_id,brief_date',ignoreDuplicates:true}).select('id');
 if(created.error)throw new Error('Rezumatul nu a putut fi salvat.');
 if(created.data?.length)return true;
 const taken=await db.from('daily_briefs').update({updated_at:now.toISOString()}).eq('user_id',userId).eq('organization_id',org).eq('brief_date',date).lt('updated_at',new Date(now.getTime()-SHARE_MS).toISOString()).select('id');
 if(taken.error)throw new Error('Rezumatul nu este disponibil.');
 return !!taken.data?.length;
}
/** Lista pe care cealaltă cerere a terminat-o de curând; cât încă lucrează, o așteaptă puțin. Null: se calculează aici. */
async function sharedList(db:Db,userId:string,signal?:AbortSignal){
 for(let i=0;i<8;i++){
  if(signal?.aborted)throw new BriefStopped();
  const kept=await cachedDailyActions(db,userId);
  if(kept&&Date.now()-Date.parse(kept.data.computedAt)<=4*SHARE_MS)return kept;
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 return null;
}
export async function dailyActions(db:Db,userId:string,input:DailyInput={}){
 const {data:org,error}=await db.rpc('current_org');if(error||!org)throw new Error('Agenția nu este disponibilă.');
 // Always calculate current facts/access/preferences, never serve a legacy cached portal action.
 const date=briefDate(new Date());
 if(input.shareRecent&&!input.refresh&&!input.agentId&&!(await claimToday(db,org,userId,date))){const kept=await sharedList(db,userId,input.signal);if(kept)return kept;}
 const {priceCache,pricePending,...computed}=await loadDailyBrief(db,org,userId,new Date(),input.agentId,{refresh:input.refresh===true,prices:input.prices??'budget',...(input.signal?{signal:input.signal}:{})});
 // Cu prețurile cerute separat, pagina află că mai are de cerut acțiunile de preț.
 const later=input.prices==='stored'&&!!pricePending?{pricesPending:true as const}:{};
 const base=()=>db.from('daily_briefs').select('id,data,ai_sentence,ai_attempted').eq('user_id',userId).eq('organization_id',org).eq('brief_date',date);
 if(input.agentId)return {data:{...computed,...later},sentence:null};
 const cache=await base().maybeSingle();if(cache.error)throw new Error('Rezumatul nu este disponibil.');
 let ranking:unknown=null;
 const previous=cache.data?.data as unknown as Stored;
 if(previous?.version===2)ranking=previous.ranking??null;
 if(!cache.data){const saved=await db.from('daily_briefs').upsert({user_id:userId,organization_id:org,brief_date:date,data:computed as unknown as NonNullable<Json>,ai_attempted:false},{onConflict:'user_id,brief_date',ignoreDuplicates:true});if(saved.error)throw new Error('Rezumatul nu a putut fi salvat.');}
 if(!input.refresh){const claim=await db.from('daily_briefs').update({ai_attempted:true}).eq('user_id',userId).eq('organization_id',org).eq('brief_date',date).eq('ai_attempted',false).select('id');if(claim.error)throw new Error('Rezumatul nu este disponibil.');if(claim.data?.length){const {generateDailyRanking}=await import('./sentence.server');ranking=await generateDailyRanking(org,userId,computed.actions);}}
 const {isAiFeatureEnabled}=await import('@/lib/ai/features/features.server');
 const enabled=await isAiFeatureEnabled(org,'ai_daily_brief');
 // Drop absent IDs and append new facts, but never allow a cached invented ID into the list.
 const r=ranking as {ids?:string[];recommendation?:string}|null;
 const known=new Set(computed.actions.map(a=>a.id));
 const ids=Array.isArray(r?.ids)?r.ids.filter(id=>known.has(id)):[];
 const listed=new Set(ids);
 const normalized=ids.length?{ids:[...listed,...computed.actions.filter(a=>!listed.has(a.id)).map(a=>a.id)],recommendation:r?.recommendation??''}:null;
 const ordered=enabled?applyAiOrder(computed.actions,normalized):{actions:computed.actions,recommendation:null};
 const result={...computed,actions:ordered.actions};
 // Estimările de preț de azi se păstrează lângă listă, ca încărcarea următoare să le continue, nu să le refacă.
 const save=await db.from('daily_briefs').update({data:{...result,ranking,...(priceCache?{priceCache}:{})} as unknown as NonNullable<Json>,ai_sentence:ordered.recommendation,updated_at:new Date().toISOString()}).eq('user_id',userId).eq('organization_id',org).eq('brief_date',date);if(save.error)throw new Error('Rezumatul nu a putut fi salvat.');
 return {data:{...result,...later},sentence:ordered.recommendation};
}
/** Acțiunile din listă la care utilizatorul are acces acum (și, cu `scope`, care sunt ale agentului ales). */
export async function visibleActionIds(db:Db,organizationId:string,scope:string|null,ids:string[]):Promise<Set<string>>{
 if(!ids.length)return new Set();
 return new Set(await readSummary<string[]>(db,'home_actions_visible',{_org:organizationId,_scope:scope,_ids:ids}));
}
const hiddenBy=(preferences:Preference[],now:number)=>new Set(preferences.filter(p=>p.ignored||(p.snoozed_until&&Date.parse(p.snoozed_until)>now)).map(p=>p.action_key));
/**
 * Lista calculată cel mai recent azi pentru utilizator, arătată până vine cea nouă. Nu recalculează nimic: scoate doar
 * acțiunile la care utilizatorul nu mai are acces și pe cele ignorate sau amânate între timp. Fără listă de azi: null.
 */
export async function cachedDailyActions(db:Db,userId:string):Promise<{data:ActionData;sentence:string|null}|null>{
 try{
  const {data:org,error}=await db.rpc('current_org');if(error||!org)return null;
  const [row,admin,preferences]=await Promise.all([
   db.from('daily_briefs').select('data,ai_sentence').eq('user_id',userId).eq('organization_id',org).eq('brief_date',briefDate(new Date())).maybeSingle(),
   db.rpc('is_org_admin'),
   db.from('home_action_preferences').select('action_key,ignored,snoozed_until').eq('user_id',userId).eq('organization_id',org),
  ]);
  if(row.error||admin.error||preferences.error)return null;
  const stored=row.data?.data as unknown as Stored|undefined;
  if(!stored||stored.version!==2||!Array.isArray(stored.actions))return null;
  const isAdmin=admin.data===true;
  const visible=await visibleActionIds(db,org,isAdmin?null:userId,stored.actions.map(a=>a.id));
  const hidden=hiddenBy(preferences.data??[],Date.now());
  const actions=stored.actions.filter((a:HomeAction)=>visible.has(a.id)&&!hidden.has(a.id));
  return {data:{version:2,actions,computedAt:stored.computedAt,agents:isAdmin&&Array.isArray(stored.agents)?stored.agents:[],isAdmin,...(stored.partial?{partial:true}:{})},sentence:row.data?.ai_sentence??null};
 }catch(error){
  console.error(`[daily-brief] lista păstrată nu a putut fi citită: ${error instanceof Error?error.message:String(error)}`);
  return null;
 }
}
/**
 * Pasul al doilea al cardului: acțiunile de preț, cu estimările lipsă făcute în limita de timp. Estimările și lista
 * de azi păstrată se completează, ca deschiderea următoare să le arate imediat. `pending`: mai sunt estimări de făcut.
 */
export async function dailyPriceActions(db:Db,userId:string,input:{agentId?:string;refresh?:boolean;signal?:AbortSignal}={}):Promise<{actions:HomeAction[];pending:boolean}>{
 const {data:org,error}=await db.rpc('current_org');if(error||!org)throw new Error('Agenția nu este disponibilă.');
 const now=new Date();
 const {actions,cache,pending}=await loadPriceActions(db,org,userId,now,input.agentId,{refresh:input.refresh===true,priceBudgetMs:PRICE_STEP_BUDGET_MS,...(input.signal?{signal:input.signal}:{})});
 if(!input.agentId&&cache){
  const own=()=>db.from('daily_briefs');
  const row=await own().select('data').eq('user_id',userId).eq('organization_id',org).eq('brief_date',briefDate(now)).maybeSingle();
  const stored=row.data?.data as unknown as Stored|undefined;
  if(!row.error&&stored?.version===2&&Array.isArray(stored.actions)){
   const save=await own().update({data:{...stored,actions:mergePriceActions(stored.actions,actions),priceCache:cache} as unknown as NonNullable<Json>}).eq('user_id',userId).eq('organization_id',org).eq('brief_date',briefDate(now));
   if(save.error)console.error(`[daily-brief] estimările de preț nu au putut fi păstrate: ${save.error.message}`);
  }
 }
 return {actions,pending:pending>0};
}
