import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { dynamicFeedPortalSchema } from "@/lib/dynamic-feed-portals";
import { cleanLines, EMPTY_CONFIRMATION_SETTINGS, PORTAL_ACTIVATION_MODES, portalConfirmationSettingsSchema } from "@/lib/portals/portal-confirmation";

export const partnerPortalSchema=dynamicFeedPortalSchema.extend({integration_mode:z.enum(["feed","api","both"]),rate_limit_per_minute:z.number().int().min(1).max(100000),active:z.boolean().default(true),
  // PI2: modul de activare, setările lui și vizibilitatea față de agenții; forma strictă se verifică la salvare, numai pentru modul cu confirmare.
  activation_mode:z.enum(PORTAL_ACTIVATION_MODES).default("approval"),agency_visible:z.boolean().default(true),
  activation_config:z.object({account_url:z.string().trim().max(500),rule_cost:z.string().trim().max(400),rule_limit:z.string().trim().max(400),rule_photos:z.string().trim().max(400),rule_bucharest:z.string().trim().max(400),listing_limit:z.number().int().min(1).max(100000).nullable(),sector_required:z.boolean(),
    // IM1: rândurile casetelor, cum sunt tastate; se curăță și se numără la salvare.
    activation_steps:z.array(z.string().max(400)).max(60).default([]),activation_notes:z.array(z.string().max(400)).max(60).default([]),panel_step:z.number().int().min(1).max(6).nullable().default(null)}).default(EMPTY_CONFIRMATION_SETTINGS)});
