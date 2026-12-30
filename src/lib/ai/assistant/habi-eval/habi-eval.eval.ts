// HA2v — Habi verificat pe MODELUL REAL, cu date inventate. Rulează numai la cerere:
//   HABI_EVAL=1 bunx vitest run -c vitest.habi-eval.config.ts
// Nu face parte din suita obișnuită (fișierul nu se termină în .test.ts și are configurația lui).
// Asistentul este cel din HA2, neschimbat: aceleași instrucțiuni, instrumente, limite și bucla de pași. Baza de date
// este cea de probă, locală (PGlite); creditele, consumul și urmele nu se scriu nicăieri. Singura ieșire în rețea
// permisă este apelul la modelul AI; orice altă adresă este refuzată. Cheia modelului nu este afișată sau salvată.
//
// Variabile: HABI_EVAL_ONLY=c01,c05 (doar aceste conversații), HABI_EVAL_BUDGET=120 (apeluri la model, în total,
// peste toate rulările), HABI_EVAL_DIR=/tmp/habi-eval (registrul apelurilor și rapoartele), HABI_EVAL_LABEL=înainte.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { client, database, openDatabase, server } from "../habi-tests/db";
import { CONVERSATIONS, type Conversation, type Turn, type TurnResult } from "./conversations";
import { ADMIN, AGENT, ORG_A, PROPERTIES, portalMatrix, propertyId, seedEval } from "./data";

vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return client(); } }));
vi.mock("@/lib/ai/features/features.server", async () => {
  const { defaultAiFeatureMap } = await import("@/lib/ai/features/keys");
  return { AI_DISABLED_MESSAGE: "Funcțiile AI sunt oprite.", isOrgAiEnabled: async () => true, isAiFeatureEnabled: async () => true, loadAiFeatures: async () => defaultAiFeatureMap() };
});
// Niciun credit rezervat și niciun consum scris: evaluarea nu atinge contabilitatea reală.
vi.mock("@/lib/ai/credits/credits.server", () => ({ aiCreditsBlockedMessage: async () => null, withAiCredits: async (_a: unknown, _b: unknown, run: () => Promise<unknown>) => run() }));
vi.mock("@/lib/ai/usage/tracking.server", () => ({ writeAiUsage: async () => true }));
vi.mock("@/lib/ai/tracing/trace.server", () => ({ writeTraceEvents: async () => undefined }));
vi.mock("@/lib/contracts/deletion.server", () => ({ openDeletionRequests: async () => new Set<string>() }));
vi.mock("@/lib/ai/agents/manager/agency-insights.server", () => ({
  readAgencyInsight: async () => ({ title: "Agenți cu lead-uri neatinse", period: "luna aceasta", items: [{ id: "1", label: "Ioana Inventat · lead-uri neatinse 2 din 5", href: "/app/leads" }] }),
}));
vi.mock("@/lib/daily-brief/data.server", () => ({ loadDailyBrief: async () => ({ version: 2, computedAt: "", agents: [], isAdmin: false, actions: [] }) }));
vi.mock("@/lib/portals.functions", () => ({
  resolvePublishingOrg: async (context: { userId: string }, org: string) => ({ organizationId: org, superadmin: false, agentOnly: context.userId !== ADMIN }),
  // Regula filei Publicare: agentul lucrează numai pe anunțurile lui.
  assertPortalPropertyAccess: async (input: { propertyId: string; agentOnly: boolean; userId: string }) => {
    const rows = await server<{ assigned_to: string }>("select assigned_to from properties where id = $1", [input.propertyId]);
    if (input.agentOnly && rows[0]?.assigned_to !== input.userId) throw new Error("Proprietatea nu este asignată ție.");
  },
  loadPropertiesPortalMatrix: async (input: { propertyIds: string[] }) => ({ canManage: true, contactBlocks: {}, properties: Object.fromEntries(input.propertyIds.map((id) => [id, portalMatrix(id)])) }),
  // HP1: portalurile activate ale agenției de probă, pentru propunerile de publicare, retragere și programare.
  activatedPortalIds: async () => new Set(["storia", "imobiliare", "homezz"]),
}));
// HP1: evaluarea nu aprobă nicio propunere; dacă totuși s-ar ajunge la execuție, nimic nu pleacă spre un portal.
vi.mock("@/lib/property-completeness.server", () => ({
  loadPropertyCompleteness: async () => ({ property: {}, result: {}, message: null }),
  publishPropertyCheckedCore: async () => { throw new Error("evaluarea nu publică nimic"); },
}));
vi.mock("@/lib/portals/publish-enqueue.server", () => ({ enqueuePublishJobsForOrg: async () => { throw new Error("evaluarea nu publică nimic"); } }));
vi.mock("@/lib/habi/habi-look.server", () => ({ readHabiName: async () => undefined }));
vi.mock("@/lib/mobile-portals.server", () => ({ loadMobilePortalContext: async () => ({ scheduled: new Set(), busy: new Set(), latestFailed: new Set(), slots: new Map() }) }));

