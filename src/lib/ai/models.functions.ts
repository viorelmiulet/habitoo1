/**
 * SuperAdmin → AI → „Modele AI”: modelele de text (rapid, standard, rezervă).
 * Doar superadminul citește, salvează și testează. Cheile nu se returnează niciodată.
 */
import { createServerFn } from "@tanstack/react-start";
import { savedOrReported } from "./reliability/saved";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AI_MODEL_DEFAULTS, AI_MODEL_NAME_PATTERN, MUSE_DEFAULT_MODEL, MUSE_STANDARD_MODELS, museRefusalReason, textProviderChange, type AiModelSlot, type AiTextProvider, type MuseHealthView } from "./providers/models";
import { AI_MEDIA_MODEL_DEFAULTS, AI_MEDIA_MODEL_NAME_PATTERN, normalizeAiMediaModelSettings, type AiMediaModelSlot } from "./media/models";
import type { GeminiQuotaRefusal } from "./media/gemini-quota";

export type AiModelSettingsView = {
  saved: Record<AiModelSlot | AiMediaModelSlot, string>;
  defaults: Record<AiModelSlot | AiMediaModelSlot, string>;
  falConfigured: boolean;
  geminiConfigured: boolean;
  mistralConfigured: boolean;
  /** MU1 — furnizorul de text și starea lui Muse; cheia nu se întoarce niciodată, doar dacă există. */
  text: { provider: AiTextProvider; museModel: string; museDefault: string; museModels: readonly string[]; museConfigured: boolean; museTestedModel: string | null; museTestedAt: string | null;
    /** MU3 — refuzurile la rând de la Meta și pauza în curs; null când nu există. */
    museHealth: MuseHealthView | null };
  /** Ultimul refuz de cotă Gemini din ultimele 7 zile, pentru modelul fiecărui slot de imagini. */
  quotaRefusals: Partial<Record<"image" | "floor_plan", GeminiQuotaRefusal>>;
};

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
    const { data } = await context.supabase
      .from("ai_model_settings")
      .select("fast_model,standard_model,fallback_model,image_model,video_model,voice_model,floor_plan_model,text_provider,muse_model,muse_tested_model,muse_tested_at")
      .eq("id", true)
      .maybeSingle();
    // MU3 — starea lui Muse (politica de citire: numai superadmin). O citire eșuată nu ascunde restul cardului.
    const health = await (context.supabase as unknown as { from(t: string): { select(c: string): { eq(c: string, v: string): { maybeSingle(): Promise<{ data: { refusals: number; paused_until: string | null; last_status: number | null; last_refused_at: string | null } | null }> } } } })
      .from("ai_provider_health").select("refusals,paused_until,last_status,last_refused_at").eq("provider", "muse").maybeSingle()
      .then((r) => r.data, () => null);
    const effective = normalizeAiMediaModelSettings({ image: data?.image_model, floor_plan: data?.floor_plan_model });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadLastQuotaRefusals } = await import("./media/quota-refusals.server");
    const quotaRefusals = await loadLastQuotaRefusals(supabaseAdmin, { image: effective.image, floor_plan: effective.floor_plan }).catch(() => ({}));
    return {
      quotaRefusals,
      saved: {
        fast: data?.fast_model ?? "",
        standard: data?.standard_model ?? "",
        fallback: data?.fallback_model ?? "",
        image: data?.image_model ?? "",
        video: data?.video_model ?? "",
        voice: data?.voice_model ?? "",
        floor_plan: data?.floor_plan_model ?? "",
      },
      defaults: { ...AI_MODEL_DEFAULTS, ...AI_MEDIA_MODEL_DEFAULTS },
      falConfigured: Boolean(process.env["FAL_KEY"]?.trim()),
      geminiConfigured: Boolean(process.env["GEMINI_API_KEY"]?.trim()),
      mistralConfigured: Boolean(process.env["MISTRAL_API_KEY"]?.trim()),
      text: {
        provider: data?.text_provider === "muse" ? "muse" : "gemini",
        museModel: data?.muse_model ?? "",
        museDefault: MUSE_DEFAULT_MODEL,
        museModels: MUSE_STANDARD_MODELS,
        museConfigured: Boolean(process.env["META_MODEL_API_KEY"]?.trim()),
        museTestedModel: data?.muse_tested_model ?? null,
        museTestedAt: data?.muse_tested_at ?? null,
        museHealth: health && health.refusals > 0
          ? { refusals: health.refusals, reason: museRefusalReason(health.last_status), pausedUntil: health.paused_until, lastRefusedAt: health.last_refused_at }
          : null,
      },
    };
  });

