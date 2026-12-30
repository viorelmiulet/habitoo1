// HA4 — „Completează cu AI” verificată pe MODELUL REAL, cu date și poze inventate. Rulează numai la cerere:
//   bun run eval:autofill        (AUTOFILL_EVAL=1 vitest run -c vitest.autofill-eval.config.ts)
// Nu face parte din suita obișnuită. Compară varianta de dinainte (un singur apel) cu cea nouă (pași).
// Nu atinge nicio bază de date și nu consumă credite: proprietățile sunt obiecte din `cases.ts`, pozele sunt generate
// și stau în afara proiectului. Singura ieșire în rețea permisă este apelul la modelul AI; cheia nu este afișată.
//
// Variabile: AUTOFILL_EVAL_MODE=before|after|both, AUTOFILL_EVAL_ONLY=p01,p05, AUTOFILL_EVAL_BUDGET=150 (apeluri în total,
// peste toate rulările), AUTOFILL_EVAL_DIR=/tmp/autofill-eval, AUTOFILL_EVAL_PHOTOS=/mnt/documents/autofill-eval-photos/1024,
// AUTOFILL_EVAL_LABEL=runda1.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin(): never { throw new Error("evaluarea nu are voie să atingă baza de date"); } }));

import { resolveAiProvider, resolveAutofillReserve, setAiModelSettingsLoader } from "@/lib/ai/providers/registry.server";
import { evalModelHosts, evalSettings, installCallLog, settleCallLog } from "@/lib/ai/tests/mu2/compare";
import type { AIProvider } from "@/lib/ai/providers/types";
import { newAutofillRuntime, runAutofillPipeline, type AutofillInput } from "../autofill.server";
import { applyAutofillLogic } from "../logic";
import { AUTOFILL_FIELDS, type AutofillProposal, type AutofillValue } from "../schema";
import { AUTOFILL_TEXT_LIMITS, generatedTextIssues } from "../texts";
import { runLegacyListingAutofill } from "./before";
import { CASES, type AutofillCase, type Expect } from "./cases";

const ENABLED = process.env["AUTOFILL_EVAL"] === "1";
const DIR = process.env["AUTOFILL_EVAL_DIR"] || "/tmp/autofill-eval";
const PHOTOS = process.env["AUTOFILL_EVAL_PHOTOS"] || "/mnt/documents/autofill-eval-photos/1024";
const BUDGET = Number(process.env["AUTOFILL_EVAL_BUDGET"] || 150);
const ONLY = (process.env["AUTOFILL_EVAL_ONLY"] || "").split(",").map((v) => v.trim()).filter(Boolean);
const MODE = process.env["AUTOFILL_EVAL_MODE"] || "both";
const LABEL = process.env["AUTOFILL_EVAL_LABEL"] || "rulare";
// MU2: la `AI_EVAL_PROVIDER=muse` evaluarea are voie să iasă și la Muse; altfel numai la Gemini, ca până acum.
const MODEL_HOSTS = evalModelHosts();
const LEDGER = `${DIR}/ledger.json`;

type Ledger = { calls: number; inputTokens: number; outputTokens: number; thinkingTokens: number; statuses: Record<string, number>; models: Record<string, number> };
// Trei apeluri de probă (detaliul pozelor) au fost făcute înainte de prima rulare: contează la buget.
const readLedger = (): Ledger => (existsSync(LEDGER) ? (JSON.parse(readFileSync(LEDGER, "utf8")) as Ledger) : { calls: 3, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, statuses: {}, models: {} });
const meter = { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0 };

