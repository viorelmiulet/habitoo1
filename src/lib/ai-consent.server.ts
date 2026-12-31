/**
 * IP2 — acordul pentru AI, pe server: citirea lui cu drepturile celui conectat și poarta pusă în fața fiecărei
 * operații a aplicației de telefon care trimite date la un model AI. Aplicațiile instalate înainte de acord trec
 * neschimbate (`aiConsentRequired`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { AI_CONSENT_REFUSAL, aiConsentGiven, aiConsentRequired, aiConsentVersion, type AiConsentRow } from "@/lib/ai-consent";

type Db = SupabaseClient<Database>;

/** Furnizorul de text salvat în SuperAdmin este Muse? O citire eșuată înseamnă setarea de bază (Gemini). */
export async function museTextProviderOn(): Promise<boolean> {
  try {
    const { loadAiModelSettings } = await import("@/lib/ai/providers/registry.server");
    return (await loadAiModelSettings()).textProvider === "muse";
  } catch {
    return false;
  }
}

export async function readAiConsentRow(supabase: Db, userId: string): Promise<AiConsentRow> {
  const { data, error } = await supabase.from("ai_consents").select("version,accepted_at,withdrawn_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export function consentHeaders(request: Request): { platform: string | null; appVersion: string | null } {
  return { platform: request.headers.get("App-Platform"), appVersion: request.headers.get("App-Version") };
}

/** Dependențele porții, ca testele să ruleze fără bază de date. */
export type AiConsentGateDeps = { museOn: () => Promise<boolean>; row: () => Promise<AiConsentRow> };

/** Trece sau refuză. Pentru o aplicație de dinainte de acord nu citește nimic. */
export async function aiConsentGate(headers: { platform: string | null; appVersion: string | null }, deps: AiConsentGateDeps): Promise<{ allowed: true } | { allowed: false; message: string }> {
  if (!aiConsentRequired(headers.platform, headers.appVersion)) return { allowed: true };
  const [museOn, row] = await Promise.all([deps.museOn(), deps.row()]);
  return aiConsentGiven(row, aiConsentVersion(museOn)) ? { allowed: true } : { allowed: false, message: AI_CONSENT_REFUSAL };
}

/** În fața unei operații care trimite date la AI: fără acord, refuz înainte de orice apel. */
export async function assertMobileAiConsent(request: Request, supabase: Db, userId: string): Promise<void> {
  const answer = await aiConsentGate(consentHeaders(request), { museOn: museTextProviderOn, row: () => readAiConsentRow(supabase, userId) });
  if (!answer.allowed) throw apiError(403, answer.message);
}
