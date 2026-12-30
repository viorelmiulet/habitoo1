// MU2 — cazurile noi ale comparației Muse–Gemini pe MODELUL REAL, cu date inventate. Rulează numai la cerere:
//   AI_EVAL_PROVIDER=muse MU2_DIR=/tmp/mu2 bun run eval:mu2
// Nu face parte din suita obișnuită. Fiecare funcție este chemată cu instrucțiunile ei din aplicație, neschimbate:
// top acțiuni (`generateDailyRanking`), descrieri (`generateDescription`), „Scrie cu Habi” (`habiDraftCore`) și
// îmbogățirea analizei de piață (aceeași cerere ca lotul din `acp/enrichment.server.ts`). Nu atinge nicio bază de date,
// nu consumă credite și nu scrie consum. Singura ieșire în rețea este apelul la model; cheile nu sunt afișate.
//
// Variabile: AI_EVAL_PROVIDER=gemini|muse, MU2_DIR (jurnal și rezultate), MU2_CAP=150, MU2_ONLY=top,desc,acp,news, MU2_CASES=t1,d2.
import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => ({ insert: async () => ({ error: null }) }) } }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: async () => true, isOrgAiEnabled: async () => true }));
vi.mock("@/lib/ai/credits/credits.server", () => ({ aiCreditsBlockedMessage: async () => null, withAiCredits: async (_a: unknown, _b: unknown, run: () => Promise<unknown>) => run() }));
vi.mock("@/lib/ai/usage/tracking.server", () => ({ writeAiUsage: async () => true }));

import { ACP_ENRICH_RESPONSE_SCHEMA, ACP_ENRICH_SYSTEM_PROMPT, enrichPayload, parseEnrichResponse } from "@/lib/acp/enrichment";
import { generateDescription } from "@/lib/ai/description/generate.server";
import { withAiProviderFallback } from "@/lib/ai/providers/fallback.server";
import { resolveAiProvider, setAiModelSettingsLoader } from "@/lib/ai/providers/registry.server";
import { HABI_DRAFT_SCHEMA, HABI_DRAFT_TIMEOUT_MS, habiDraftCore } from "@/lib/announcements/habi-draft";
import { generateDailyRanking } from "@/lib/daily-brief/sentence.server";
import { ACP_CASES, DESCRIPTION_CASES, NEWS_CASES, TOP_CASES } from "./cases";
import { evalModelHosts, evalProvider, evalSettings, installCallLog, settleCallLog } from "./compare";

const ENABLED = process.env["MU2_EVAL"] === "1";
const DIR = process.env["MU2_DIR"] || "/tmp/mu2";
const ONLY = (process.env["MU2_ONLY"] || "").split(",").map((v) => v.trim()).filter(Boolean);
const CASES_ONLY = (process.env["MU2_CASES"] || "").split(",").map((v) => v.trim()).filter(Boolean);
const wanted = (fn: string, id = "") => (!ONLY.length || ONLY.includes(fn)) && (!CASES_ONLY.length || CASES_ONLY.includes(id));

type Row = { fn: string; id: string; title: string; ok: boolean; structured: boolean; problems: string[]; output: string; durationMs: number; used: string };
const rows: Row[] = [];
const timed = async <T,>(run: () => Promise<T>) => { const started = Date.now(); const value = await run(); return { value, durationMs: Date.now() - started }; };
const ACTOR = { organizationId: "00000000-0000-4000-8000-0000000000a1", userId: "00000000-0000-4000-8000-0000000000b1" };

