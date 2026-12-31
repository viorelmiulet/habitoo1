import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import {requireActiveOrgAuth} from '@/lib/org-access';
import {eligibleDevelopmentPortalIds,developmentPortalChangesSchema,agentAllowedDevelopmentPortals,forbiddenDevelopmentPortal,DEVELOPMENT_PORTAL_NOT_ALLOWED} from './portal-selections';
const input=z.object({id:z.string().uuid()});
export const getDevelopmentPortalSelections=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.parse(v)).handler(async({data,context})=>{
 return (await import('./portal-cores.server')).getDevelopmentPortalSelectionsCore(context,data);
});
/** Read-only unit counts for the development grid; the parent Storia state stays separate. */
export const getDevelopmentPortalStates=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.parse(v)).handler(async({data,context})=>{
 return (await import('./portal-cores.server')).getDevelopmentPortalStatesCore(context,data);
});
/** MP2: read-only published-portal count per unit, the same rule the phone's unit list uses. */
export const getDevelopmentUnitPortalCounts=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.extend({unitIds:z.array(z.string().uuid()).max(1000)}).parse(v)).handler(async({data,context})=>{
 return (await import('./portal-cores.server')).getDevelopmentUnitPortalCountsCore(context,data);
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
 return (await import('./portal-cores.server')).setDevelopmentPortalSelectionsCore(context,data);
});
/** Sends only the units still unticked on an already ticked portal; ticked units are never withdrawn or resent. */
export const resumeDevelopmentPortalUnits=createServerFn({method:'POST'}).middleware([requireActiveOrgAuth]).inputValidator((v:unknown)=>input.extend({portalKey:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,99}$/)}).parse(v)).handler(async({data,context})=>{
 return (await import('./portal-cores.server')).resumeDevelopmentPortalUnitsCore(context,data);
});