const modelField = z
  .string()
  .trim()
  .max(100)
  .refine((v) => v === "" || AI_MODEL_NAME_PATTERN.test(v), "Numele modelului nu este valid.");

const mediaField = z
  .string()
  .trim()
  .max(150)
  .refine((v) => v === "" || (AI_MEDIA_MODEL_NAME_PATTERN.test(v) && !v.includes("..")), "Numele modelului nu este valid.");

const saveSchema = z.object({
  fast: modelField, standard: modelField, fallback: modelField, image: mediaField, video: mediaField, voice: mediaField, floor_plan: mediaField,
  // MU1 — lipsă = neschimbat.
  textProvider: z.enum(["gemini", "muse"]).optional(),
  museModel: modelField.optional(),
});

export const saveAiModelSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saveSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await assertSuperadmin(context);
    const { data: current } = await context.supabase.from("ai_model_settings").select("text_provider,muse_model,muse_tested_model").eq("id", true).maybeSingle();
    const text = textProviderChange(data, current, Boolean(process.env["META_MODEL_API_KEY"]?.trim()));
    const values = {
      ...text.values,
      fast_model: data.fast || null,
      standard_model: data.standard || null,
      fallback_model: data.fallback || null,
      image_model: data.image || null,
      video_model: data.video || null,
      voice_model: data.voice || null,
      floor_plan_model: data.floor_plan || null,
    };
    const { error } = await context.supabase
      .from("ai_model_settings")
      .upsert({ id: true, ...values, updated_by: context.userId, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw new Error("Modelele AI nu au putut fi salvate.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await savedOrReported("audit.ai_models_changed", () => supabaseAdmin.from("audit_logs").insert({
      actor_id: context.userId,
      action: "platform.ai_models_changed",
      entity: "ai_model_settings",
      new_values: values,
    } as never), {});
    if (text.changed) {
      await savedOrReported("audit.ai_text_provider_changed", () => supabaseAdmin.from("audit_logs").insert({
        actor_id: context.userId,
        action: "platform.ai_text_provider_changed",
        entity: "ai_model_settings",
        old_values: { text_provider: current?.text_provider ?? "gemini", muse_model: current?.muse_model ?? null },
        new_values: text.values,
      } as never), {});
    }
    const { invalidateAiModelSettingsCache } = await import("./providers/registry.server");
    invalidateAiModelSettingsCache();
    const { invalidateAiMediaModelSettingsCache } = await import("./media/model-settings.server");
    invalidateAiMediaModelSettingsCache();
    return { ok: true };
  });

const testSchema = z.union([
  z.object({ slot: z.literal("muse"), model: modelField }),
  z.object({ slot: z.enum(["fast", "standard", "fallback"]), model: modelField }),
  z.object({ slot: z.enum(["image", "video", "voice", "floor_plan"]), model: mediaField }),
]);

export const testAiModel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => testSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message: string }> => {
    await assertSuperadmin(context);
    if (data.slot === "muse") {
      const { runMuseModelTest } = await import("./providers/model-test.server");
      const result = await runMuseModelTest(data.model);
      // Numai un test reușit se ține minte: fără el, Muse nu poate fi pornit pentru acest model.
      if (result.ok) {
        const { error } = await context.supabase.from("ai_model_settings")
          .upsert({ id: true, muse_tested_model: result.model, muse_tested_at: new Date().toISOString() }, { onConflict: "id" });
        if (error) return { ok: false, message: "Testul a reușit, dar nu a putut fi înregistrat. Încearcă din nou." };
        // MU3 — un test reușit arată că Meta acceptă din nou cheia: numărătoarea refuzurilor și pauza se șterg.
        const { clearMuseRefusals } = await import("./providers/muse-health.server");
        await clearMuseRefusals();
      }
      return { ok: result.ok, message: result.message };
    }
    if (data.slot === "image" || data.slot === "video" || data.slot === "voice" || data.slot === "floor_plan") {
      const { runAiMediaModelTest } = await import("./media/model-test.server");
      return runAiMediaModelTest(data.slot, data.model);
    }
    const { runAiModelTest } = await import("./providers/model-test.server");
    return runAiModelTest(data.slot, data.model);
  });