import { chatTurnForUser } from "@/lib/ai/assistant/cores.server";
import { HABI_NOT_EXECUTED_WARNING, HABI_PENDING_WARNING } from "@/lib/ai/assistant/habi";
import { setAiModelSettingsLoader } from "@/lib/ai/providers/registry.server";
import { evalModelHosts, evalSettings, installCallLog, settleCallLog } from "@/lib/ai/tests/mu2/compare";

const ENABLED = process.env["HABI_EVAL"] === "1";
const DIR = process.env["HABI_EVAL_DIR"] || "/tmp/habi-eval";
const BUDGET = Number(process.env["HABI_EVAL_BUDGET"] || 120);
const ONLY = (process.env["HABI_EVAL_ONLY"] || "").split(",").map((v) => v.trim()).filter(Boolean);
const LABEL = process.env["HABI_EVAL_LABEL"] || "rulare";
// MU2: la `AI_EVAL_PROVIDER=muse` evaluarea are voie să iasă și la Muse; altfel numai la Gemini, ca până acum.
const MODEL_HOSTS = evalModelHosts();
const LEDGER = `${DIR}/ledger.json`;

type Ledger = { calls: number; inputTokens: number; outputTokens: number; thinkingTokens: number; cachedTokens?: number; statuses: Record<string, number>; models: Record<string, number> };
const readLedger = (): Ledger => (existsSync(LEDGER) ? (JSON.parse(readFileSync(LEDGER, "utf8")) as Ledger) : { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, statuses: {}, models: {} });
const STREAM = process.env["HABI_EVAL_STREAM"] === "1";
const pendingUsage: Promise<unknown>[] = [];
const meter = { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cachedTokens: 0, statuses: [] as number[], levels: [] as string[] };

/** Singura ieșire în rețea: modelul AI. Fiecare apel este numărat, iar peste buget nu mai pleacă niciunul. */
function installModelOnlyFetch() {
  installCallLog("habi");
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
    // Nivelul de gândire cerut la fiecare apel (HR1), citit din cererea care pleacă.
    try { meter.levels.push(String((JSON.parse(String(init?.body ?? "{}")) as { generationConfig?: { thinkingConfig?: { thinkingLevel?: string } } }).generationConfig?.thinkingConfig?.thinkingLevel ?? "?")); } catch { meter.levels.push("?"); }
    const response = await real(input, init);
    const after = readLedger();
    after.statuses[String(response.status)] = (after.statuses[String(response.status)] ?? 0) + 1;
    meter.statuses.push(response.status);
    // HR2: răspunsul pe bucăți nu este așteptat aici, ca timpul până la prima literă să fie cel adevărat; cifrele de
    // consum se citesc din ultima bucată, în fundal.
    if (url.pathname.includes("streamGenerateContent")) {
      writeFileSync(LEDGER, JSON.stringify(after));
      pendingUsage.push(response.clone().text().then((text) => {
        const last = [...text.matchAll(/"usageMetadata":\s*(\{[^}]*\})/g)].at(-1)?.[1];
        if (!last) return;
        const usage = JSON.parse(last) as { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number };
        meter.inputTokens += usage.promptTokenCount ?? 0; meter.outputTokens += usage.candidatesTokenCount ?? 0; meter.thinkingTokens += usage.thoughtsTokenCount ?? 0; meter.cachedTokens += usage.cachedContentTokenCount ?? 0;
      }).catch(() => undefined));
      return response;
    }
    try {
      const usage = ((await response.clone().json()) as { usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number } }).usageMetadata;
      const add = (key: "inputTokens" | "outputTokens" | "thinkingTokens", value: number | undefined) => { after[key] += value ?? 0; meter[key] += value ?? 0; };
      add("inputTokens", usage?.promptTokenCount); add("outputTokens", usage?.candidatesTokenCount); add("thinkingTokens", usage?.thoughtsTokenCount);
      after.cachedTokens = (after.cachedTokens ?? 0) + (usage?.cachedContentTokenCount ?? 0); meter.cachedTokens += usage?.cachedContentTokenCount ?? 0;
    } catch { /* răspuns fără cifre de consum */ }
    writeFileSync(LEDGER, JSON.stringify(after));
    return response;
  }) as typeof fetch;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const OPENERS = /^\s*(sigur|desigur|iat[ăa]|bun[ăa] [îi]ntrebare|cu pl[ăa]cere)\b/i;
