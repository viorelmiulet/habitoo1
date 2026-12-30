/**
 * Selecția providerului AI de text.
 *
 * Principal: Gemini (`GEMINI_API_KEY`). Rezervă: Mistral (`MISTRAL_API_KEY`),
 * folosită doar la erori tranzitorii, prin `withAiProviderFallback`.
 * Modelele se aleg din SuperAdmin → AI („Modele AI”), cu cache de 60 s.
 *
 * MU1: când superadminul pornește Muse (Meta Model API), funcțiile de text îl folosesc pe el, cu Gemini ca rezervă.
 * Contractele și actele rămân mereu pe Gemini (`resolveContractAiProvider`, `contract-rule.ts`). Cu Muse oprit
 * sau fără cheia `META_MODEL_API_KEY`, `resolveAiProvider` întoarce exact furnizorul dinainte.
 *
 * MU3: când Meta refuză cheia sau se termină creditul (401, 402, 403), cererea trece pe Gemini, iar după trei
 * refuzuri la rând cererile merg direct la Gemini 15 minute (`muse-health.server.ts`). Setarea salvată nu se schimbă.
 */
import { AiProviderError, AiProviderRefusedError, AiProviderRerouteError, type AIProvider } from "./types";
import { museHealthNow, museIsPaused, recordMuseRefusal, recordMuseSuccess } from "./muse-health.server";
import { contractDataReason } from "./contract-rule";
import { createMuseProvider, museCannotServe } from "./muse.server";
import { createGeminiProvider } from "./gemini.server";
import { createMistralProvider } from "./mistral.server";
import {
  AI_MODEL_DEFAULTS,
  normalizeAiModelSettings,
  normalizeAiTextProvider,
  museModelProblem,
  isMuseRefusal,
  AI_TEXT_PROVIDER_DEFAULTS,
  type AiTextProviderSettings,
  type AiModelClass,
  type AiModelSettings,
  type AiModelSlot,
} from "./models";

export type { AiModelClass, AiModelSettings, AiModelSlot } from "./models";
export { AI_MODEL_DEFAULTS } from "./models";

export type AiProviderId = "gemini" | "mistral" | "muse";
/** Modelele pe clase plus furnizorul de text ales. */
export type AiRuntimeSettings = AiModelSettings & AiTextProviderSettings;

export type AiProviderStatus = {
  configured: boolean;
  provider: AiProviderId;
  model: string;
  /** Providerii pregătiți arhitectural, dar neimplementați încă. */
  plannedProviders: string[];
  providers: {
    id: AiProviderId;
    role: "primary" | "fallback";
    model: string;
    configured: boolean;
    /** Doar pentru Gemini: modelele per clasă. */
    models?: { fast: string; standard: string };
  }[];
};

export const AI_MODEL_SETTINGS_TTL_MS = 60_000;

type Loaded = Partial<Record<AiModelSlot, string | null>> & { textProvider?: string | null; museModel?: string | null };
type Loader = () => Promise<Loaded | null>;

async function defaultLoader(): Promise<Loaded | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("ai_model_settings")
    .select("fast_model,standard_model,fallback_model,text_provider,muse_model")
    .eq("id", true)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { fast: data.fast_model, standard: data.standard_model, fallback: data.fallback_model, textProvider: data.text_provider, museModel: data.muse_model };
}

let loader: Loader = defaultLoader;
let cache: { at: number; value: AiRuntimeSettings } | null = null;

/** Doar pentru teste: înlocuiește citirea din baza de date. */
export function setAiModelSettingsLoader(next: Loader | null): void {
  loader = next ?? defaultLoader;
  cache = null;
}

export function invalidateAiModelSettingsCache(): void {
  cache = null;
}