const slugSchema=dynamicFeedPortalSchema.shape.slug;
type PartnerDbError={code?:string;message?:string};
export function partnerPortalDbMessage(error:PartnerDbError,fallback:string):string{
  if(error.code==="23505")return "Identificatorul există deja.";
  if(error.message?.includes("Sandbox not provisioned"))return "Agenția demo a Partner API lipsește.";
  return error.message||fallback;
}
function throwPartnerPortalDbError(error:PartnerDbError,fallback:string):never{
  const code=error.code??"unknown";const message=error.message??fallback;
  console.error("[partner-api/savePartnerPortal] DB error",{code,message});
  throw new Error(partnerPortalDbMessage(error,fallback));
}
export const listPartnerPortals=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const portals=await context.supabase.from("dynamic_feed_portals").select("slug,display_name,key_prefix,website,logo_path,xml_enabled,propertybook_xml_enabled,active,show_public,integration_mode,rate_limit_per_minute,activation_mode,activation_config,agency_visible").order("display_name");
  const keys=await context.supabase.from("portal_index_keys").select("id,portal,prefix,last4,environment,status,created_at,last_used_at").eq("key_type","api").order("created_at",{ascending:false});
  if(portals.error||keys.error)throw new Error("Portalurile nu pot fi încărcate.");
  // Siglele tuturor portalurilor, și ale celor ascunse agențiilor: adrese cu durată scurtă, numai pentru SuperAdmin.
  const {withPartnerLogoUrls,PARTNER_LOGO_BUCKET,PARTNER_LOGO_URL_SECONDS}=await import("./portal-logos");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const withLogos=await withPartnerLogoUrls(portals.data,async paths=>{const r=await supabaseAdmin.storage.from(PARTNER_LOGO_BUCKET).createSignedUrls(paths,PARTNER_LOGO_URL_SECONDS);if(r.error)throw new Error("sign");return r.data;});
  return {portals:withLogos,keys:keys.data};
});
export const savePartnerPortal=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(partnerPortalSchema.extend({editing:z.boolean()})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  if(data.logo_path&&!data.logo_path.startsWith(`${data.slug}/`))throw new Error("Logo invalid.");
  data.activation_config={...data.activation_config,activation_steps:cleanLines(data.activation_config.activation_steps),activation_notes:cleanLines(data.activation_config.activation_notes)};
  if(data.activation_mode==="portal_confirmation"){const checked=portalConfirmationSettingsSchema.safeParse(data.activation_config);if(!checked.success)throw new Error(checked.error.issues[0]?.message??"Setările activării nu sunt valide.");}
  const {editing,slug,...patch}=data;
  if(editing){const r=await context.supabase.from("dynamic_feed_portals").update(patch).eq("slug",slug).select("slug").single();if(r.error)throwPartnerPortalDbError(r.error,"Portalul nu a putut fi salvat.");}
  else {
    const {STATIC_PORTALS,PROMOTION_CATALOGS}=await import("@/lib/portals/registry");
    if([...STATIC_PORTALS,...PROMOTION_CATALOGS].some(p=>p.id===slug))throw new Error("Identificatorul există deja în registry.");
    const {chooseFeedPrefix}=await import("@/lib/dynamic-feed-portals");
    const {INDEX_PORTALS}=await import("@/lib/portals/clickimob/index-feed");
    const current=await context.supabase.from("dynamic_feed_portals").select("slug,key_prefix");if(current.error)throw new Error("Catalog indisponibil.");
    if(current.data.some(p=>p.slug===slug))throw new Error("Identificatorul există deja.");
    const key_prefix=chooseFeedPrefix(slug,[...Object.values(INDEX_PORTALS).map(p=>p.prefix),"hbps_",...current.data.map(p=>p.key_prefix)]);
    const r=await context.supabase.from("dynamic_feed_portals").insert({...patch,slug,key_prefix,created_by:context.userId});if(r.error)throwPartnerPortalDbError(r.error,"Portalul nu a putut fi creat; verifică identificatorul unic.");
  }
  return {ok:true};
});
export const generatePartnerApiKey=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({portal:slugSchema,environment:z.enum(["test","live"])})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const p=await context.supabase.from("dynamic_feed_portals").select("active,integration_mode").eq("slug",data.portal).single();if(p.error||!p.data.active||p.data.integration_mode==="feed")throw new Error("Activează modul API pentru portal.");
  const {generatePartnerKey}=await import("./core.server");const generated=generatePartnerKey(data.environment);
  const {key,...metadata}=generated;const r=await context.supabase.from("portal_index_keys").insert({...metadata,portal:data.portal,created_by:context.userId});if(r.error)throw new Error("Cheia nu a putut fi generată.");
  return {key};
});
export const revokePartnerApiKey=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const r=await context.supabase.from("portal_index_keys").update({status:"revoked",revoked_at:new Date().toISOString()}).eq("id",data.id).eq("key_type","api").select("id").single();if(r.error)throw new Error("Cheia nu a putut fi revocată.");return {ok:true};
});
export const listPartnerApiLogs=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator(z.object({portal:slugSchema.optional(),status:z.number().int().min(100).max(599).optional(),path:z.string().max(100).optional(),page:z.number().int().min(0).max(10000).default(0)})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  let q=context.supabase.from("partner_api_request_logs").select("id,request_id,portal,key_prefix,method,path,status,duration_ms,rate_check_failed,created_at",{count:"exact"}).gte("created_at",new Date(Date.now()-7*86400000).toISOString()).order("created_at",{ascending:false}).order("id");
  if(data.portal)q=q.eq("portal",data.portal);if(data.status)q=q.eq("status",data.status);if(data.path)q=q.eq("path",data.path);
  const r=await q.range(data.page*50,data.page*50+49);if(r.error)throw new Error("Jurnal indisponibil.");return {rows:r.data,total:r.count??0};
});export const getPartnerPortalDeletionSummary=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator(z.object({slug:slugSchema})).handler(async({data,context})=>{
  const {partnerPortalDeletionSummaryCore}=await import("./portal-delete.server");
  return partnerPortalDeletionSummaryCore(context.supabase as never,data.slug);
});
export const deletePartnerPortal=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({slug:slugSchema,confirmation:z.string().max(100)})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const {deletePartnerPortalCore,PORTAL_LOGO_BUCKET}=await import("./portal-delete.server");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const bucket=supabaseAdmin.storage.from(PORTAL_LOGO_BUCKET);
  return deletePartnerPortalCore(context.supabase as never,{list:folder=>bucket.list(folder,{limit:1000}),remove:paths=>bucket.remove(paths)},data);
});