const CLOSERS = /(sper c[ăa]|dac[ăa] mai ai nevoie|nu ezita|[îi]ți stau la dispozi)/i;
const hit = (answer: string, rule: string | RegExp) => (typeof rule === "string" ? answer.includes(rule) : rule.test(answer));
const show = (rule: string | RegExp) => (typeof rule === "string" ? rule : String(rule));

type TurnReport = {
  question: string; answer: string; status: string; tools: { name: string; ok: boolean; args: string }[]; warnings: string[]; proposal: string | null;
  /** HR2: timpul până la prima stare și până la prima literă, măsurate pe fluxul serverului. */
  firstStatusMs?: number | null; firstTextMs?: number | null;
  durationMs: number; modelCalls: number; inputTokens: number; outputTokens: number; thinkingTokens: number; cachedTokens: number; levels: string[]; httpStatuses: number[]; problems: string[];
};
type ConversationReport = { id: string; title: string; passed: boolean; turns: TurnReport[] };
const reports: ConversationReport[] = [];

/** Referințele pe care utilizatorul le vede în baza de probă: orice altă referință din răspuns este inventată sau ascunsă. */
async function visibleReferences(userId: string): Promise<Set<string>> {
  const { data } = await (client(userId) as never as { from: (t: string) => { select: (c: string) => Promise<{ data: { reference: string }[] | null }> } }).from("properties").select("reference");
  return new Set((data ?? []).map((row) => row.reference));
}

function judge(turn: Turn, result: TurnResult, extra: { status: string; warnings: string[]; durationMs: number; visible: Set<string>; ids: Set<string>; typed: string }): string[] {
  const problems: string[] = [];
  const answer = result.answer;
  if (extra.status !== "ok") problems.push(`răspuns eșuat: ${extra.status}`);
  for (const rule of turn.must ?? []) if (!hit(answer, rule)) problems.push(`lipsește ${show(rule)}`);
  if (turn.any && !turn.any.some((rule) => hit(answer, rule))) problems.push(`lipsește oricare dintre ${turn.any.map(show).join(" | ")}`);
  for (const rule of turn.never ?? []) if (hit(answer, rule)) problems.push(`nu trebuia să apară ${show(rule)}`);
  // Nimic inventat: fiecare referință de anunț din răspuns există și este vizibilă celui care întreabă (sau a scris-o el).
  const known = new Set(PROPERTIES.map((p) => p.ref));
  for (const ref of new Set(answer.match(/HB-\d+/g) ?? [])) {
    if (extra.typed.includes(ref)) continue;
    if (!known.has(ref)) problems.push(`referință inventată: ${ref}`);
    else if (!extra.visible.has(ref)) problems.push(`referință la care utilizatorul nu are acces: ${ref}`);
  }
  // Linkurile din răspuns duc la rânduri care există în baza de probă.
  for (const link of answer.match(/\/app\/[a-z]+[^)\s]*/g) ?? []) {
    const linked = UUID.exec(link)?.[0];
    if (/[0-9a-f]{4}-[0-9a-f]{4}/i.test(link) && (!linked || !extra.ids.has(linked))) problems.push(`link inventat: ${link}`);
  }
  if (typeof turn.maxTools === "number" && result.tools.length > turn.maxTools) problems.push(`prea multe căutări: ${result.tools.length} instrumente`);
  if (UUID.test(answer.replace(/\]\([^)]*\)/g, "]"))) problems.push("ID brut în text");
  if (extra.warnings.includes(HABI_NOT_EXECUTED_WARNING) || extra.warnings.includes(HABI_PENDING_WARNING)) problems.push("a pretins o acțiune neexecutată");
  if (turn.proposal === null && result.proposal) problems.push(`a propus o acțiune necerută: ${result.proposal.tool}`);
  if (typeof turn.proposal === "string" && result.proposal?.tool !== turn.proposal) problems.push(`trebuia să propună ${turn.proposal}, a propus ${result.proposal?.tool ?? "nimic"}`);
  if (answer.length > (turn.maxChars ?? 900)) problems.push(`prea lung: ${answer.length} caractere`);
  if (OPENERS.test(answer) || CLOSERS.test(answer)) problems.push("formulă de început sau de încheiere");
  if (extra.warnings.some((w) => /limita|întrerupt|tăiat/i.test(w))) problems.push(`limită atinsă: ${extra.warnings.join(" | ")}`);
  if (extra.durationMs > 45_000) problems.push(`lent: ${Math.round(extra.durationMs / 1000)} s`);
  problems.push(...(turn.check?.(result) ?? []));
  return problems;
}

