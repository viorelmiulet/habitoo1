/**
 * SuperAdmin → AI → „Modele AI”: modelele de text (rapid, standard, rezervă).
 * Doar superadminul citește, salvează și testează. Cheile nu se returnează niciodată.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { aiModelSaveSchema, aiModelTestSchema, type AiModelSettingsView } from "./model-settings";

export type { AiModelSettingsView };

async function assertSuperadmin(context: { supabase: unknown; userId: string }) {
  const supabase = context.supabase as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown }>;
  };
  const { data } = await supabase.rpc("has_role", { _user_id: context.userId, _role: "superadmin" });
  if (data !== true) throw new Error("Doar administratorul platformei poate schimba modelele AI.");
}

export const getAiModelSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiModelSettingsView> => {
    await assertSuperadmin(context);
    const { getAiModelSettingsCore } = await import("./models.server");
    return getAiModelSettingsCore(context.supabase);
  });

export const saveAiModelSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => aiModelSaveSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await assertSuperadmin(context);
    const { saveAiModelSettingsCore } = await import("./models.server");
    return saveAiModelSettingsCore(context.supabase, context.userId, data);
  });

export const testAiModel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => aiModelTestSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message: string }> => {
    await assertSuperadmin(context);
    const { testAiModelCore } = await import("./models.server");
    return testAiModelCore(context.supabase, data);
  });
