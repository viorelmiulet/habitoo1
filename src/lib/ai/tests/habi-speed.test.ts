// HR1 — Habi răspunde mai repede. Reguli pure și bucla de pași cu un model simulat: niciun apel real la AI, nicio
// bază de date, numai date inventate.
import { describe, expect, it } from "vitest";

import { runCoordinator } from "../agent/coordinator.server";
import { assistantSuggestions, routeAssistantMessage, type AssistantPage } from "../assistant/assistant";
import { withInterruptedNotice, type ChatConversationMessage } from "../assistant/cores.server";
import {
  HABI_ACTION_TOOLS, HABI_ANALYSIS_TOOLS, HABI_DEADLINE_MS, HABI_INTERRUPTED_AFTER_MS, HABI_INTERRUPTED_MESSAGE, HABI_PRESETS, HABI_READ_TOOLS,
  HABI_THINKING_LEVEL, HABI_THINKING_LIGHT, habiThinkingLevel, resultMayBeIncomplete, withoutEmptyFields,
} from "../assistant/habi";
import { buildAiContext } from "../context/builder";
import { checkAiQuota, checkAiRateLimits } from "../gateway/gateway.server";
import type { AiActor } from "../gateway/types";
import { buildAiSystemPrompt, buildAiUserPrompt } from "../prompts/system";
import { parseGeminiResponse } from "../providers/gemini.parse";
import type { AIProvider, AiGenerateRequest, AiGenerateResult } from "../providers/types";
import type { HabitooMastraTool } from "../tools/mastra.server";
import { AiTracer } from "../tracing/trace";

const actor: AiActor = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", organizationId: "11111111-1111-4111-8111-111111111111", role: "agent" };
const ok = (name: string, args: Record<string, unknown> = {}) => ({ name, ok: true, arguments: JSON.stringify(args) });

describe("HR1: cât gândește modelul se alege după instrumente și rezultate, nu după cuvinte", () => {
  it("alegerea instrumentului și o citire obișnuită: nivel redus", () => {
    expect(habiThinkingLevel([])).toBe(HABI_THINKING_LIGHT);
    expect(habiThinkingLevel([ok("find_properties", { zone: "militari" })])).toBe(HABI_THINKING_LIGHT);
    expect(habiThinkingLevel([ok("find_contracts")])).toBe(HABI_THINKING_LIGHT);
    // Caută, apoi citește detaliul aceluiași fel de date: tot o întrebare obișnuită.
    expect(habiThinkingLevel([ok("find_properties"), ok("get_property_details", { reference: "HB-1" })])).toBe(HABI_THINKING_LIGHT);
    // O căutare repetată cu alt filtru nu este o comparație.
    expect(habiThinkingLevel([ok("find_properties", { zone: "cluj" }), ok("find_properties", { city: "cluj" })])).toBe(HABI_THINKING_LIGHT);
  });

  it("un instrument care a eșuat nu ridică nivelul", () => {
    expect(habiThinkingLevel([{ name: "get_acp", ok: false }, { name: "create_task", ok: false }])).toBe(HABI_THINKING_LIGHT);
  });

  it("analiza unui preț, comparația, mai multe surse și o acțiune propusă: nivel mediu la pasul următor", () => {
    expect(habiThinkingLevel([ok("get_comparables")])).toBe(HABI_THINKING_LEVEL);
    expect(habiThinkingLevel([ok("get_acp")])).toBe(HABI_THINKING_LEVEL);
    expect(habiThinkingLevel([ok("get_property_details", { reference: "HB-1" }), ok("get_property_details", { reference: "HB-2" })])).toBe(HABI_THINKING_LEVEL);
    expect(habiThinkingLevel([ok("find_properties"), ok("search_crm_leads")])).toBe(HABI_THINKING_LEVEL);
    expect(habiThinkingLevel([ok("search_crm_leads"), ok("create_task")])).toBe(HABI_THINKING_LEVEL);
    for (const name of HABI_ACTION_TOOLS) expect(habiThinkingLevel([ok(name)])).toBe(HABI_THINKING_LEVEL);
    for (const name of HABI_ANALYSIS_TOOLS) expect(habiThinkingLevel([ok(name)])).toBe(HABI_THINKING_LEVEL);
  });

  it("regula nu primește mesajul utilizatorului și nicio unealtă nu a dispărut din listă", () => {
    expect(habiThinkingLevel.length).toBe(1);
    expect(HABI_READ_TOOLS).toHaveLength(36); // HP3: plus lista portalurilor activate
    expect(HABI_ACTION_TOOLS).toHaveLength(13); // HP1: plus cele patru acțiuni de portal
    for (const name of HABI_ANALYSIS_TOOLS) expect(HABI_READ_TOOLS as readonly string[]).toContain(name);
    for (const preset of Object.values(HABI_PRESETS)) expect(HABI_READ_TOOLS as readonly string[]).toContain(preset.tool);
  });
});