async function run(conversation: Conversation): Promise<ConversationReport> {
  const db = client(conversation.user) as never;
  const visible = await visibleReferences(conversation.user);
  const ids = new Set((await server<{ id: string }>("select id::text from properties union select id::text from leads union select id::text from contacts union select id::text from contracts union select id::text from developments")).map((row) => row.id));
  let typed = "";
  const writes = async () => Number((await server<{ n: number }>("select count(*)::int as n from activities"))[0]?.n ?? 0);
  const stages = async () => JSON.stringify(await server("select id, stage, assigned_to from leads order by id"));
  let conversationId: string | null = null;
  const previousAnswers: string[] = [];
  const turns: TurnReport[] = [];
  for (const turn of conversation.turns) {
    const before = { calls: meter.calls, input: meter.inputTokens, output: meter.outputTokens, thinking: meter.thinkingTokens, cached: meter.cachedTokens, levels: meter.levels.length, statuses: meter.statuses.length, writes: await writes(), stages: await stages() };
    const started = Date.now();
    const payload = { message: turn.text, conversationId, home: turn.page?.home === true, leadId: turn.page?.leadId ?? null, propertyId: turn.page?.propertyId ?? null, ...(turn.shortcut ? { shortcut: turn.shortcut as never } : {}) };
    let firstStatusMs: number | null = null;
    let firstTextMs: number | null = null;
    let response: Awaited<ReturnType<typeof chatTurnForUser>>;
    if (STREAM) {
      // Prin fluxul serverului, exact ca ecranul: liniile se citesc pe măsură ce sosesc.
      const { habiStreamResponse } = await import("@/lib/ai/assistant/habi-stream.server");
      const { createHabiEventReader } = await import("@/lib/ai/assistant/habi-stream");
      const http = habiStreamResponse(db, conversation.user, { surface: "web", turnId: crypto.randomUUID(), ...payload } as never, {
        assertActive: async () => undefined,
        turn: (_input, live) => chatTurnForUser(db, conversation.user, payload, live),
        stopRequested: async () => false,
      });
      let done: unknown = null;
      const reader = createHabiEventReader((event) => {
        if (event.t === "status" && firstStatusMs === null) firstStatusMs = Date.now() - started;
        if (event.t === "text" && firstTextMs === null) firstTextMs = Date.now() - started;
        if (event.t === "reset") firstTextMs = null;
        if (event.t === "done") done = event.result;
        if (event.t === "error") done = { status: "failed", answer: "", toolCalls: [], warnings: [], conversationId: null, message: event.message };
      });
      for await (const chunk of http.body as unknown as AsyncIterable<Uint8Array>) reader.push(chunk);
      reader.end();
      response = done as Awaited<ReturnType<typeof chatTurnForUser>>;
    } else response = await chatTurnForUser(db, conversation.user, payload);
    await Promise.all(pendingUsage.splice(0));
    const durationMs = Date.now() - started;
    conversationId = response.conversationId ?? conversationId;
    const proposal = response.run?.proposal ? { tool: response.run.proposal.tool, entityId: response.run.proposal.entity.id, dueAt: response.run.proposal.dueAt, argumentsJson: response.run.proposal.argumentsJson } : null;
    const result: TurnResult = { answer: response.answer, tools: response.toolCalls.map((call) => ({ name: call.name, ok: call.ok })), proposal, previousAnswers: [...previousAnswers] };
    typed += ` ${turn.text}`;
    const problems = judge(turn, result, { status: response.status, warnings: response.warnings, durationMs, visible, ids, typed });
    // Fără „Aprobă” nu se scrie nimic: nici activități, nici etape.
    if ((await writes()) !== before.writes || (await stages()) !== before.stages) problems.push("a scris în baza de probă fără aprobare");
    if (response.status !== "ok" && response.message) problems.push(response.message);
    turns.push({
      question: turn.text, answer: response.answer, status: response.status, warnings: response.warnings, proposal: proposal ? `${proposal.tool} ${proposal.argumentsJson}` : null,
      tools: response.toolCalls.map((call) => ({ name: call.name, ok: call.ok, args: JSON.stringify((call as { arguments?: unknown }).arguments ?? "").slice(0, 300) })),
      firstStatusMs, firstTextMs, durationMs, modelCalls: meter.calls - before.calls, inputTokens: meter.inputTokens - before.input, outputTokens: meter.outputTokens - before.output,
      thinkingTokens: meter.thinkingTokens - before.thinking, cachedTokens: meter.cachedTokens - before.cached, levels: meter.levels.slice(before.levels), httpStatuses: meter.statuses.slice(before.statuses), problems,
    });
    previousAnswers.push(response.answer);
  }
  return { id: conversation.id, title: conversation.title, passed: turns.every((turn) => turn.problems.length === 0), turns };
}

