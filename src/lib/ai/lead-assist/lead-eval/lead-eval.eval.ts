// HA3 — răspunsurile la lead-uri verificate pe MODELUL REAL, cu date inventate. Rulează numai la cerere:
//   bun run eval:leads            (LEAD_EVAL=1 vitest run -c vitest.lead-eval.config.ts)
// Nu face parte din suita obișnuită. Compară varianta de dinainte (o singură cerere pe modelul rapid, ciorna aruncată la
// prima abatere) cu cea nouă (extragere pe modelul rapid, răspuns pe modelul standard, verificare care corectează).
// Nu atinge nicio bază de date: anunțurile și conversațiile sunt obiecte din `cases.ts`. Singura ieșire în rețea permisă
// este apelul la modelul AI; cheia nu este afișată sau salvată.
//
// Variabile: LEAD_EVAL_MODE=before|after|both, LEAD_EVAL_ONLY=m01,m05, LEAD_EVAL_BUDGET=120 (apeluri în total, peste
// toate rulările), LEAD_EVAL_DIR=/tmp/lead-eval, LEAD_EVAL_LABEL=inainte.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin(): never { throw new Error("evaluarea nu are voie să atingă baza de date"); } }));

import { parseJsonLoose } from "@/lib/ai/listing-autofill/autofill.server";
import { resolveAiProvider, setAiModelSettingsLoader } from "@/lib/ai/providers/registry.server";
import { evalModelHosts, evalSettings, installCallLog, settleCallLog } from "@/lib/ai/tests/mu2/compare";
import type { AIProvider } from "@/lib/ai/providers/types";
import { buildLeadAiRequest, groundedLeadDraft, leadAiResponseSchema, validatedLeadDraft } from "../schema";
import { fallbackLeadReply, isLeadFollowUp, repairLeadReply, type LeadDraftMeta } from "../reply";
import { extractLeadRequest, writeLeadReply } from "../reply.server";
import { CASES, type LeadCase } from "./cases";

const ENABLED = process.env["LEAD_EVAL"] === "1";
const DIR = process.env["LEAD_EVAL_DIR"] || "/tmp/lead-eval";
const BUDGET = Number(process.env["LEAD_EVAL_BUDGET"] || 120);
const ONLY = (process.env["LEAD_EVAL_ONLY"] || "").split(",").map((v) => v.trim()).filter(Boolean);
const MODE = process.env["LEAD_EVAL_MODE"] || "both";
const LABEL = process.env["LEAD_EVAL_LABEL"] || "rulare";
// MU2: la `AI_EVAL_PROVIDER=muse` evaluarea are voie să iasă și la Muse; altfel numai la Gemini, ca până acum.
const MODEL_HOSTS = evalModelHosts();
const LEDGER = `${DIR}/ledger.json`;

type Ledger = { calls: number; inputTokens: number; outputTokens: number; thinkingTokens: number; statuses: Record<string, number>; models: Record<string, number> };
const readLedger = (): Ledger => (existsSync(LEDGER) ? (JSON.parse(readFileSync(LEDGER, "utf8")) as Ledger) : { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, statuses: {}, models: {} });
const meter = { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0 };

/** Singura ieșire în rețea: modelul AI. Fiecare apel este numărat, iar peste buget nu mai pleacă niciunul. */
function installModelOnlyFetch() {
  installCallLog("lead");
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (!MODEL_HOSTS.includes(url.hostname)) throw new Error(`evaluarea permite numai apeluri la modelul AI: ${url.hostname} refuzat`);
    const ledger = readLedger();
    if (ledger.calls >= BUDGET) throw new Error(`bugetul evaluării (${BUDGET} apeluri la model) a fost atins`);
    const model = /models\/([^:]+):/.exec(url.pathname)?.[1] ?? "necunoscut";
    ledger.calls += 1; meter.calls += 1;
    ledger.models[model] = (ledger.models[model] ?? 0) + 1;
    writeFileSync(LEDGER, JSON.stringify(ledger));
    const response = await real(input, init);
    const after = readLedger();
    after.statuses[String(response.status)] = (after.statuses[String(response.status)] ?? 0) + 1;
    try {
      const usage = ((await response.clone().json()) as { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } }).usageMetadata;
      const add = (key: "inputTokens" | "outputTokens" | "thinkingTokens", value: number | undefined) => { after[key] += value ?? 0; meter[key] += value ?? 0; };
      add("inputTokens", usage?.promptTokenCount); add("outputTokens", usage?.candidatesTokenCount); add("thinkingTokens", usage?.thoughtsTokenCount);
    } catch { /* răspuns fără cifre de consum */ }
    writeFileSync(LEDGER, JSON.stringify(after));
    return response;
  }) as typeof fetch;
}

type Outcome = { draft: string; note: string; durationMs: number; calls: number; inputTokens: number; outputTokens: number; thinkingTokens: number; problems: string[] };
type Report = { id: string; title: string; message: string; before?: Outcome; after?: Outcome };
const reports: Report[] = [];

