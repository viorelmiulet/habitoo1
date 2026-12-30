// MU2 — comparația Muse și Gemini pe exemple inventate. Folosit NUMAI de evaluările pe modelul real (`*.eval.ts`),
// niciodată de aplicație. Furnizorul se alege din mediu (`AI_EVAL_PROVIDER=muse`), în memoria evaluării: setarea
// salvată (`ai_model_settings.text_provider`) nu este citită și nu este schimbată. Cheile nu se scriu nicăieri.
//
// Variabile: AI_EVAL_PROVIDER=gemini|muse, MU2_DIR=/tmp/mu2 (jurnalul apelurilor; fără el nu se ține jurnal),
// MU2_CAP=150 (apeluri reale pe furnizor, în total, peste toate evaluările), MU2_FN=habi (funcția măsurată).
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";

import { MUSE_DEFAULT_MODEL } from "@/lib/ai/providers/models";
import { setMuseHealthStore } from "@/lib/ai/providers/muse-health.server";

export type EvalProvider = "gemini" | "muse";
export const EVAL_HOSTS: Record<EvalProvider, string> = { gemini: "generativelanguage.googleapis.com", muse: "api.meta.ai" };
export const evalProvider = (): EvalProvider => (process.env["AI_EVAL_PROVIDER"] === "muse" ? "muse" : "gemini");

/** Adresele la care evaluarea are voie să iasă: modelul ales și, la Muse, rezerva lui (Gemini), ca în aplicație. */
export const evalModelHosts = (): string[] => (evalProvider() === "muse" ? [EVAL_HOSTS.muse, EVAL_HOSTS.gemini] : [EVAL_HOSTS.gemini]);

type Settings = Record<string, string | null | undefined>;
/** Setările evaluării: modelele primite, plus Muse pornit numai pentru această rulare, în memorie. */
export function evalSettings(base: Settings | null): Settings | null {
  if (evalProvider() !== "muse") return base;
  return { ...(base ?? {}), textProvider: "muse", museModel: process.env["AI_EVAL_MUSE_MODEL"] || MUSE_DEFAULT_MODEL };
}

export type CallRecord = {
  at: string; run: EvalProvider; fn: string; host: EvalProvider | "alt"; model: string; status: number; ms: number;
  inputTokens: number; outputTokens: number; thinkingTokens: number; cachedTokens: number;
};

const dir = () => process.env["MU2_DIR"] || "";
const file = () => `${dir()}/calls.jsonl`;
export function readCalls(path = file()): CallRecord[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as CallRecord);
}

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
/** Cifrele de consum din răspuns, întreg sau pe bucăți; ieșirea nu include gândirea, la ambii furnizori. */
export function usageFromBody(text: string): Pick<CallRecord, "inputTokens" | "outputTokens" | "thinkingTokens" | "cachedTokens"> {
  const out = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cachedTokens: 0 };
  const read = (raw: string) => {
    let json: Record<string, unknown>;
    try { json = JSON.parse(raw) as Record<string, unknown>; } catch { return; }
    const g = json["usageMetadata"] as Record<string, unknown> | undefined;
    if (g) Object.assign(out, { inputTokens: count(g["promptTokenCount"]), outputTokens: count(g["candidatesTokenCount"]), thinkingTokens: count(g["thoughtsTokenCount"]), cachedTokens: count(g["cachedContentTokenCount"]) });
    const m = json["usage"] as Record<string, unknown> | undefined;
    if (m) {
      const thinking = count((m["completion_tokens_details"] as Record<string, unknown> | undefined)?.["reasoning_tokens"]);
      Object.assign(out, { inputTokens: count(m["prompt_tokens"]), outputTokens: Math.max(0, count(m["completion_tokens"]) - thinking), thinkingTokens: thinking,
        cachedTokens: count((m["prompt_tokens_details"] as Record<string, unknown> | undefined)?.["cached_tokens"]) });
    }
  };
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) read(trimmed);
  if (!out.inputTokens) for (const line of trimmed.split("\n")) if (line.startsWith("data:")) read(line.slice(5).trim());
  return out;
}

const pending: Promise<unknown>[] = [];
/** Așteaptă cifrele apelurilor citite pe bucăți. */
export const settleCallLog = async () => { await Promise.all(pending.splice(0)); };

/**
 * Jurnalul apelurilor reale și plafonul pe furnizor. Se instalează ÎNAINTE de paza evaluării, deci stă sub ea: fiecare
 * apel care a trecut de pază este numărat aici, iar peste plafon nu mai pleacă niciunul. Fără MU2_DIR nu face nimic.
 */
export function installCallLog(fallbackFn: string): void {
  // Evidența refuzurilor Muse ține de aplicație; evaluarea o ține în memorie, fără bază de date.
  if (evalProvider() === "muse") {
    const state = { refusals: 0, pausedUntil: null, lastStatus: null, lastRefusedAt: null };
    setMuseHealthStore({ read: async () => state, refusal: async () => state, success: async () => undefined });
  }
  if (!dir()) return;
  mkdirSync(dir(), { recursive: true });
  const cap = Number(process.env["MU2_CAP"] || 150);
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const host: CallRecord["host"] = url.hostname === EVAL_HOSTS.muse ? "muse" : url.hostname === EVAL_HOSTS.gemini ? "gemini" : "alt";
    if (host === "alt") throw new Error(`comparația permite numai apeluri la modelele AI: ${url.hostname} refuzat`);
    if (readCalls().filter((call) => call.host === host).length >= cap) throw new Error(`plafonul comparației (${cap} apeluri la ${host}) a fost atins`);
    let model = /models\/([^:]+):/.exec(url.pathname)?.[1] ?? "";
    if (!model) try { model = String((JSON.parse(String(init?.body ?? "{}")) as { model?: unknown }).model ?? ""); } catch { model = ""; }
    const started = Date.now();
    const base = { at: new Date().toISOString(), run: evalProvider(), fn: process.env["MU2_FN"] || fallbackFn, host, model: model || "necunoscut" };
    const empty = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cachedTokens: 0 };
    let response: Response;
    try { response = await real(input, init); } catch (error) {
      appendFileSync(file(), `${JSON.stringify({ ...base, status: 0, ms: Date.now() - started, ...empty })}\n`);
      throw error;
    }
    // Durata se măsoară până la ultima bucată a răspunsului; citirea nu întârzie apelantul.
    // MU2_RAW=1: răspunsul brut al modelului, numai pentru citit în afara proiectului (date inventate, fără chei).
    if (process.env["MU2_RAW"] === "1") pending.push(response.clone().text().then((text) => appendFileSync(`${dir()}/raw-${evalProvider()}.txt`, `\n--- ${base.fn} ${base.at}\n${text.slice(0, 6000)}\n`), () => undefined));
    pending.push(response.clone().text().then((text) => usageFromBody(text), () => empty).then((usage) => {
      appendFileSync(file(), `${JSON.stringify({ ...base, status: response.status, ms: Date.now() - started, ...usage })}\n`);
    }));
    return response;
  }) as typeof fetch;
}