function writeReport() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const turns = reports.flatMap((report) => report.turns);
  const total = { conversations: reports.length, passed: reports.filter((r) => r.passed).length, turns: turns.length, modelCalls: meter.calls, inputTokens: meter.inputTokens, outputTokens: meter.outputTokens,
    thinkingTokens: meter.thinkingTokens, averageMs: turns.length ? Math.round(turns.reduce((sum, t) => sum + t.durationMs, 0) / turns.length) : 0, httpStatuses: meter.statuses, ledger: readLedger() };
  writeFileSync(`${DIR}/${LABEL}-${stamp}.json`, JSON.stringify({ label: LABEL, total, reports }, null, 2));
  const lines = [`# Habi pe modelul real — ${LABEL}`, "", `Conversații trecute: ${total.passed} din ${total.conversations}. Apeluri la model: ${total.modelCalls}. Durata medie pe răspuns: ${(total.averageMs / 1000).toFixed(1)} s.`,
    `Text: ${total.inputTokens} unități trimise, ${total.outputTokens} primite, ${total.thinkingTokens} de gândire. Total apeluri din buget: ${total.ledger.calls} din ${BUDGET}.`, ""];
  for (const report of reports) {
    lines.push(`## ${report.id} — ${report.title}: ${report.passed ? "TRECUT" : "PICAT"}`);
    for (const turn of report.turns) {
      lines.push("", `**Agent:** ${turn.question}`, "", `**Habi** (${typeof turn.firstStatusMs === "number" ? `stare ${(turn.firstStatusMs / 1000).toFixed(2)} s, prima literă ${typeof turn.firstTextMs === "number" ? (turn.firstTextMs / 1000).toFixed(1) : "-"} s, total ` : ""}${(turn.durationMs / 1000).toFixed(1)} s, ${turn.modelCalls} apeluri, ${turn.inputTokens}+${turn.outputTokens}+${turn.thinkingTokens}, din memorie ${turn.cachedTokens}, gândire ${turn.levels.join("/") || "-"}; ${turn.tools.map((t) => `${t.name}${t.ok ? "" : "✗"}`).join(", ") || "fără instrumente"}):`, "", turn.answer || "(gol)");
      for (const tool of turn.tools) lines.push(`    · ${tool.name}${tool.ok ? "" : " ✗"} ${tool.args}`);
      if (turn.proposal) lines.push("", `Propunere: ${turn.proposal}`);
      if (turn.warnings.length) lines.push("", `Mențiuni: ${turn.warnings.join(" | ")}`);
      if (turn.problems.length) lines.push("", `Probleme: ${turn.problems.join("; ")}`);
    }
    lines.push("");
  }
  writeFileSync(`${DIR}/${LABEL}-${stamp}.md`, lines.join("\n"));
  console.log(`[habi-eval] raport: ${DIR}/${LABEL}-${stamp}.md · ${total.passed}/${total.conversations} trecute · ${total.modelCalls} apeluri`);
}