/** Singura ieșire în rețea: modelul AI. Fiecare apel este numărat, iar peste buget nu mai pleacă niciunul. */
function installModelOnlyFetch() {
  installCallLog("autofill");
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

const plain = (v: unknown) => String(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function matches(spec: Expect, value: AutofillValue | undefined): "correct" | "wrong" | "missing" {
  if (value === undefined) return "missing";
  if (typeof spec === "object" && "includes" in spec) {
    if (!Array.isArray(value)) return "wrong";
    return spec.includes.every((v) => value.includes(v)) ? "correct" : spec.includes.some((v) => value.includes(v)) ? "missing" : "wrong";
  }
  if (typeof spec === "object" && "anyOf" in spec) return spec.anyOf.some((v) => v === value) ? "correct" : "wrong";
  return spec === value ? "correct" : "wrong";
}

type Score = { correct: number; wrong: string[]; missing: string[]; forbidden: string[]; contradictions: string[]; textIssues: string[]; filled: number };
function score(c: AutofillCase, proposal: AutofillProposal | null): Score {
  const s: Score = { correct: 0, wrong: [], missing: [], forbidden: [], contradictions: [], textIssues: [], filled: 0 };
  const values = proposal?.values ?? {};
  s.filled = Object.keys(values).length;
  for (const [key, spec] of Object.entries({ ...c.expected, ...c.photosExpected })) {
    const result = matches(spec, values[key]);
    if (result === "correct") s.correct += 1; else s[result].push(`${key}=${JSON.stringify(values[key] ?? null)}`);
  }
  if (c.place) {
    const where = ["city", "district", "address"].some((k) => typeof values[k] === "string" && plain(values[k]).includes(plain(c.place)));
    if (where) s.correct += 1; else s.missing.push(`zonă/localitate=${c.place}`);
  }
  for (const [key, bad] of Object.entries(c.never ?? {})) {
    const value = values[key];
    if (value === undefined) continue;
    const hit = bad === "any" ? true : Array.isArray(value) ? value.some((v) => bad.includes(v)) : bad.includes(value as string | number);
    if (hit) s.forbidden.push(`${key}=${JSON.stringify(value)}`);
  }
  // Aceleași verificări de logică pentru ambele variante: ce ar fi ajuns în formular și nu se leagă.
  const logic = applyAutofillLogic({ values, confidence: proposal?.confidence ?? {}, sources: Object.fromEntries(Object.keys(values).map((k) => [k, "spoken" as const])), current: {}, text: c.text,
    labels: Object.fromEntries(Object.entries(AUTOFILL_FIELDS).map(([k, d]) => [k, d.label])) });
  s.contradictions = logic.issues.map((i) => i.reason);
  for (const kind of ["title", "description"] as const) {
    const text = proposal?.[kind];
    if (!text) { s.textIssues.push(kind === "title" ? "fără titlu" : "fără descriere"); continue; }
    for (const issue of generatedTextIssues(kind, text, values, c.text, AUTOFILL_TEXT_LIMITS)) s.textIssues.push(`${kind === "title" ? "titlu" : "descriere"}: ${issue}`);
  }
  return s;
}

type Outcome = { proposal: AutofillProposal | null; note: string; durationMs: number; calls: number; inputTokens: number; outputTokens: number; thinkingTokens: number; score: Score };
type Report = { id: string; title: string; text: string; before?: Outcome; after?: Outcome };
const reports: Report[] = [];

async function measured(c: AutofillCase, run: () => Promise<{ proposal: AutofillProposal | null; note: string }>): Promise<Outcome> {
  const start = { ...meter };
  const started = Date.now();
  let result: { proposal: AutofillProposal | null; note: string };
  try { result = await run(); } catch (error) { result = { proposal: null, note: `eșec: ${error instanceof Error ? error.message.slice(0, 160) : "necunoscut"}` }; }
  return { ...result, durationMs: Date.now() - started, calls: meter.calls - start.calls, inputTokens: meter.inputTokens - start.inputTokens, outputTokens: meter.outputTokens - start.outputTokens,
    thinkingTokens: meter.thinkingTokens - start.thinkingTokens, score: score(c, result.proposal) };
}

function inputOf(c: AutofillCase): AutofillInput {
  return { text: c.text, images: c.photos.map((id) => ({ mimeType: "image/jpeg", base64: readFileSync(`${PHOTOS}/${id}.jpg`).toString("base64") })), context: { title: "", description: "", known: {} } };
}

function markdown(): string {
  const cell = (o: Outcome | undefined) => (o ? `${o.score.correct} corecte, ${o.score.wrong.length + o.score.forbidden.length} greșite, ${o.score.missing.length} lipsă; ${o.score.contradictions.length} contradicții; ${o.score.textIssues.length ? o.score.textIssues.join(", ") : "texte bune"}; ${(o.durationMs / 1000).toFixed(1)} s` : "—").replace(/\|/g, "/");
  const avg = (key: "before" | "after", field: "durationMs" | "inputTokens" | "outputTokens" | "thinkingTokens" | "calls") => {
    const rows = reports.flatMap((r) => (r[key] ? [r[key]![field]] : []));
    return rows.length ? Math.round(rows.reduce((a, b) => a + b, 0) / rows.length) : 0;
  };
  const lines = [`# „Completează cu AI” pe modelul real — ${LABEL}`, "", "| Proprietate | Înainte | După |", "| --- | --- | --- |"];
  for (const r of reports) lines.push(`| ${r.id} ${r.title} | ${cell(r.before)} | ${cell(r.after)} |`);
  for (const key of ["before", "after"] as const) lines.push("", `${key === "before" ? "Înainte" : "După"}: durata medie ${avg(key, "durationMs")} ms, ${avg(key, "calls")} apeluri, ${avg(key, "inputTokens")} unități trimise, ${avg(key, "outputTokens")} primite, ${avg(key, "thinkingTokens")} gândire.`);
  lines.push("");
  for (const r of reports) {
    lines.push(`## ${r.id} — ${r.title}`, "", `Agentul: ${r.text}`, "");
    for (const [name, o] of [["Înainte", r.before], ["După", r.after]] as const) {
      if (!o) continue;
      lines.push(`**${name}** (${o.note}; ${o.durationMs} ms; ${o.calls} apeluri; ${o.inputTokens} trimise, ${o.outputTokens} primite, ${o.thinkingTokens} gândire)`, "",
        `- greșite: ${[...o.score.wrong, ...o.score.forbidden].join("; ") || "—"}`, `- lipsă: ${o.score.missing.join("; ") || "—"}`, `- contradicții: ${o.score.contradictions.join("; ") || "—"}`, `- texte: ${o.score.textIssues.join("; ") || "bune"}`,
        `- de verificat: ${(o.proposal?.corrections ?? []).map((x) => `${x.key}=${JSON.stringify(x.proposed)} (${x.reason})`).join("; ") || "—"}`,
        `- pași: ${(o.proposal?.steps ?? []).map((x) => `${x.id}:${x.status}`).join(", ") || "—"}; fără răspuns: ${o.proposal?.unresolved?.length ?? "—"}`, "",
        "```text", `VALORI: ${JSON.stringify(o.proposal?.values ?? {})}`, `SURSE: ${JSON.stringify(o.proposal?.sources ?? {})}`, `ORDINE: ${JSON.stringify(o.proposal?.photoOrder ?? null)}`, `TITLU: ${o.proposal?.title ?? "(fără)"}`, `DESCRIERE:\n${o.proposal?.description ?? "(fără)"}`, "```", "");
    }
  }
  return lines.join("\n");
}

describe.runIf(ENABLED)("HA4 — completarea anunțului pe modelul real", () => {
  let standard: AIProvider;
  beforeAll(() => {
    mkdirSync(DIR, { recursive: true });
    // Modelele implicite ale proiectului, fără nicio citire din baza de date.
    setAiModelSettingsLoader(async () => evalSettings(null));
    const s = resolveAiProvider("standard");
    if (!s) throw new Error("modelul AI nu este configurat în acest mediu");
    standard = s;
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
      const report: Report = { id: c.id, title: c.title, text: c.text };
      const input = inputOf(c);
      if (MODE !== "after") report.before = await measured(c, async () => {
        const r = await runLegacyListingAutofill(standard, input);
        return r.ok ? { proposal: r.proposal, note: r.truncated ? "răspuns tăiat la limită" : "un apel" } : { proposal: null, note: r.message };
      });
      if (MODE !== "before") report.after = await measured(c, async () => {
        const rt = newAutofillRuntime(standard, { reserve: resolveAutofillReserve(standard), rejections: [] });
        const r = await runAutofillPipeline(rt, input);
        const calls = `${rt.attempts.map((a) => `${a.step}:${a.status}:${a.ms}ms`).join(" ")}${rt.rejections?.length ? ` | texte respinse: ${rt.rejections.join("; ")}` : ""}`;
        return r.ok ? { proposal: r.proposal, note: calls } : { proposal: null, note: `${r.message} ${calls}` };
      });
      reports.push(report);
      expect(report.after?.proposal ?? report.before?.proposal ?? null).not.toBeNull();
    });
  }
});

describe("HA4 — evaluarea nu pornește fără cerere", () => {
  it("cele 12 proprietăți sunt inventate, complete și folosesc cel mult 40 de poze", () => {
    expect(CASES).toHaveLength(12);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(12);
    expect(CASES.reduce((n, c) => n + c.photos.length, 0)).toBeLessThanOrEqual(40);
    for (const c of CASES) for (const key of Object.keys({ ...c.expected, ...c.photosExpected, ...c.never })) expect(AUTOFILL_FIELDS[key], key).toBeDefined();
    expect(ENABLED || !process.env["AUTOFILL_EVAL"]).toBe(true);
  });
});
