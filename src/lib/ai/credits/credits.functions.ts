/**
 * Server functions pentru creditele AI. Citirea propriului consum: orice membru
 * al agenției. Setările (credite pe plan, costuri, bonus) și consumul tuturor
 * agențiilor: doar superadmin, cu audit.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AiCreditUsage } from "./credits";

async function assertSuperadmin(context: { supabase: unknown; userId: string }) {
  const supabase = context.supabase as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown }>;
  };
  const { data } = await supabase.rpc("has_role", { _user_id: context.userId, _role: "superadmin" });
  if (data !== true) throw new Error("Doar administratorul platformei poate schimba creditele AI.");
}

/** Creditele AI ale agenției utilizatorului, luna curentă. */
export const getMyAiCredits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiCreditUsage | null> => {
    const { data, error } = await context.supabase.rpc("ai_credit_usage", {});
    if (error) return null;
    return data as unknown as AiCreditUsage;
  });

import { aiCredit as credit, aiCreditSettingsSchema, type AiCreditSettings, type AiCreditUsageRow } from "./settings";

export type { AiCreditSettings, AiCreditUsageRow };

export const getAiCreditSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiCreditSettings> => {
    await assertSuperadmin(context);
    const { getAiCreditSettingsCore } = await import("./credits-admin.server");
    return getAiCreditSettingsCore(context.supabase);
  });

export const saveAiCreditSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => aiCreditSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    const { saveAiCreditSettingsCore } = await import("./credits-admin.server");
    return saveAiCreditSettingsCore(context.supabase, context.userId, data);
  });

export const listAiCreditUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiCreditUsageRow[]> => {
    await assertSuperadmin(context);
    const { listAiCreditUsageCore } = await import("./credits-admin.server");
    return listAiCreditUsageCore(context.supabase);
  });

export const getOrganizationAiCredits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<AiCreditUsage> => {
    await assertSuperadmin(context);
    const { readOrganizationAiCredits } = await import("@/lib/superadmin-agency-admin.server");
    return readOrganizationAiCredits(context.supabase as never, data.organizationId);
  });

export const setOrganizationBonusCredits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid(), bonus: credit }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    const { setOrganizationBonusCreditsCore } = await import("@/lib/superadmin-agency-admin.server");
    return setOrganizationBonusCreditsCore(context.supabase as never, context.userId, data);
  });
