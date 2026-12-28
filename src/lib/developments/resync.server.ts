// Nucleul resincronizării ansamblurilor (RS1), chemat de funcția de server a site-ului și de aplicația de telefon.
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from '@/integrations/supabase/types';
import {eligibleDevelopmentPortalIds,agentAllowedDevelopmentPortals} from './portal-selections';
import {developmentResyncSchema,presentDevelopmentResync} from './resync';
export async function resyncDevelopmentsCore(context:{supabase:SupabaseClient<Database>;userId:string},mode:'check'|'start'){
 const data={mode};
 const {data:org,error:orgError}=await context.supabase.rpc('current_org');if(orgError||!org)throw new Error('Agenția nu este configurată.');
 const {developmentActivatedPortalIds}=await import('./portal-selections.server');const {allPortals}=await import('@/lib/portals/registry');
 const definitions=allPortals();const eligible=eligibleDevelopmentPortalIds(await developmentActivatedPortalIds(org),definitions);
 const actor=await (await import('./development-permissions.server')).readActorDevelopmentPermissions(context.supabase,context.userId,org);
 // Privileged RPC only after the caller-RLS reads above; it rechecks edit access per development under the actor's identity.
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 // null = no restriction (administrator); the generated argument type does not carry the nullability.
 const allowed=agentAllowedDevelopmentPortals(eligible,actor.allowedPortals) as string[];
 const {data:result,error}=await supabaseAdmin.rpc('development_resync',{_actor_id:context.userId,_organization_id:org,_eligible_portals:eligible,_allowed_portals:allowed,_start:data.mode==='start'});
 if(error){console.error('[developments] resync failed',error.message);throw new Error('Resincronizarea ansamblurilor nu a putut fi '+(data.mode==='start'?'pornită.':'verificată.'));}
 return presentDevelopmentResync(developmentResyncSchema.parse(result),key=>definitions.find(p=>p.id===key)?.display_name??key);
}
