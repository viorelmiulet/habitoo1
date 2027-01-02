import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { dynamicFeedPortalSchema } from "@/lib/dynamic-feed-portals";
import { EMPTY_CONFIRMATION_SETTINGS, PORTAL_ACTIVATION_MODES } from "@/lib/portals/portal-confirmation";

export const partnerPortalSchema=dynamicFeedPortalSchema.extend({integration_mode:z.enum(["feed","api","both"]),rate_limit_per_minute:z.number().int().min(1).max(100000),active:z.boolean().default(true),
  // PI2: modul de activare, setările lui și vizibilitatea față de agenții; forma strictă se verifică la salvare, numai pentru modul cu confirmare.
  activation_mode:z.enum(PORTAL_ACTIVATION_MODES).default("approval"),agency_visible:z.boolean().default(true),
  activation_config:z.object({account_url:z.string().trim().max(500),rule_cost:z.string().trim().max(400),rule_limit:z.string().trim().max(400),rule_photos:z.string().trim().max(400),rule_bucharest:z.string().trim().max(400),listing_limit:z.number().int().min(1).max(100000).nullable(),sector_required:z.boolean(),
    // IM1: rândurile casetelor, cum sunt tastate; se curăță și se numără la salvare.
    activation_steps:z.array(z.string().max(400)).max(60).default([]),activation_notes:z.array(z.string().max(400)).max(60).default([]),panel_step:z.number().int().min(1).max(6).nullable().default(null)}).default(EMPTY_CONFIRMATION_SETTINGS)});
const slugSchema=dynamicFeedPortalSchema.shape.slug;
export type PartnerPortalSave=z.infer<typeof partnerPortalSchema>&{editing:boolean};
type PartnerDbError={code?:string;message?:string};
export function partnerPortalDbMessage(error:PartnerDbError,fallback:string):string{
  if(error.code==="23505")return "Identificatorul există deja.";
  if(error.message?.includes("Sandbox not provisioned"))return "Agenția demo a Partner API lipsește.";
  return error.message||fallback;
}
export const listPartnerPortals=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const {listPartnerPortalsCore}=await import("./admin.server");return listPartnerPortalsCore(context.supabase);
});
export const savePartnerPortal=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(partnerPortalSchema.extend({editing:z.boolean()})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const {savePartnerPortalCore}=await import("./admin.server");return savePartnerPortalCore(context.supabase,context.userId,data);
});
export const generatePartnerApiKey=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({portal:slugSchema,environment:z.enum(["test","live"])})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const {generatePartnerApiKeyCore}=await import("./admin.server");return generatePartnerApiKeyCore(context.supabase,context.userId,data);
});
export const revokePartnerApiKey=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const {revokePartnerApiKeyCore}=await import("./admin.server");return revokePartnerApiKeyCore(context.supabase,data.id);
});
export const listPartnerApiLogs=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator(z.object({portal:slugSchema.optional(),status:z.number().int().min(100).max(599).optional(),path:z.string().max(100).optional(),page:z.number().int().min(0).max(10000).default(0)})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const {listPartnerApiLogsCore}=await import("./admin.server");return listPartnerApiLogsCore(context.supabase,data);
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