/** Modelele active (cele salvate sau implicite), din cache sau din DB. */
export async function loadAiModelSettings(): Promise<AiRuntimeSettings> {
  if (cache && Date.now() - cache.at < AI_MODEL_SETTINGS_TTL_MS) return cache.value;
  let value: AiRuntimeSettings;
  try {
    const raw = await loader();
    value = { ...normalizeAiModelSettings(raw), ...normalizeAiTextProvider(raw) };
  } catch (error) {
    console.error("[ai] model settings unavailable, using defaults", (error as Error)?.message ?? "");
    // Fără setări citite, furnizorul rămâne Gemini.
    value = { ...AI_MODEL_DEFAULTS, ...AI_TEXT_PROVIDER_DEFAULTS };
  }
  cache = { at: Date.now(), value };
  return value;
}

function cachedSettings(): AiRuntimeSettings {
  return cache?.value ?? { ...AI_MODEL_DEFAULTS, ...AI_TEXT_PROVIDER_DEFAULTS };
}

function museKey(): string | null {
  return process.env["META_MODEL_API_KEY"]?.trim() || null;
}

/** Cheia Meta există pe server (niciodată valoarea ei). */
export const isMuseConfigured = (): boolean => Boolean(museKey());

/** Muse este pornit și modelul lui este unul acceptat (nivelul Standard). */
function museActive(settings: AiRuntimeSettings): boolean {
  if (settings.textProvider !== "muse") return false;
  const problem = museModelProblem(settings.museModel);
  if (problem) console.error(`[ai] muse oprit la apel: ${problem}`);
  return !problem;
}

/** Furnizorul Muse pentru butonul „Testează”; null fără cheie. */
export function createMuseTestProvider(model: string): AIProvider | null {
  const key = museKey();
  return key ? createMuseProvider(key, model) : null;
}

function geminiKey(): string | null {
  return process.env["GEMINI_API_KEY"]?.trim() || null;
}

function mistralKey(): string | null {
  return process.env["MISTRAL_API_KEY"]?.trim() || null;
}

/** Provider care citește modelul salvat abia la apel (cache 60 s). */
function lazyProvider(
  id: AiProviderId,
  slot: AiModelSlot,
  make: (model: string) => AIProvider,
  fallback?: AIProvider,
): AIProvider {
  let model = cachedSettings()[slot];
  return {
    id,
    get model() {
      return model;
    },
    supportsTools: true,
    ...(fallback ? { fallback } : {}),
    async generate(request) {
      model = (await loadAiModelSettings())[slot];
      return make(model).generate(request);
    },
  };
}

/** Creează direct un provider pentru un model (butonul „Testează”). */
export function createAiProviderForSlot(slot: AiModelSlot, model: string): AIProvider | null {
  if (slot === "fallback") {
    const key = mistralKey();
    return key ? createMistralProvider(key, model) : null;
  }
  const key = geminiKey();
  return key ? createGeminiProvider(key, model) : null;
}

/** Starea providerului, fără să expună vreodată cheile. */
export async function aiProviderStatus(): Promise<AiProviderStatus> {
  const settings = await loadAiModelSettings();
  const gemini = Boolean(geminiKey());
  const mistral = Boolean(mistralKey());
  return {
    configured: gemini || mistral,
    provider: gemini || !mistral ? "gemini" : "mistral",
    model: gemini || !mistral ? settings.standard : settings.fallback,
    plannedProviders: [],
    providers: [
      {
        id: "gemini",
        role: "primary",
        model: settings.standard,
        configured: gemini,
        models: { fast: settings.fast, standard: settings.standard },
      },
      { id: "mistral", role: "fallback", model: settings.fallback, configured: mistral },
    ],
  };
}

export function isAiConfigured(): boolean {
  return Boolean(geminiKey() || mistralKey());
}

/**
 * Providerul de text pentru clasa de sarcină sau `null` când nu există chei.
 * MiniMax nu mai este folosit pentru text.
 */
export function resolveAiProvider(modelClass: AiModelClass = "standard"): AIProvider | null {
  const gemini = geminiChain(modelClass);
  const key = museKey();
  // Fără cheia Meta sau fără Gemini (rezerva obligatorie a lui Muse) nimic nu se schimbă.
  if (!gemini || gemini.id !== "gemini" || !key) return gemini;
  return museFirst(gemini, key);
}

