/** Clasele de modele AI de text și valorile implicite. Fără secrete; sigur în browser. */
export type AiModelClass = "fast" | "standard";
export type AiModelSlot = AiModelClass | "fallback";
export type AiModelSettings = Record<AiModelSlot, string>;

export const AI_MODEL_DEFAULTS: AiModelSettings = {
  fast: "gemini-3.5-flash-lite",
  standard: "gemini-3.5-flash",
  fallback: "mistral-small-latest",
};

export const AI_MODEL_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/;

/** Câmp gol sau invalid → valoarea implicită. */
export function normalizeAiModelSettings(
  raw: Partial<Record<AiModelSlot, string | null | undefined>> | null | undefined,
): AiModelSettings {
  const pick = (slot: AiModelSlot) => {
    const value = raw?.[slot]?.trim();
    return value && AI_MODEL_NAME_PATTERN.test(value) ? value : AI_MODEL_DEFAULTS[slot];
  };
  return { fast: pick("fast"), standard: pick("standard"), fallback: pick("fallback") };
}

/* ---- MU1: furnizorul de text (Gemini sau Muse, prin Meta Model API) ---- */

export type AiTextProvider = "gemini" | "muse";
export const AI_TEXT_PROVIDER_LABELS: Record<AiTextProvider, string> = { gemini: "Gemini", muse: "Muse" };
export const MUSE_DEFAULT_MODEL = "muse-spark-1.3";
/**
 * Singurele modele acceptate: cele din nivelul Standard, unde Meta declară că nu folosește conținutul la antrenare
 * (dev.meta.ai/docs/pricing-rate-limits, citit la 30 decembrie 2026). Un model nou se adaugă aici după aceeași verificare.
 */
export const MUSE_STANDARD_MODELS = ["muse-spark-1.3", "muse-spark-1.2", "muse-ember-1.1"] as const;
const MUSE_LIST = MUSE_STANDARD_MODELS.join(", ");

/** De ce nu poate fi folosit un model Muse; null = acceptat. Aceeași regulă la salvare, la test și la apel. */
export function museModelProblem(rawModel: string): string | null {
  const model = rawModel.trim();
  if (/contributor/i.test(model))
    return `Modelul „${model}” este din nivelul Contributor, unde conținutul poate fi folosit la antrenare. Habitoo acceptă numai modelele Standard: ${MUSE_LIST}.`;
  if (!(MUSE_STANDARD_MODELS as readonly string[]).includes(model))
    return `Modelul „${model}” nu este pe lista modelelor Standard acceptate: ${MUSE_LIST}.`;
  return null;
}
/** Modelul Muse de folosit: cel salvat sau cel implicit. */
export const museModelOr = (saved: string | null | undefined): string => saved?.trim() || MUSE_DEFAULT_MODEL;

export type AiTextProviderSettings = { textProvider: AiTextProvider; museModel: string };
export const AI_TEXT_PROVIDER_DEFAULTS: AiTextProviderSettings = { textProvider: "gemini", museModel: MUSE_DEFAULT_MODEL };
/** Orice altceva decât „muse” înseamnă Gemini. */
export function normalizeAiTextProvider(raw: { textProvider?: string | null | undefined; museModel?: string | null | undefined } | null | undefined): AiTextProviderSettings {
  return { textProvider: raw?.textProvider === "muse" ? "muse" : "gemini", museModel: museModelOr(raw?.museModel) };
}

export const MUSE_NO_KEY = "Muse nu poate fi pornit: cheia Meta Model API (META_MODEL_API_KEY) nu este configurată.";
export const museNeedsTest = (model: string) => `Muse nu poate fi pornit fără un test reușit pentru modelul „${model}”. Apasă „Testează”.`;

/** MU1 — ce se salvează pentru furnizorul de text și de ce nu se poate; aceeași regulă oricine ar chema salvarea. */
export function textProviderChange(
  input: { textProvider?: AiTextProvider | undefined; museModel?: string | undefined },
  current: { text_provider?: string | null; muse_model?: string | null; muse_tested_model?: string | null } | null,
  keyConfigured: boolean,
): { values: { text_provider: AiTextProvider; muse_model: string | null }; changed: boolean } {
  const before: AiTextProvider = current?.text_provider === "muse" ? "muse" : "gemini";
  const provider = input.textProvider ?? before;
  const saved = input.museModel === undefined ? (current?.muse_model ?? null) : input.museModel.trim() || null;
  const model = museModelOr(saved);
  const problem = museModelProblem(model);
  if (problem && (saved !== null || provider === "muse")) throw new Error(problem);
  if (provider === "muse") {
    if (!keyConfigured) throw new Error(MUSE_NO_KEY);
    if (current?.muse_tested_model !== model) throw new Error(museNeedsTest(model));
  }
  return { values: { text_provider: provider, muse_model: saved }, changed: provider !== before || saved !== (current?.muse_model ?? null) };
}