const GENERAL = /cu ce informa[țt]ii v[ăa] putem ajuta|ce detalii v-ar fi de folos|ce c[ăa]uta[țt]i exact\?$/i;
const VAGUE = /revenim cu (mai multe )?detalii|v[ăa] vom contacta [îi]n cel mai scurt timp/i;
const GREETING = /^\s*(bun[ăa] ziua|bun[ăa]|salut|hello|hi\b|good (morning|afternoon|evening))/i;
const URLS = /https?:\/\/\S+/g;

/** Aceleași criterii pentru ambele variante: înțelege și răspunde, nimic inventat, context, lungime, limbă. */
function judge(c: LeadCase, draft: string, durationMs: number): string[] {
  const problems: string[] = [];
  const prose = draft.replace(URLS, " ");
  const follow = isLeadFollowUp(c.history ?? []);
  if (!c.noQuestion && GENERAL.test(draft.trim())) problems.push("textul general, fără răspuns la întrebare");
  if (VAGUE.test(prose)) problems.push("formulă generală („revenim cu detalii”)");
  for (const rule of c.must ?? []) if (!rule.test(prose)) problems.push(`lipsește ${rule}`);
  for (const rule of c.never ?? []) if (rule.test(prose)) problems.push(`nu trebuia să apară ${rule}`);
  const links = draft.match(URLS) ?? [];
  const own = c.property?.public_link ? links.filter((l) => l.replace(/[.,;!?)]+$/, "") === c.property!.public_link).length : 0;
  if (c.link === "once" && own !== 1) problems.push(`linkul ofertei apare de ${own} ori`);
  if (c.link === "none" && own > 0) problems.push("linkul ofertei nu trebuia trimis");
  const known = new Set([c.property?.public_link, ...(c.alternatives ?? []).map((a) => a.link)].filter(Boolean));
  for (const l of links) if (!known.has(l.replace(/[.,;!?)]+$/, ""))) problems.push(`link inventat: ${l}`);
  if (typeof c.alternativeLinks === "number" && links.filter((l) => (c.alternatives ?? []).some((a) => a.link === l.replace(/[.,;!?)]+$/, ""))).length !== c.alternativeLinks) problems.push("alternativele nu au fost propuse cu linkurile lor");
  if (/\b(pentru|despre|the|for)\s+https?:/i.test(draft)) problems.push("linkul ține locul denumirii proprietății");
  if (follow && GREETING.test(draft)) problems.push("salută din nou, deși conversația era începută");
  if (!follow && !c.english && !/^bun[ăa] ziua/i.test(draft.trim())) problems.push("primul răspuns nu începe cu „Bună ziua”");
  if (/habitoo/i.test(prose)) problems.push("pomenește platforma");
  if (c.english ? /\b(este|sunt|vă|dumneavoastră)\b/i.test(prose) : /\b(the|please|available)\b/i.test(prose)) problems.push("nu este în limba clientului");
  if (draft.length > (c.maxChars ?? 700)) problems.push(`prea lung: ${draft.length} caractere`);
  // Nimic inventat: verificarea nouă nu găsește nicio propoziție de scos din textul final.
  const marked = (c.alternatives ?? []).reduce((text, a, i) => text.split(a.link).join(`{ALT${i + 1}}`), draft);
  const check = repairLeadReply(marked, { message: c.message, property: c.property, history: c.history ?? [], alternatives: c.alternatives ?? [] });
  for (const r of check.removed) problems.push(`neverificabil (${r.code}): ${r.sentence}`);
  if (durationMs > 40_000) problems.push(`lent: ${Math.round(durationMs / 1000)} s`);
  return problems;
}

async function measured(run: () => Promise<{ draft: string; note: string }>, c: LeadCase): Promise<Outcome> {
  const start = { ...meter };
  const started = Date.now();
  let result: { draft: string; note: string };
  try { result = await run(); } catch (error) { result = { draft: "", note: `eșec: ${error instanceof Error ? error.message.slice(0, 160) : "necunoscut"}` }; }
  const durationMs = Date.now() - started;
  return {
    ...result, durationMs, calls: meter.calls - start.calls, inputTokens: meter.inputTokens - start.inputTokens, outputTokens: meter.outputTokens - start.outputTokens,
    thinkingTokens: meter.thinkingTokens - start.thinkingTokens, problems: result.draft ? judge(c, result.draft, durationMs) : [result.note],
  };
}

/** Varianta de dinainte de HA3, neschimbată: o cerere pe modelul rapid, cu extragere și ciornă împreună. */
async function before(provider: AIProvider, c: LeadCase) {
  const history = [...(c.history ?? []), { direction: "in", body: c.message }].slice(-5);
  const result = await provider.generate(buildLeadAiRequest({ message: c.message, property: c.property, history }));
  const parsed = leadAiResponseSchema.safeParse(parseJsonLoose(result.text));
  if (!parsed.success) return { draft: "", note: "analiză eșuată: răspuns nevalid" };
  const kept = validatedLeadDraft(parsed.data.draft, c.property, history.map((m) => m.body).join("\n"));
  return { draft: kept ?? groundedLeadDraft(c.property), note: kept ? "ciorna modelului" : `text general (ciorna respinsă: ${(parsed.data.draft ?? "").slice(0, 140)})` };
}