/**
 * Furnizorul pentru contracte și acte de identitate: întotdeauna lanțul Gemini de azi, indiferent de setări.
 * La căderea Gemini rămâne rezerva lui de până acum; Muse nu intră niciodată aici.
 */
export function resolveContractAiProvider(modelClass: AiModelClass = "standard"): AIProvider | null {
  return geminiChain(modelClass);
}

/** Funcțiile care merg doar cu Gemini din motive tehnice (înregistrări audio). */
export function resolveGeminiTextProvider(modelClass: AiModelClass = "standard"): AIProvider | null {
  return geminiChain(modelClass);
}

/**
 * Muse întâi, Gemini rezervă. Alegerea se face la fiecare apel, din setările citite (cache 60 s), deci pornirea și
 * oprirea se aplică fără publicare. Cu Muse oprit, apelul merge neschimbat la furnizorul de până acum.
 */
function museFirst(gemini: AIProvider, key: string): AIProvider {
  const first = cachedSettings();
  let used: AIProvider = museActive(first) ? createMuseProvider(key, first.museModel) : gemini;
  return {
    get id() {
      return used.id;
    },
    get model() {
      return used.model;
    },
    supportsTools: true,
    // Rezerva lui Muse este Gemini; cu Muse oprit rămâne rezerva de azi a lui Gemini.
    get fallback() {
      return used.id === "muse" ? gemini : gemini.fallback;
    },
    async generate(request) {
      const settings = await loadAiModelSettings();
      if (!museActive(settings)) {
        used = gemini;
        return gemini.generate(request);
      }
      // Marcată de apelant ca date de contract, sau ceva ce Muse nu are (căutare Google, fișier audio): direct la Gemini.
      if (request.contractData || museCannotServe(request)) {
        used = gemini;
        return gemini.generate(request);
      }
      // MU3 — după trei refuzuri la rând (cheie refuzată, credit terminat) cererile merg direct la Gemini 15 minute.
      if (museIsPaused(await museHealthNow())) {
        used = gemini;
        return gemini.generate(request);
      }
      used = createMuseProvider(key, settings.museModel);
      // Un instrument de contract chemat în acest răspuns: rezultatul lui nu pleacă la Muse, întrebarea se reia pe Gemini.
      const reason = contractDataReason(request);
      if (reason) {
        console.error(`[ai] muse: cererea se reia pe Gemini (${reason})`);
        throw new AiProviderRerouteError(reason);
      }
      try {
        const result = await used.generate(request);
        await recordMuseSuccess();
        return result;
      } catch (error) {
        // MU3 — cheia refuzată sau creditul terminat: se numără, iar apelantul reia cererea o dată pe Gemini.
        if (error instanceof AiProviderError && isMuseRefusal(error.status)) {
          await recordMuseRefusal(error.status);
          throw new AiProviderRefusedError(error.status);
        }
        throw error;
      }
    },
  };
}

/** Lanțul de text dinainte de MU1: Gemini cu rezerva lui (Mistral sau modelul Gemini de rezervă). */
function geminiChain(modelClass: AiModelClass): AIProvider | null {
  const gKey = geminiKey();
  const mKey = mistralKey();
  const fallback = mKey
    ? lazyProvider("mistral", "fallback", (model) => createMistralProvider(mKey, model))
    : gKey
      ? createGeminiProvider(gKey, GEMINI_RESERVE_MODEL)
      : undefined;
  if (!gKey) return fallback ?? null;
  return lazyProvider("gemini", modelClass, (model) => createGeminiProvider(gKey, model), fallback);
}

/** Rezerva Gemini când Mistral nu e configurat (folosită doar la erori tranzitorii). */
export const GEMINI_RESERVE_MODEL = "gemini-3.5-flash-lite";

/** Autofill reserve when Mistral is not configured; do not alter other features. */
export function resolveAutofillReserve(primary: AIProvider): AIProvider | undefined {
  if (primary.fallback) return primary.fallback;
  const key = geminiKey();
  return key ? createGeminiProvider(key, GEMINI_RESERVE_MODEL) : undefined;
}
