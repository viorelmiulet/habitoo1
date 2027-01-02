import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {z} from "zod";
export const resetPartnerSandbox=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({portal:z.string().regex(/^[a-z][a-z0-9-]{1,39}$/)})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const {resetPartnerSandboxCore}=await import("./sandbox-admin.server");return resetPartnerSandboxCore(data.portal);
});
export const partnerSandboxActivity=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator(z.object({portal:z.string().regex(/^[a-z][a-z0-9-]{1,39}$/)})).handler(async({data,context})=>{
  const access=await context.supabase.rpc("is_superadmin");if(access.error||access.data!==true)throw new Error("Acces refuzat.");
  const {partnerSandboxActivityCore}=await import("./sandbox-admin.server");return partnerSandboxActivityCore(context.supabase,data.portal);
});