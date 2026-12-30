import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { actionAgentScope, type ActionKind, type HomeAction } from './actions';
import { briefDate } from './brief';
import { visibleActionIds } from './service.server';
type Db=SupabaseClient<Database>;
/** Agenția, rolul și agentul ales: aceleași verificări ca la încărcarea listei, fără a o recalcula. */
async function callerScope(db:Db,userId:string,agentId?:string){
 const {data:org,error}=await db.rpc('current_org');if(error||!org)throw new Error('Agenția nu este disponibilă.');
 const admin=await db.rpc('is_org_admin');if(admin.error)throw new Error('Accesul nu a putut fi verificat.');
 const scope=actionAgentScope(userId,admin.data===true,agentId);
 if(scope&&admin.data===true){
  const agent=await db.from('profiles').select('id').eq('id',scope).eq('organization_id',org).eq('is_active',true).maybeSingle();
  if(agent.error)throw new Error('Accesul nu a putut fi verificat.');
  if(!agent.data)throw new Error('Agentul nu aparține agenției.');
 }
 return {org,scope};
}
/** „Ignoră” sau „Amână 1 zi” pentru o acțiune: se verifică doar accesul la ea, apoi se salvează preferința proprie. */
export async function saveActionPreference(db:Db,userId:string,input:{actionId:string;mode:'snooze'|'ignore';agentId?:string},now=new Date()){
 const {org,scope}=await callerScope(db,userId,input.agentId);
 if(!(await visibleActionIds(db,org,scope,[input.actionId])).has(input.actionId))throw new Error('Acțiunea nu este disponibilă.');
 const {error}=await db.from('home_action_preferences').upsert({user_id:userId,organization_id:org,action_key:input.actionId,ignored:input.mode==='ignore',snoozed_until:input.mode==='snooze'?new Date(now.getTime()+86400000).toISOString():null},{onConflict:'user_id,action_key'});
 if(error)throw new Error('Preferința nu a putut fi salvată.');
 return {ok:true as const};
}
/**
 * „Ignoră toate” pe un grup: acțiunile primite de la pagină, de tipul ales, la care utilizatorul are acces.
 * Fără listă primită (o pagină deschisă dinainte), se folosește lista de azi păstrată pentru utilizator.
 */
export async function ignoreActionGroup(db:Db,userId:string,input:{kind:ActionKind;actionIds?:string[];agentId?:string}){
 const {org,scope}=await callerScope(db,userId,input.agentId);
 let ids=input.actionIds;
 if(!ids){
  const row=await db.from('daily_briefs').select('data').eq('user_id',userId).eq('organization_id',org).eq('brief_date',briefDate(new Date())).maybeSingle();
  if(row.error)throw new Error('Preferințele nu au putut fi salvate.');
  const actions=(row.data?.data as {actions?:HomeAction[]}|null)?.actions;
  ids=Array.isArray(actions)?actions.map(a=>a.id):[];
 }
 const wanted=[...new Set(ids.filter(id=>id.startsWith(`${input.kind}:`)))];
 const visible=await visibleActionIds(db,org,scope,wanted);
 const rows=wanted.filter(id=>visible.has(id)).map(id=>({user_id:userId,organization_id:org,action_key:id,ignored:true,snoozed_until:null}));
 for(let i=0;i<rows.length;i+=500){
  const {error}=await db.from('home_action_preferences').upsert(rows.slice(i,i+500),{onConflict:'user_id,action_key'});
  if(error)throw new Error('Preferințele nu au putut fi salvate.');
 }
 return {ok:true as const,ignored:rows.length};
}