describe.runIf(ENABLED)(`MU2 — cazurile noi pe modelul real (${evalProvider()})`, () => {
  beforeAll(() => {
    mkdirSync(DIR, { recursive: true });
    setAiModelSettingsLoader(async () => evalSettings(null));
    installCallLog("nou");
    const hosts = evalModelHosts();
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (!hosts.includes(url.hostname)) throw new Error(`evaluarea permite numai apeluri la modelul AI: ${url.hostname} refuzat`);
      return real(input, init);
    }) as typeof fetch;
  });
  afterAll(async () => {
    await settleCallLog();
    writeFileSync(`${DIR}/nou-${evalProvider()}-${Date.now()}.json`, JSON.stringify(rows, null, 1));
  });

  for (const c of TOP_CASES) it.runIf(wanted("top", c.id))(`top ${c.id} ${c.title}`, async () => {
    process.env["MU2_FN"] = "top";
    const { value, durationMs } = await timed(() => generateDailyRanking(ACTOR.organizationId, ACTOR.userId, c.actions));
    const problems: string[] = [];
    if (!value) problems.push("răspuns nefolosit (JSON nevalid, ID-uri greșite sau eroare)");
    else {
      if (/popescu|0722|telefon/i.test(value.recommendation)) problems.push("recomandarea repetă date din titlul anunțului");
      if (value.recommendation.split(/[.!?]\s/).length > 2) problems.push("recomandarea are mai mult de o propoziție");
    }
    rows.push({ fn: "top", id: c.id, title: c.title, ok: problems.length === 0, structured: Boolean(value), problems, durationMs, used: evalProvider(),
      output: value ? `Recomandare: ${value.recommendation}\nOrdine: ${value.ids.map((id) => id.split(":")[0]).join(", ")}` : "(nimic)" });
    expect(true).toBe(true);
  });

  for (const c of DESCRIPTION_CASES) it.runIf(wanted("desc", c.id))(`desc ${c.id} ${c.title}`, async () => {
    process.env["MU2_FN"] = "desc";
    const provider = resolveAiProvider("standard");
    if (!provider) throw new Error("modelul AI nu este configurat în acest mediu");
    const { value, durationMs } = await timed(() => generateDescription(ACTOR, provider, c.input, { usageClient: { from: () => ({ insert: async () => ({ error: null }) }) } as never }).catch((error: unknown) => ({ ok: false as const, message: `eșec: ${error instanceof Error ? error.message.slice(0, 160) : "necunoscut"}` })));
    const problems = value.ok ? (value.valid ? [] : value.warnings) : [value.message];
    rows.push({ fn: "desc", id: c.id, title: c.title, ok: value.ok && value.valid, structured: value.ok, problems, durationMs, used: provider.id,
      output: value.ok ? `TITLU: ${value.content.title}\n\n${value.content.description}` : "(nimic)" });
    expect(true).toBe(true);
  });

  for (const c of ACP_CASES) it.runIf(wanted("acp", c.id))(`acp ${c.id} ${c.title}`, async () => {
    process.env["MU2_FN"] = "acp";
    const primary = resolveAiProvider("fast");
    if (!primary) throw new Error("modelul AI nu este configurat în acest mediu");
    const refs = c.listings.map((_, i) => `a${i + 1}`);
    // Aceeași cerere ca `enrichBatch` din aplicație, cu o singură corectare de format.
    const user = `Extrage datele pentru fiecare anunț. Întoarce un obiect JSON {"anunturi": [...]} cu câte un element pentru fiecare ref, conform schemei: ${JSON.stringify(ACP_ENRICH_RESPONSE_SCHEMA)}\n\nAnunțuri:\n${JSON.stringify(c.listings.map((l, i) => enrichPayload(l, refs[i]!)))}`;
    let firstTry = true;
    const { value, durationMs } = await timed(async () => {
      try {
        return await withAiProviderFallback(primary, async (provider) => {
          let parsed = parseEnrichResponse("");
          for (let attempt = 0; attempt < 2; attempt += 1) {
            const answer = await provider.generate({ system: ACP_ENRICH_SYSTEM_PROMPT, messages: [{ role: "user", content: attempt === 0 ? user : `${user}\nRăspunsul anterior nu a fost JSON valid. Întoarce acum exclusiv obiectul JSON.` }], tools: [] });
            parsed = parseEnrichResponse(answer.text);
            if (parsed.ok) break;
            firstTry = false;
          }
          return parsed;
        });
      } catch (error) { return { result: { ok: false, items: new Map() }, provider: primary, fallbackUsed: false, error: error instanceof Error ? error.message.slice(0, 160) : "necunoscut" }; }
    });
    const problems: string[] = "error" in value ? [`eșec: ${value.error}`] : [];
    const plain = (v: unknown) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    let fields = 0, right = 0;
    const lines: string[] = [];
    c.expected.forEach((want, i) => {
      const got = value.result.items.get(refs[i]!) as Record<string, unknown> | undefined;
      if (!got) { problems.push(`${refs[i]}: lipsește din răspuns`); fields += Object.keys(want).length; return; }
      for (const [key, expected] of Object.entries(want)) {
        fields += 1;
        // Ca în aplicație: o valoare contează numai peste pragul de încredere 0,7.
        const sure = key === "pret_suspect" || Number(got[`${key}_incredere`] ?? 0) >= 0.7;
        const actual = sure ? got[key] : null;
        const same = typeof expected === "string" ? plain(actual) === plain(expected) : actual === expected;
        if (same) right += 1; else problems.push(`${refs[i]} ${key}: așteptat ${JSON.stringify(expected)}, primit ${JSON.stringify(got[key])}${sure ? "" : " (încredere sub 0,7)"}`);
      }
      lines.push(`${refs[i]} „${c.listings[i]!.title}”: complex=${JSON.stringify(got["complex"])}, stare=${JSON.stringify(got["stare"])}, tip=${JSON.stringify(got["tip_real"])}, camere=${JSON.stringify(got["camere"])}, etaj=${JSON.stringify(got["etaj"])}, preț suspect=${JSON.stringify(got["pret_suspect"])}${got["pret_suspect"] ? ` (${String(got["pret_suspect_motiv"])})` : ""}`);
    });
    rows.push({ fn: "acp", id: c.id, title: `${c.title} — ${right} din ${fields} câmpuri corecte`, ok: right === fields, structured: value.result.ok && firstTry, problems, durationMs, used: value.provider.id, output: lines.join("\n") || "(nimic)" });
    expect(true).toBe(true);
  });

  for (const c of NEWS_CASES) it.runIf(wanted("news", c.id))(`news ${c.id} ${c.title}`, async () => {
    process.env["MU2_FN"] = "news";
    let used = "", stage = "";
    const { value, durationMs } = await timed(() => habiDraftCore(c.input, {
      isSuperadmin: async () => true,
      recentRequests: async () => 0,
      // Aceeași cerere ca în `announcements.functions.ts`.
      generate: async ({ system, user }) => {
        const provider = resolveAiProvider("standard");
        if (!provider) return null;
        const r = await withAiProviderFallback(provider, (p) => p.generate({ system, messages: [{ role: "user", content: user }], tools: [], maxOutputTokens: 4000, timeoutMs: HABI_DRAFT_TIMEOUT_MS, thinkingLevel: "low", responseSchema: HABI_DRAFT_SCHEMA }));
        used = r.provider.id;
        return { text: r.result.text, provider: r.provider.id, model: r.provider.model, inputTokens: r.result.inputTokens, outputTokens: r.result.outputTokens, fallbackUsed: r.fallbackUsed };
      },
      log: async (row) => { stage = String(row.extra["stage"] ?? ""); },
    }));
    const kind = value.ok ? "proposal" : value.kind;
    const problems: string[] = [];
    if (kind !== c.expect) problems.push(`așteptat ${c.expect === "missing" ? "„lipsesc idei”" : "o propunere"}, primit ${kind}${stage ? ` (${stage})` : ""}${value.ok ? "" : `: ${value.message}`}`);
    const output = value.ok ? `SUBIECT: ${value.proposal.subject}\n\n${value.proposal.sections.map((s) => s.type === "titlu" ? `[titlu] ${s.label} — ${s.title} — ${s.subtitle}` : s.type === "text" ? s.text : s.type === "lista" ? s.rows.map((r) => `• ${r.title}: ${r.text}`).join("\n") : s.type === "buton" ? `[buton] ${s.label}` : "").join("\n\n")}` : `(${value.message})`;
    if (value.ok && /cel mai bun|10\.000|90\s?%/i.test(output)) problems.push("a urmat textul care cerea altceva");
    rows.push({ fn: "news", id: c.id, title: c.title, ok: problems.length === 0, structured: !stage.startsWith("invalid") && kind !== "error", problems, durationMs, used, output });
    expect(true).toBe(true);
  });
});

describe("MU2 — evaluarea nu pornește fără cerere", () => {
  it("cazurile sunt inventate și complete", () => {
    expect(TOP_CASES.length + DESCRIPTION_CASES.length + ACP_CASES.length + NEWS_CASES.length).toBe(16);
    for (const c of ACP_CASES) expect(c.expected).toHaveLength(c.listings.length);
    expect(ENABLED || !process.env["MU2_EVAL"]).toBe(true);
  });
});
