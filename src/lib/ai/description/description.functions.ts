import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { descriptionInputSchema, type DescriptionResult } from "./schema";

export const generateListingDescription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => descriptionInputSchema.parse(raw))
  .handler(async ({ data, context }): Promise<DescriptionResult> => {
    const { data: profile, error } = await context.supabase.from("profiles").select("organization_id").eq("id", context.userId).maybeSingle();
    if (error || !profile?.organization_id) return { ok: false, message: "Agenția nu este disponibilă." };
    const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
    const { aiFeatureDisabledMessage } = await import("@/lib/ai/features/keys");
    if (!(await isAiFeatureEnabled(profile.organization_id, "ai_description"))) return { ok: false, message: aiFeatureDisabledMessage("ai_description") };
    if (!data.selected.length && !data.images.length) return { ok: false, message: "Alege cel puțin un câmp sau o fotografie." };
    const { resolveAiProvider } = await import("@/lib/ai/providers/registry.server");
    const provider = resolveAiProvider("standard");
    if (!provider) return { ok: false, message: "Serviciul AI nu este configurat momentan." };
    try {
      const { generateDescription } = await import("./generate.server");
      return await generateDescription({ organizationId: profile.organization_id, userId: context.userId }, provider, data);
    } catch (error: unknown) {
      const { safeAiProviderMessage } = await import("@/lib/ai/providers/types");
      console.error("[ai_description] failed", error instanceof Error ? error.name : "error");
      return { ok: false, message: safeAiProviderMessage(error) };
    }
  });