const NOTE: Record<LeadDraftMeta["source"], string> = { model: "ciorna modelului", corrected: "corectată de verificare", retry: "a doua încercare", fallback: "text general" };
/** Varianta nouă: aceleași funcții pe care le cheamă procesorul, fără bază de date. */
async function after(standard: AIProvider, fast: AIProvider, c: LeadCase) {
  const runtime = { provider: standard, extractProvider: fast };
  const extraction = await extractLeadRequest(runtime, c.message);
  const input = { message: c.message, property: c.property, history: c.history ?? [], alternatives: c.alternatives ?? [], language: extraction.language };
  const reply = await writeLeadReply(runtime, input);
  return { draft: reply.draft, note: `${NOTE[reply.meta.source]}${reply.meta.fixes.length ? ` [${reply.meta.fixes.join(", ")}]` : ""}${reply.meta.reason ? ` (${reply.meta.reason})` : ""}` };
}

function markdown(): string {
  const cell = (o: Outcome | undefined) => (o ? (o.problems.length ? `PICAT — ${o.problems.join("; ")}` : "bun") : "—").replace(/\|/g, "/").replace(/\n/g, " ");
  const avg = (key: "before" | "after", field: "durationMs" | "inputTokens") => {
    const rows = reports.flatMap((r) => (r[key] ? [r[key]![field]] : []));
    return rows.length ? Math.round(rows.reduce((a, b) => a + b, 0) / rows.length) : 0;
  };
  const lines = [`# Răspunsuri la lead-uri pe modelul real — ${LABEL}`, "", "| Mesaj | Înainte | După |", "| --- | --- | --- |"];
  for (const r of reports) lines.push(`| ${r.id} ${r.title} | ${cell(r.before)} | ${cell(r.after)} |`);
  lines.push("", `Durata medie: înainte ${avg("before", "durationMs")} ms, după ${avg("after", "durationMs")} ms. Text trimis pe mesaj: înainte ${avg("before", "inputTokens")} unități, după ${avg("after", "inputTokens")} unități.`, "");
  for (const r of reports) {
    lines.push(`## ${r.id} — ${r.title}`, "", `Clientul: ${r.message}`, "");
    for (const [name, o] of [["Înainte", r.before], ["După", r.after]] as const) {
      if (!o) continue;
      lines.push(`**${name}** (${o.note}; ${o.durationMs} ms; ${o.calls} apeluri; ${o.inputTokens} trimise, ${o.outputTokens} primite, ${o.thinkingTokens} gândire)`, "", "```text", o.draft || "(fără ciornă)", "```", "");
    }
  }
  return lines.join("\n");
}

describe.runIf(ENABLED)("HA3 — răspunsuri la lead-uri pe modelul real", () => {
  let fast: AIProvider; let standard: AIProvider;
  beforeAll(() => {
    mkdirSync(DIR, { recursive: true });
    // Modelele implicite ale proiectului, fără nicio citire din baza de date.
    setAiModelSettingsLoader(async () => evalSettings(null));
    const f = resolveAiProvider("fast"); const s = resolveAiProvider("standard");
    if (!f || !s) throw new Error("modelul AI nu este configurat în acest mediu");
    fast = f; standard = s;
    installModelOnlyFetch();
  });
  afterAll(async () => {
    await settleCallLog();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    writeFileSync(`${DIR}/${LABEL}-${stamp}.json`, JSON.stringify({ label: LABEL, ledger: readLedger(), reports }, null, 1));
    writeFileSync(`${DIR}/${LABEL}-${stamp}.md`, markdown());
    console.log(markdown().split("\n## ")[0]);
    console.log(`apeluri în această rulare: ${meter.calls}; în total: ${readLedger().calls}/${BUDGET}`);
  });

  for (const c of CASES.filter((item) => !ONLY.length || ONLY.includes(item.id))) {
    it(`${c.id} ${c.title}`, async () => {
      const report: Report = { id: c.id, title: c.title, message: c.message };
      if (MODE !== "after") report.before = await measured(() => before(fast, c), c);
      if (MODE !== "before") report.after = await measured(() => after(standard, fast, c), c);
      reports.push(report);
      expect(report.after?.draft ?? report.before?.draft ?? "").not.toBe("");
    });
  }
});

describe("HA3 — evaluarea nu pornește fără cerere", () => {
  it("cele 20 de mesaje sunt inventate și complete", () => {
    expect(CASES).toHaveLength(20);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(20);
    for (const c of CASES) expect(fallbackLeadReply(c.property, c.history ?? [])).not.toBe("");
    expect(ENABLED || !process.env["LEAD_EVAL"]).toBe(true);
  });
});
