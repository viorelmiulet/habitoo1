/**
 * „Anunț din poze și voce” pentru un utilizator: comutatorul agenției, istoricul aceluiași imobil,
 * creditele și apelul AI. Folosit de formularul de pe site și de aplicația de telefon.
 * Nu scrie nimic în proprietate.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import type { AutofillFormContext, AutofillResult } from "./autofill.server";
import { AUTOFILL_EMPTY_MESSAGE } from "./schema";
import { AUTOFILL_RETRY_EXPIRED_MESSAGE, type AutofillStepId } from "./steps";

export type AutofillUserInput = {
  images: { mimeType: "image/jpeg" | "image/png" | "image/webp"; base64: string }[];
  text: string;
  context?: AutofillFormContext | undefined;
  /** Reluarea unor pași eșuați ai unei completări anterioare, cu cheia primită atunci. */
  retry?: { token: string; steps: AutofillStepId[] } | undefined;
};

export async function autofillListingForUser(db: SupabaseClient<Database>, userId: string, data: AutofillUserInput): Promise<AutofillResult> {
  if (data.images.length === 0 && !data.text.trim() && !data.context?.description?.trim() && !data.context?.title?.trim()) return { ok: false, message: AUTOFILL_EMPTY_MESSAGE };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: profile } = await supabaseAdmin.from("profiles").select("organization_id").eq("id", userId).maybeSingle();
  const organizationId = profile?.organization_id ?? null;
  const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
  if (!organizationId || !(await isAiFeatureEnabled(organizationId, "ai_listing_autofill"))) {
    const { aiFeatureDisabledMessage } = await import("@/lib/ai/features/keys");
    return { ok: false, message: aiFeatureDisabledMessage("ai_listing_autofill") };
  }
  const { resolveAiProvider } = await import("@/lib/ai/providers/registry.server");
  const provider = resolveAiProvider("standard");
  if (!provider) return { ok: false, message: "Serviciul AI nu este configurat momentan." };

  const { executeListingAutofill } = await import("./charge.server");
  const { loadAutofillHistory } = await import("./history.server");
  const historyController = new AbortController();
  let historyTimer: ReturnType<typeof setTimeout> | undefined;
  const historyDeadline = new Promise<never>((_, reject) => {
    historyTimer = setTimeout(() => { reject(new Error("History timeout")); historyController.abort(); }, 1500);
  });
  const enrichment = await Promise.race([loadAutofillHistory(db, organizationId, data.context?.location, historyController.signal), historyDeadline]).catch(() => {
    console.error("[ai_listing_autofill] history unavailable");
    return { history: { values: {}, confidence: {} }, urban: false };
  }).finally(() => { if (historyTimer !== undefined) clearTimeout(historyTimer); });
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  let retry: import("./charge.server").AutofillRetry | undefined;
  if (data.retry) {
    const { AUTOFILL_RESUME_MAX_RETRIES, readAutofillResume } = await import("./resume.server");
    const resume = secret ? await readAutofillResume(secret, data.retry.token, userId) : null;
    const steps = data.retry.steps.filter((step) => resume?.failed.includes(step));
    if (!resume || !steps.length) return { ok: false, message: AUTOFILL_RETRY_EXPIRED_MESSAGE };
    // Fiecare reluare lasă un rând de consum cu cheia ei: peste limită se cere o completare nouă.
    const { count } = await supabaseAdmin.from("ai_usage_events").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("capability", "listing_autofill").eq("extra_info->>retry_of", resume.nonce);
    if ((count ?? 0) >= AUTOFILL_RESUME_MAX_RETRIES) return { ok: false, message: AUTOFILL_RETRY_EXPIRED_MESSAGE };
    retry = { steps, carried: resume.done, failedBefore: resume.failed, nonce: resume.nonce };
  }
  const { autofillTextLimits } = await import("./text-limits.server");
  return executeListingAutofill({ organizationId, userId }, provider, {
    images: data.images,
    text: data.text,
    ...(data.context ? { context: data.context } : {}),
    ...enrichment,
  }, { limits: autofillTextLimits(data.context?.portalIds ?? []), ...(secret ? { resumeSecret: secret } : {}), ...(retry ? { retry } : {})
  }).catch(async (error: unknown) => {
    console.error("[ai_listing_autofill] failed", error instanceof Error ? error.name : "error");
    const { autofillFailureMessage } = await import("./charge.server");
    return { ok: false as const, message: error instanceof Error && error.name === "AiCreditsExhaustedError" ? error.message : autofillFailureMessage(error) };
  });
}