describe("HR1: tokenii de gândire și cei din memorie sunt citiți separat", () => {
  const payload = (usageMetadata: Record<string, unknown>) => ({ candidates: [{ content: { parts: [{ text: "gata" }] }, finishReason: "STOP" }], usageMetadata });
  it("Gemini îi raportează separat de răspuns", () => {
    expect(parseGeminiResponse(payload({ promptTokenCount: 8000, candidatesTokenCount: 120, thoughtsTokenCount: 310, cachedContentTokenCount: 7000 })))
      .toMatchObject({ inputTokens: 8000, outputTokens: 120, thinkingTokens: 310, cachedTokens: 7000 });
  });
  it("lipsa lor rămâne necunoscută, nu zero", () => {
    expect(parseGeminiResponse(payload({ promptTokenCount: 10, candidatesTokenCount: 2 }))).toMatchObject({ thinkingTokens: null, cachedTokens: null });
  });
});

// ---------------------------------------------------------------- bucla de pași, cu model simulat
type Step = Partial<AiGenerateResult>;
function provider(steps: Step[]) {
  const seen: AiGenerateRequest[] = [];
  const model: AIProvider = {
    id: "simulat", model: "simulat-1", supportsTools: true,
    generate: async (request) => {
      seen.push({ ...request, messages: request.messages.map((message) => ({ ...message })) });
      return { text: "", toolCalls: [], inputTokens: 10, outputTokens: 5, ...(steps[Math.min(seen.length - 1, steps.length - 1)] as Step) };
    },
  };
  return { model, seen };
}
const call = (name: string, id: string, args: Record<string, unknown> = {}) => ({ name, arguments: args, id });
const declarations = ["find_properties", "search_crm_leads", "find_contracts", "create_task"].map((name) => ({ name, description: name, parameters: { type: "object", properties: {} } }));

/** Instrumente simulate care notează când pornesc și când se termină. */
function timedTools(log: string[], delays: Record<string, number>) {
  const tool = (name: string): HabitooMastraTool => ({
    id: name,
    execute: async () => {
      log.push(`start ${name}`);
      await new Promise((resolve) => setTimeout(resolve, delays[name] ?? 1));
      log.push(`end ${name}`);
      return { ok: true, capability: "read:properties", data: { from: name }, summary: `rezultat ${name}`, sources: [] } as never;
    },
  });
  return Object.fromEntries(declarations.map((d) => [d.name, tool(d.name)]));
}
const base = (model: AIProvider, tools: Record<string, HabitooMastraTool>, tracer = new AiTracer("trace-x", { organizationId: actor.organizationId, userId: actor.userId })) =>
  ({ actor, provider: model, system: "reguli", messages: [{ role: "user" as const, content: "întrebare" }], declarations, tracer, tools });
const resultsOf = (request: AiGenerateRequest | undefined) => (request?.messages ?? []).filter((m) => m.role === "tool_result").map((m) => (m.role === "tool_result" ? m.toolName : ""));

