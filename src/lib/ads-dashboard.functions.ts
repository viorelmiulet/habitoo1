/**
 * Tabloul reclamelor Google Ads — doar SuperAdmin.
 * Cheile conexiunii se citesc în handler și nu ajung în browser.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseAdsRange, type AdsDashboardResult } from "@/lib/ads-dashboard";

type AuthContext = {
  supabase: { rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null; error: { message: string } | null }> };
};

export const getAdsDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ days: z.number().int() }).parse(data))
  .handler(async ({ data, context }): Promise<AdsDashboardResult> => {
    const { data: allowed, error } = await (context as unknown as AuthContext).supabase.rpc("is_superadmin");
    if (error || allowed !== true) throw new Error("Acces refuzat.");
    const { readAdsDashboard } = await import("@/lib/ads-dashboard.server");
    return readAdsDashboard(parseAdsRange(data.days), {
      bearerToken: process.env["LOVABLE_API_KEY"],
      connectionApiKey: process.env["GOOGLE_ADS_API_KEY"],
      customerId: process.env["GOOGLE_ADS_CUSTOMER_ID"],
      loginCustomerId: process.env["GOOGLE_ADS_LOGIN_CUSTOMER_ID"],
    });
  });
