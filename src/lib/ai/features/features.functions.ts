/**
 * Server functions pentru funcțiile AI per agenție.
 *
 * Utilizatorii își pot citi doar propria hartă (pentru meniu și pagini), iar
 * activarea/oprirea este permisă exclusiv superadminului, cu audit.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AI_FEATURE_KEYS, type AiFeatureMap } from "./keys";

/** Harta funcțiilor AI pentru agenția utilizatorului curent. */
export const listMyAiFeatures = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiFeatureMap> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error } = await supabaseAdmin
      .from("profiles")
      .select("organization_id")
      .eq("id", context.userId)
      .maybeSingle();
    const { AiFeaturesReadError, readAiFeatures } = await import("./features.server");
    // O citire eșuată nu este „totul oprit”: browserul păstrează ultimul răspuns și reîncearcă.
    if (error) throw new AiFeaturesReadError();
    return readAiFeatures(profile?.organization_id ?? null);
  });

export type { OrganizationAiFeatures } from "./features-admin.server";
import type { OrganizationAiFeatures } from "./features-admin.server";

async function assertSuperadmin(context: { supabase: unknown; userId: string }) {
  const supabase = context.supabase as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown }>;
  };
  const { data } = await supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "superadmin",
  });
  if (data !== true) throw new Error("Doar administratorul platformei poate schimba funcțiile AI.");
}

/** Toate agențiile, cu starea fiecărei funcții AI. Doar pentru superadmin. */
export const listOrganizationAiFeatures = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OrganizationAiFeatures[]> => {
    await assertSuperadmin(context);
    const { listOrganizationAiFeaturesCore } = await import("./features-admin.server");
    return listOrganizationAiFeaturesCore();
  });

const setSchema = z.object({
  organizationId: z.string().uuid(),
  featureKey: z.enum(AI_FEATURE_KEYS),
  enabled: z.boolean(),
});

/** Activează sau oprește o funcție AI pentru o agenție. Doar pentru superadmin. */
export const setOrganizationAiFeature = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => setSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await assertSuperadmin(context);
    const { setOrganizationAiFeatureCore } = await import("./features-admin.server");
    return setOrganizationAiFeatureCore(context.userId, data);
  });

const aiEnabledSchema = z.object({ organizationId: z.string().uuid(), enabled: z.boolean() });

/** Comutatorul general „Funcții AI activate” pentru o agenție. Doar superadmin, cu audit. */
export const setOrganizationAiEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => aiEnabledSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await assertSuperadmin(context);
    const { setOrganizationAiEnabledCore } = await import("@/lib/superadmin-agency-admin.server");
    return setOrganizationAiEnabledCore(context.userId, data);
  });

/** Cât de repede răspunde Habi pe ultimele 7 zile: timpul până la prima literă și timpul total. Doar superadmin. */
export const getHabiSpeed = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<import("../assistant/habi-speed").HabiSpeed> => {
    await assertSuperadmin(context);
    const { loadHabiSpeed } = await import("../assistant/habi-speed.server");
    return loadHabiSpeed();
  });
