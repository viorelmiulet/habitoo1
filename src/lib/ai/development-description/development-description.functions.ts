import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { developmentDescriptionInputSchema, developmentResearchContext, type DevelopmentDescriptionResult } from "./schema";

export const generateDevelopmentDescription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => developmentDescriptionInputSchema.parse(raw))
  .handler(async ({ data, context }): Promise<DevelopmentDescriptionResult> => {
    const { data: profile, error } = await context.supabase.from("profiles").select("organization_id").eq("id", context.userId).maybeSingle();
    if (error || !profile?.organization_id) return { ok: false, message: "Agenția nu este disponibilă." };
    let organizationId = profile.organization_id;
    if (data.organizationId && data.organizationId !== organizationId) {
      const { data: superadmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "superadmin" });
      if (!superadmin) return { ok: false, message: "Nu ai acces la această agenție." };
      organizationId = data.organizationId;
    }
    const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
    const { aiFeatureDisabledMessage } = await import("@/lib/ai/features/keys");
    if (!(await isAiFeatureEnabled(organizationId, "ai_description"))) return { ok: false, message: aiFeatureDisabledMessage("ai_description") };
    const researchHasName = Boolean(developmentResearchContext(data.fields)["name"]);
    if (!data.selected.length && !data.images.length && (!data.research || !researchHasName)) return { ok: false, message: "Alege cel puțin un câmp sau o fotografie." };
    const { resolveAiProvider } = await import("@/lib/ai/providers/registry.server");
    const provider = resolveAiProvider("standard");
    if (!provider) return { ok: false, message: "Serviciul AI nu este configurat momentan." };
    try {
      const { generateDevelopmentDescription: generate } = await import("./generate.server");
      return await generate({ organizationId, userId: context.userId }, provider, data);
    } catch (error: unknown) {
      const { safeAiProviderMessage } = await import("@/lib/ai/providers/types");
      console.error("[ai_description] development failed", error instanceof Error ? error.name : "error");
      return { ok: false, message: safeAiProviderMessage(error) };
    }
  });
