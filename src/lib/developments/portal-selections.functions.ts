import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import {requireActiveOrgAuth} from '@/lib/org-access';
import {DEVELOPMENT_PARENT_ONLY_PORTAL_IDS} from './clone';
import {eligibleDevelopmentPortalIds,developmentPortalChangesSchema,agentAllowedDevelopmentPortals,forbiddenDevelopmentPortal,DEVELOPMENT_PORTAL_NOT_ALLOWED,DEVELOPMENT_PORTAL_NOTHING_TO_RESUME} from './portal-selections';
const input=z.object({id:z.string().uuid()});
export const getDevelopmentPortalSelections=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.parse(v)).handler(async({data,context})=>{
 const {data:d,error}=await context.supabase.from('developments').select('id,organization_id').eq('id',data.id).single();if(error||!d)throw new Error('Ansamblu inaccesibil.');
 const {developmentActivatedPortalIds}=await import('./portal-selections.server');const {allPortals}=await import('@/lib/portals/registry');
 const definitions=allPortals();const eligible=eligibleDevelopmentPortalIds(await developmentActivatedPortalIds(d.organization_id),definitions);
 const {readCompleteRows}=await import('@/lib/site-feed/complete-read.server');
 const selections=await readCompleteRows((from,to)=>context.supabase.from('development_portal_selections').select('development_id,portal_key,enabled').eq('development_id',d.id).order('portal_key').range(from,to));
 // Operations lock per portal, so several can be open at once; the last closed one keeps its result and errors on screen.
 const jobColumns='id,portal_key,enabled,changes,status,total,processed,result,last_error';
 const {data:openJobs,error:openError}=await context.supabase.from('development_portal_jobs').select(jobColumns).eq('development_id',d.id).in('status',['queued','running']).order('created_at',{ascending:true}).order('id',{ascending:true});if(openError)throw openError;
 const {data:lastJob,error:jobError}=await context.supabase.from('development_portal_jobs').select(jobColumns).eq('development_id',d.id).not('status','in','(queued,running)').order('finished_at',{ascending:false,nullsFirst:false}).order('created_at',{ascending:false}).limit(1).maybeSingle();if(jobError)throw jobError;
 const changeList=z.array(z.object({portal_key:z.string(),enabled:z.boolean()}));
 const withChanges=<J extends {portal_key:string;enabled:boolean;changes:unknown}>(job:J)=>({...job,changes:changeList.parse(job.changes??[{portal_key:job.portal_key,enabled:job.enabled}])});
 const actor=await (await import('./development-permissions.server')).readActorDevelopmentPermissions(context.supabase,context.userId,d.organization_id);
 // A ticked parent-only portal stays listed after its connection is lost, so it can still be unticked.
 const listed=[...eligible,...selections.filter(s=>s.enabled&&DEVELOPMENT_PARENT_ONLY_PORTAL_IDS.has(s.portal_key)&&!eligible.includes(s.portal_key)).map(s=>s.portal_key)];
 return {portals:definitions.filter(p=>listed.includes(p.id)).map(p=>({id:p.id,name:p.display_name,parentOnly:DEVELOPMENT_PARENT_ONLY_PORTAL_IDS.has(p.id)})),selections,activeJobs:(openJobs??[]).map(withChanges),job:lastJob?withChanges(lastJob):null,allowedPortals:agentAllowedDevelopmentPortals(eligible,actor.allowedPortals)};
});
/** Read-only unit counts for the development grid; the parent Storia state stays separate. */
export const getDevelopmentPortalStates=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.parse(v)).handler(async({data,context})=>{
 const {readDevelopmentPortalStates}=await import('./portal-status.server');
 const states=await readDevelopmentPortalStates(context.supabase,data.id);
 // The caller-RLS read above proved access; the count uses the service-only rule the resume operation starts from.
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:counted,error}=await supabaseAdmin.rpc('development_portal_remaining',{_development_id:data.id});
 const remaining=error?{}:z.record(z.string(),z.number().int().nonnegative()).catch({}).parse(counted);
 return {portals:states.portals.map(portal=>{const left=remaining[portal.portalId]??0;return left>0?{...portal,remaining:left}:portal;})};
});
export const setDevelopmentPortalSelection=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.extend({portalKey:z.string().min(1).max(100),enabled:z.boolean()}).parse(v)).handler(async({data,context})=>{
 const {data:allowed,error:accessError}=await context.supabase.rpc('can_access_development',{_id:data.id,_edit:true});if(accessError||!allowed)throw new Error('Nu ai drepturi să editezi acest ansamblu.');
 const {data:d,error}=await context.supabase.from('developments').select('organization_id').eq('id',data.id).single();if(error||!d)throw new Error('Ansamblu inaccesibil.');
 const {developmentActivatedPortalIds}=await import('./portal-selections.server');const {allPortals}=await import('@/lib/portals/registry');
 const eligible=eligibleDevelopmentPortalIds(await developmentActivatedPortalIds(d.organization_id),allPortals());
 if(data.enabled&&!eligible.includes(data.portalKey))throw new Error('Portalul nu este eligibil pentru ansamblu.');
 const actor=await (await import('./development-permissions.server')).readActorDevelopmentPermissions(context.supabase,context.userId,d.organization_id);
 if(forbiddenDevelopmentPortal([data],agentAllowedDevelopmentPortals(eligible,actor.allowedPortals)))throw new Error(`${data.portalKey}: ${DEVELOPMENT_PORTAL_NOT_ALLOWED}`);
 const {error:writeError}=await context.supabase.from('development_portal_selections').upsert({development_id:data.id,portal_key:data.portalKey,enabled:data.enabled},{onConflict:'development_id,portal_key'});if(writeError)throw new Error(writeError.message);
 return {ok:true};
});
export const setDevelopmentPortalSelections=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.extend({changes:developmentPortalChangesSchema}).parse(v)).handler(async({data,context})=>{
 const {data:allowed,error:accessError}=await context.supabase.rpc('can_access_development',{_id:data.id,_edit:true});if(accessError||!allowed)throw new Error('Nu ai drepturi să editezi acest ansamblu.');
 const {data:d,error}=await context.supabase.from('developments').select('organization_id').eq('id',data.id).single();if(error||!d)throw new Error('Ansamblu inaccesibil.');
 const {developmentActivatedPortalIds}=await import('./portal-selections.server');const {allPortals}=await import('@/lib/portals/registry');
 const definitions=allPortals();const eligible=eligibleDevelopmentPortalIds(await developmentActivatedPortalIds(d.organization_id),definitions);
 for(const change of data.changes)if(change.enabled&&!eligible.includes(change.portalKey))throw new Error(`${definitions.find(p=>p.id===change.portalKey)?.display_name??change.portalKey}: Portalul nu este eligibil pentru ansamblu.`);
 const actor=await (await import('./development-permissions.server')).readActorDevelopmentPermissions(context.supabase,context.userId,d.organization_id);
 const forbidden=forbiddenDevelopmentPortal(data.changes,agentAllowedDevelopmentPortals(eligible,actor.allowedPortals));
 if(forbidden)throw new Error(`${definitions.find(p=>p.id===forbidden)?.display_name??forbidden}: ${DEVELOPMENT_PORTAL_NOT_ALLOWED}`);
 // Privileged atomic RPC only after caller-RLS authorization; it rechecks actor access under the development lock.
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:result,error:writeError}=await supabaseAdmin.rpc('set_development_portal_selections',{_development_id:data.id,_actor_id:context.userId,_changes:data.changes.map(c=>({portal_key:c.portalKey,enabled:c.enabled})),_eligible_portals:eligible});
 if(writeError){const portal=definitions.find(p=>writeError.message.startsWith(`${p.id}:`));throw new Error(portal?`${portal.display_name}:${writeError.message.slice(portal.id.length+1)}`:writeError.message);}
 return z.object({ok:z.literal(true),jobId:z.string().uuid().nullable(),changes:z.array(z.object({portal_key:z.string(),enabled:z.boolean()}))}).parse(result);
});
/** Sends only the units still unticked on an already ticked portal; ticked units are never withdrawn or resent. */
export const resumeDevelopmentPortalUnits=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.extend({portalKey:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,99}$/)}).parse(v)).handler(async({data,context})=>{
 const {data:allowed,error:accessError}=await context.supabase.rpc('can_access_development',{_id:data.id,_edit:true});if(accessError||!allowed)throw new Error('Nu ai drepturi să editezi acest ansamblu.');
 const {data:d,error}=await context.supabase.from('developments').select('organization_id').eq('id',data.id).single();if(error||!d)throw new Error('Ansamblu inaccesibil.');
 const {developmentActivatedPortalIds}=await import('./portal-selections.server');const {allPortals}=await import('@/lib/portals/registry');
 const definitions=allPortals();const eligible=eligibleDevelopmentPortalIds(await developmentActivatedPortalIds(d.organization_id),definitions);
 const name=definitions.find(p=>p.id===data.portalKey)?.display_name??data.portalKey;
 if(!eligible.includes(data.portalKey))throw new Error(`${name}: Portalul nu este eligibil pentru ansamblu.`);
 const actor=await (await import('./development-permissions.server')).readActorDevelopmentPermissions(context.supabase,context.userId,d.organization_id);
 if(forbiddenDevelopmentPortal([{portalKey:data.portalKey,enabled:true}],agentAllowedDevelopmentPortals(eligible,actor.allowedPortals)))throw new Error(`${name}: ${DEVELOPMENT_PORTAL_NOT_ALLOWED}`);
 // Privileged atomic RPC only after caller-RLS authorization; it rechecks actor access under the development lock.
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:result,error:writeError}=await supabaseAdmin.rpc('resume_development_portal_units',{_development_id:data.id,_actor_id:context.userId,_portal_key:data.portalKey,_eligible_portals:eligible});
 if(writeError)throw new Error(writeError.message.startsWith(`${data.portalKey}:`)?`${name}:${writeError.message.slice(data.portalKey.length+1)}`:writeError.message);
 const started=z.object({ok:z.literal(true),jobId:z.string().uuid().nullable(),total:z.number().int().nonnegative()}).parse(result);
 return {...started,message:started.jobId?null:DEVELOPMENT_PORTAL_NOTHING_TO_RESUME};
});