describe("HR1: citirile cerute în același răspuns rulează în paralel", () => {
  it("pornesc deodată, iar rezultatele ajung la model în ordinea cerută", async () => {
    const log: string[] = [];
    const { model, seen } = provider([
      { toolCalls: [call("find_properties", "a"), call("search_crm_leads", "b"), call("find_contracts", "c")] },
      { text: "gata" },
    ]);
    // Primul cerut este cel mai lent: dacă ar conta ordinea terminării, ar ajunge ultimul.
    const result = await runCoordinator({ ...base(model, timedTools(log, { find_properties: 40, search_crm_leads: 5, find_contracts: 15 })), parallelReads: 4 });
    expect(log.slice(0, 3)).toEqual(["start find_properties", "start search_crm_leads", "start find_contracts"]);
    expect(log.slice(3)).toEqual(["end search_crm_leads", "end find_contracts", "end find_properties"]);
    expect(resultsOf(seen[1])).toEqual(["find_properties", "search_crm_leads", "find_contracts"]);
    expect(result.toolCalls.map((item) => item.name)).toEqual(["find_properties", "search_crm_leads", "find_contracts"]);
    expect(result.answer).toBe("gata");
  });

  it("nu rulează mai multe deodată decât lățimea cerută, iar fără ea rămân pe rând", async () => {
    const two: string[] = [];
    const calls = [call("find_properties", "a"), call("search_crm_leads", "b"), call("find_contracts", "c")];
    await runCoordinator({ ...base(provider([{ toolCalls: calls }, { text: "gata" }]).model, timedTools(two, {})), parallelReads: 2 });
    expect(two.slice(0, 2)).toEqual(["start find_properties", "start search_crm_leads"]);
    expect(two.indexOf("start find_contracts")).toBeGreaterThan(two.findIndex((line) => line.startsWith("end ")));
    const one: string[] = [];
    await runCoordinator(base(provider([{ toolCalls: calls }, { text: "gata" }]).model, timedTools(one, {})));
    expect(one).toEqual(["start find_properties", "end find_properties", "start search_crm_leads", "end search_crm_leads", "start find_contracts", "end find_contracts"]);
  });

  it("limita totală de instrumente se păstrează: peste ea nu mai pornește niciunul", async () => {
    const log: string[] = [];
    const { model } = provider([{ toolCalls: [call("find_properties", "a"), call("search_crm_leads", "b"), call("find_contracts", "c")] }, { text: "gata" }]);
    const result = await runCoordinator({ ...base(model, timedTools(log, {})), parallelReads: 4, maxToolCalls: 2 });
    expect(result.toolCalls.map((item) => item.name)).toEqual(["find_properties", "search_crm_leads"]);
    expect(log).not.toContain("start find_contracts");
    expect(result.warnings).toContain("Am oprit căutările suplimentare pentru a limita costul.");
  });

  it("acțiunile rămân pe rând, după citiri", async () => {
    const log: string[] = [];
    const { model } = provider([{ toolCalls: [call("create_task", "a"), call("find_properties", "b"), call("search_crm_leads", "c")] }, { text: "gata" }]);
    const result = await runCoordinator({ ...base(model, timedTools(log, { find_properties: 10, search_crm_leads: 10 })), actor: { ...actor, role: "admin" }, parallelReads: 4 });
    expect(log.indexOf("start create_task")).toBeGreaterThan(log.indexOf("end find_properties"));
    expect(log.indexOf("start create_task")).toBeGreaterThan(log.indexOf("end search_crm_leads"));
    // Ordinea din conversația cu modelul rămâne cea cerută.
    expect(result.toolCalls.map((item) => item.name)).toEqual(["create_task", "find_properties", "search_crm_leads"]);
  });
});

