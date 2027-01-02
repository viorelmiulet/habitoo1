/**
 * SuperAdmin → Funcții AI → „Modele AI”: citirea, salvarea și testul modelelor. Cine cheamă a verificat deja că
 * utilizatorul este superadmin; `db` este clientul lui. Cheile nu se întorc niciodată.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { savedOrReported } from "./reliability/saved";
import { AI_MODEL_DEFAULTS, MUSE_DEFAULT_MODEL, MUSE_STANDARD_MODELS, museRefusalReason, textProviderChange } from "./providers/models";
import { AI_MEDIA_MODEL_DEFAULTS, normalizeAiMediaModelSettings } from "./media/models";
import type { AiModelSave, AiModelSettingsView, AiModelTest } from "./model-settings";

type Db = SupabaseClient<Database>;

export async function getAiModelSettingsCore(db: Db): Promise<AiModelSettingsView> {
    const { data } = await db
      .from("ai_model_settings")
      .select("fast_model,standard_model,fallback_model,image_model,video_model,voice_model,floor_plan_model,text_provider,muse_model,muse_tested_model,muse_tested_at")
      .eq("id", true)
      .maybeSingle();
    // MU3 — starea lui Muse (politica de citire: numai superadmin). O citire eșuată nu ascunde restul cardului.
    const health = await (db as unknown as { from(t: string): { select(c: string): { eq(c: string, v: string): { maybeSingle(): Promise<{ data: { refusals: number; paused_until: string | null; last_status: number | null; last_refused_at: string | null } | null }> } } } })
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
}

export async function saveAiModelSettingsCore(db: Db, userId: string, data: AiModelSave): Promise<{ ok: true }> {
    const { data: current } = await db.from("ai_model_settings").select("text_provider,muse_model,muse_tested_model").eq("id", true).maybeSingle();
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
    const { error } = await db
      .from("ai_model_settings")
      .upsert({ id: true, ...values, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw new Error("Modelele AI nu au putut fi salvate.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await savedOrReported("audit.ai_models_changed", () => supabaseAdmin.from("audit_logs").insert({
      actor_id: userId,
      action: "platform.ai_models_changed",
      entity: "ai_model_settings",
      new_values: values,
    } as never), {});
    if (text.changed) {
      await savedOrReported("audit.ai_text_provider_changed", () => supabaseAdmin.from("audit_logs").insert({
        actor_id: userId,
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
}

export async function testAiModelCore(db: Db, data: AiModelTest): Promise<{ ok: boolean; message: string }> {
    if (data.slot === "muse") {
      const { runMuseModelTest } = await import("./providers/model-test.server");
      const result = await runMuseModelTest(data.model);
      // Numai un test reușit se ține minte: fără el, Muse nu poate fi pornit pentru acest model.
      if (result.ok) {
        const { error } = await db.from("ai_model_settings")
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
}