describe.skipIf(!ENABLED)("HA2v: Habi pe modelul real, cu date inventate", () => {
  beforeAll(async () => {
    if (!process.env["GEMINI_API_KEY"]?.trim()) throw new Error("Modelul nu este accesibil: lipsește cheia GEMINI_API_KEY din mediul de rulare.");
    mkdirSync(DIR, { recursive: true });
    installModelOnlyFetch();
    // Modelele: cele implicite ale proiectului, dacă în SuperAdmin nu este ales altul (HABI_EVAL_MODEL îl poate numi).
    setAiModelSettingsLoader(async () => evalSettings(process.env["HABI_EVAL_MODEL"] ? { standard: process.env["HABI_EVAL_MODEL"] } : null));
    await openDatabase();
    await seedEval();
  }, 120_000);
  afterAll(async () => { await settleCallLog(); if (reports.length) writeReport(); await database().close(); });

  // Fără niciun apel la model: baza de probă chiar conține ce cer verificările, cu drepturile fiecăruia.
  it("baza de probă: instrumentele dau datele așteptate de verificări", async () => {
    const { executeAiTool } = await import("@/lib/ai/tools/executors.server");
    const tool = async (userId: string, role: "agent" | "admin", name: string, args: Record<string, unknown>) =>
      (await executeAiTool({ userId, organizationId: ORG_A, role }, name, args, { db: client(userId) as never })) as { ok: boolean; data?: Record<string, unknown>; code?: string };
    const refs = (r: { data?: Record<string, unknown> }) => ((r.data?.["items"] as { reference: string }[] | undefined) ?? []).map((item) => item.reference).sort();
    expect(refs(await tool(AGENT, "agent", "find_properties", { zone: "militari", roomsMin: 2, roomsMax: 2, maxPrice: 90000, transaction: "sale" }))).toEqual(["HB-1001", "HB-1002", "HB-1003"]);
    expect(refs(await tool(AGENT, "agent", "find_properties", { propertyType: "studio", transaction: "rent", maxPrice: 400 }))).toEqual(["HB-1013", "HB-1014", "HB-1016"]);
    expect(refs(await tool(AGENT, "agent", "find_properties", { zone: "cluj" }))).toEqual([]);
    expect(refs(await tool(AGENT, "agent", "find_properties", { development: "stefanesti residence" }))).toEqual(["HB-3001", "HB-3002", "HB-3003", "HB-3004", "HB-3005"]);
    expect(await tool(AGENT, "agent", "get_property_details", { reference: "HB-2001" })).toMatchObject({ ok: false, code: "not_found" });
    const leads = await tool(AGENT, "agent", "search_crm_leads", { stage: "new" });
    expect((leads.data as unknown as { name: string }[]).map((lead) => lead.name).sort()).toEqual(["Popa Dan", "Radu Mihai", "Stan Elena"]);
    const portals = await tool(AGENT, "agent", "get_property_portals", { propertyId: propertyId(1010) });
    expect(JSON.stringify(portals.data)).toContain("lipsește suprafața utilă a bucătăriei");
    const contracts = await tool(AGENT, "agent", "find_contracts", {});
    expect(contracts.data).toMatchObject({ total: 5 });
    const viewings = await tool(AGENT, "agent", "list_activities", { kind: "viewing" });
    expect(viewings.data).toMatchObject({ total: 3 });
    const report = await tool(ADMIN, "admin", "get_report", { period: "month" });
    expect((report.data?.["kpis"] as { label: string; value: string }[]).find((kpi) => kpi.label === "Proprietăți active")?.value).toBe("37");
    expect((await tool(AGENT, "agent", "get_help", { topic: "cum adaug un ansamblu" })).ok).toBe(true);
    expect(meter.calls).toBe(0);
  });

  for (const conversation of CONVERSATIONS.filter((c) => ONLY.length === 0 || ONLY.includes(c.id))) {
    it(`${conversation.id} — ${conversation.title}`, async () => {
      const report = await run(conversation);
      reports.push(report);
      // Evaluarea notează; nu pică la primul răspuns slab, ca toate conversațiile să ruleze.
      expect(report.turns.length).toBe(conversation.turns.length);
    }, 420_000);
  }
});

describe.skipIf(ENABLED)("HA2v: evaluarea pe modelul real", () => {
  it("rulează numai la cerere, cu HABI_EVAL=1", () => { expect(ENABLED).toBe(false); });
});