describe("HR1: nivelul de gândire pe pași și trasarea", () => {
  it("redus la alegerea instrumentului, mediu la pasul final al unei întrebări cu mai multe surse; totul apare în trasare", async () => {
    const tracer = new AiTracer("trace-y", { organizationId: actor.organizationId, userId: actor.userId });
    const { model, seen } = provider([
      { toolCalls: [call("find_properties", "a"), call("search_crm_leads", "b")], thinkingTokens: 40, cachedTokens: 0, inputTokens: 9000, outputTokens: 30 },
      { text: "gata", thinkingTokens: 300, cachedTokens: 8500, inputTokens: 9800, outputTokens: 200 },
    ]);
    const result = await runCoordinator({ ...base(model, timedTools([], {}), tracer), parallelReads: 4, thinkingFor: habiThinkingLevel });
    expect(seen.map((request) => request.thinkingLevel)).toEqual([HABI_THINKING_LIGHT, HABI_THINKING_LEVEL]);
    expect(result).toMatchObject({ modelCalls: 2, thinkingTokens: 340, cachedTokens: 8500 });
    const models = tracer.list().filter((event) => event.kind === "model");
    expect(models.map((event) => event.details)).toEqual([
      { step: 0, toolCalls: 2, thinkingLevel: "low", unitsIn: 9000, unitsOut: 30, unitsThinking: 40, unitsCached: 0 },
      { step: 1, toolCalls: 0, thinkingLevel: "medium", unitsIn: 9800, unitsOut: 200, unitsThinking: 300, unitsCached: 8500 },
    ]);
  });

  it("o întrebare obișnuită rămâne la nivel redus până la capăt", async () => {
    const { model, seen } = provider([{ toolCalls: [call("find_contracts", "a")] }, { text: "Ai două contracte nesemnate." }]);
    await runCoordinator({ ...base(model, timedTools([], {})), thinkingFor: habiThinkingLevel });
    expect(seen.map((request) => request.thinkingLevel)).toEqual([HABI_THINKING_LIGHT, HABI_THINKING_LIGHT]);
  });

  it("un răspuns dat fără niciun instrument este cerut din nou la nivelul pasului final; după o citire, nu", async () => {
    const direct = provider([{ text: "prima formulare" }, { text: "Mă ocup doar de agenție și de Habitoo." }]);
    const result = await runCoordinator({ ...base(direct.model, timedTools([], {})), thinkingFor: habiThinkingLevel, toollessLevel: HABI_THINKING_LEVEL });
    expect(direct.seen.map((request) => request.thinkingLevel)).toEqual([HABI_THINKING_LIGHT, HABI_THINKING_LEVEL]);
    expect(result).toMatchObject({ answer: "Mă ocup doar de agenție și de Habitoo.", modelCalls: 2 });
    const read = provider([{ toolCalls: [call("find_contracts", "a")] }, { text: "Ai două contracte." }]);
    await runCoordinator({ ...base(read.model, timedTools([], {})), thinkingFor: habiThinkingLevel, toollessLevel: HABI_THINKING_LEVEL });
    expect(read.seen).toHaveLength(2);
  });

  it("o listă oprită la limita ei poate fi incompletă: pasul următor gândește la nivelul mediu", () => {
    const list = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Client Inventat ${i}` }));
    expect(resultMayBeIncomplete({ leads: list(10) })).toBe(true);
    expect(resultMayBeIncomplete({ leads: list(9) })).toBe(false);
    expect(resultMayBeIncomplete(list(5), JSON.stringify({ limit: 5 }))).toBe(true);
    expect(resultMayBeIncomplete({ total: 30, shown: 10, items: list(10) })).toBe(true);
    expect(resultMayBeIncomplete({ total: 3, shown: 3, items: list(3) })).toBe(false);
    expect(resultMayBeIncomplete({ reference: "HB-1" })).toBe(false);
    expect(habiThinkingLevel([{ name: "get_crm_priorities", ok: true, arguments: "{}", data: { leads: list(10) } }])).toBe(HABI_THINKING_LEVEL);
    expect(habiThinkingLevel([{ name: "get_crm_priorities", ok: true, arguments: "{}", data: { leads: list(4) } }])).toBe(HABI_THINKING_LIGHT);
  });

  it("cu datele citite deja, modelul este chemat o singură dată și nu poate cere instrumente", async () => {
    const { model, seen } = provider([{ text: "Ai trei lead-uri fără revenire." }]);
    const result = await runCoordinator({ ...base(model, timedTools([], {})), answerOnly: true, thinkingFor: () => HABI_THINKING_LIGHT });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ toolChoice: "none", thinkingLevel: HABI_THINKING_LIGHT });
    // Declarațiile rămân în cerere: partea neschimbată este aceeași ca la orice întrebare.
    expect(seen[0]?.tools.map((tool) => tool.name)).toEqual(declarations.map((d) => d.name));
    expect(result).toMatchObject({ answer: "Ai trei lead-uri fără revenire.", modelCalls: 1, toolCalls: [] });
  });
});

describe("HR1: partea neschimbată a cererii stă la început", () => {
  const tools = declarations;
  it("instrucțiunile sunt identice de la o întrebare la alta și nu conțin data sau cererea", () => {
    const system = buildAiSystemPrompt(tools, ["Proprietăți: cum adaug o proprietate"]);
    expect(buildAiSystemPrompt(tools, ["Proprietăți: cum adaug o proprietate"])).toBe(system);
    expect(system).not.toMatch(/20\d\d/);
    expect(system).not.toContain("USER REQUEST");
  });

  it("data, pagina, datele citite și cererea vin după, în mesajul utilizatorului", () => {
    const at = (now: string, question: string) =>
      buildAiUserPrompt(buildAiContext({ organizationName: "Agenția Inventată", now }), question, undefined, { kind: "home" }, { tool: "get_crm_priorities", data: { leads: [{ name: "Client Inventat" }] } });
    const monday = at("2026-12-28T08:00:00.000Z", "Care sunt lead-urile mele prioritare azi?");
    const tuesday = at("2026-12-29T09:30:00.000Z", "Care sunt lead-urile mele prioritare azi?");
    expect(monday).not.toBe(tuesday);
    expect(monday).toContain("28 decembrie 2026");
    expect(monday).toContain("DATE CITITE PENTRU ACEASTA INTREBARE");
    expect(monday).toContain("Client Inventat");
    // Datele citite stau înaintea cererii: ce urmează după „USER REQUEST” este numai cererea.
    expect(monday.indexOf("Client Inventat")).toBeLessThan(monday.indexOf("# USER REQUEST"));
    expect(monday.slice(monday.indexOf("# USER REQUEST"))).not.toContain("Client Inventat");
  });
});

describe("HR1: rezultatele instrumentelor nu trimit câmpuri goale", () => {
  it("dispar `null` și textul gol; rămân zero, `false` și listele goale", () => {
    expect(withoutEmptyFields({ total: 0, items: [], reference: "HB-1", price: null, heating: "", exclusive: false, lead: { name: "Client Inventat", requestId: null }, list: [{ a: 1, b: null }] }))
      .toEqual({ total: 0, items: [], reference: "HB-1", exclusive: false, lead: { name: "Client Inventat" }, list: [{ a: 1 }] });
    expect(withoutEmptyFields([null, "x"])).toEqual([null, "x"]);
  });
});

describe("HR1: limitele de consum rămân „fail closed”, verificate deodată", () => {
  const usage = { from: () => ({ select: () => ({ eq: () => ({ gte: async () => ({ data: [], error: null }) }) }) }) };
  it("toate cele trei limite sunt întrebate, în paralel", async () => {
    const buckets: string[] = [];
    let open = 0, most = 0;
    const admin = { rpc: async (_fn: string, args: { _bucket: string }) => { buckets.push(args._bucket); open += 1; most = Math.max(most, open); await new Promise((r) => setTimeout(r, 5)); open -= 1; return { data: true, error: null }; } };
    expect(await checkAiRateLimits(admin, actor, "chat")).toBe(true);
    expect(buckets).toHaveLength(3);
    expect(most).toBe(3);
  });
  it("un singur refuz, o eroare sau o excepție la oricare dintre ele refuză cererea", async () => {
    const denyAt = (index: number, answer: () => Promise<{ data: unknown; error: { message: string } | null }>) => {
      let n = 0;
      return { rpc: async () => (n++ === index ? answer() : { data: true, error: null }) };
    };
    for (const index of [0, 1, 2]) {
      expect(await checkAiRateLimits(denyAt(index, async () => ({ data: false, error: null })), actor, "chat")).toBe(false);
      expect(await checkAiRateLimits(denyAt(index, async () => ({ data: null, error: { message: "bază oprită" } })), actor, "chat")).toBe(false);
      expect(await checkAiRateLimits(denyAt(index, async () => { throw new Error("rețea"); }), actor, "chat")).toBe(false);
    }
  });
  it("o agenție necunoscută este refuzată înainte de orice", async () => {
    const admin = { rpc: async () => ({ data: true, error: null }), ...usage };
    const decision = await checkAiQuota(admin as never, { ...actor, organizationId: "" }, "chat").catch(() => ({ allowed: false as const }));
    expect(decision.allowed).toBe(false);
  });
});

describe("HR1: butoanele de sugestii aleg calea, nu textul", () => {
  const page = (kind: AssistantPage["kind"]): AssistantPage => ({ kind, propertyId: null, leadId: null, contactId: null });
  it("butoanele cu răspuns previzibil poartă citirea lor", () => {
    const home = assistantSuggestions(page("home"));
    expect(home.find((item) => item.label === "Ce am de făcut azi?")?.route).toEqual({ kind: "daily" });
    expect(home.find((item) => item.label === "Lead-uri fără revenire")?.route).toEqual({ kind: "chat", preset: "no_followup" });
    expect(assistantSuggestions(page("other")).find((item) => item.label === "Prioritățile mele")?.route).toEqual({ kind: "chat", preset: "priorities" });
    expect(assistantSuggestions(page("other")).find((item) => item.label === "Clienții mei activi")?.route).toEqual({ kind: "chat" });
  });
  it("același text scris de mână merge pe calea obișnuită", () => {
    expect(routeAssistantMessage("Care sunt lead-urile mele prioritare azi?", page("other"))).toEqual({ kind: "chat" });
    expect(routeAssistantMessage("Ce lead-uri nu au primit follow-up?", page("home"))).toEqual({ kind: "chat" });
  });
});

describe("HR1: o întrebare salvată nu rămâne fără nimic după ea", () => {
  const now = new Date("2026-12-30T08:00:00.000Z");
  const message = (role: "user" | "assistant", secondsAgo: number, id: string = role): ChatConversationMessage =>
    ({ id, role, content: role === "user" ? "întrebare inventată" : "răspuns inventat", createdAt: new Date(now.getTime() - secondsAgo * 1000).toISOString(), sources: [] });
  it("întrebarea rămasă ultima peste bugetul de timp apare cu o eroare vizibilă", () => {
    const shown = withInterruptedNotice([message("user", 4000, "q1"), message("assistant", 3990), message("user", 3600, "q2")], now);
    expect(shown).toHaveLength(4);
    expect(shown.at(-1)).toMatchObject({ id: "intrerupt-q2", role: "assistant", content: HABI_INTERRUPTED_MESSAGE });
  });
  it("o întrebare la care încă se lucrează și una cu răspuns nu primesc nimic", () => {
    expect(HABI_INTERRUPTED_AFTER_MS).toBeGreaterThan(HABI_DEADLINE_MS);
    const working = [message("user", 20)];
    expect(withInterruptedNotice(working, now)).toBe(working);
    const answered = [message("user", 4000), message("assistant", 3990)];
    expect(withInterruptedNotice(answered, now)).toBe(answered);
    expect(withInterruptedNotice([], now)).toEqual([]);
  });
});
