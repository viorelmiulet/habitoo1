/** MU1 — Muse (Meta Model API) ca furnizor de text, cu contractele rămase pe Gemini. Fără apeluri reale: `fetch` este simulat. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  resolveAiProvider, resolveContractAiProvider, setAiModelSettingsLoader, invalidateAiModelSettingsCache,
} from "../providers/registry.server";
import { shouldUseAiFallback, withAiProviderFallback } from "../providers/fallback.server";
import { setMuseHealthStore, type MuseHealth, type MuseHealthStore } from "../providers/muse-health.server";
import { createMuseProvider, museRequestBody, parseMuseResponse, toMuseMessages, MUSE_BASE_URL, MUSE_REASONING_HEADROOM } from "../providers/muse.server";
import { createMuseStream } from "../providers/muse.stream";
import { toGeminiContents } from "../providers/gemini.server";
import { runMuseModelTest } from "../providers/model-test.server";
import { MUSE_PAUSE_MS, museHealthText, museRefusalReason, MUSE_DEFAULT_MODEL, MUSE_NO_KEY, museModelProblem, museNeedsTest, normalizeAiTextProvider, textProviderChange } from "../providers/models";
import { CONTRACT_AI_CAPABILITIES, contractDataReason, conversationUsedContracts, isContractAiPath, isContractTool } from "../providers/contract-rule";
import { AiProviderError, AiProviderRefusedError, AiProviderRerouteError, type AiGenerateRequest, type AiProviderMessage } from "../providers/types";
import { AI_TOOLS } from "../tools/registry";

const META_KEY = "meta-fixture-key";
const TOOL = { name: "find_properties", description: "Caută proprietăți", parameters: { type: "object", properties: { query: { type: "string" } } } };
const request: AiGenerateRequest = { system: "Reguli.", messages: [{ role: "user", content: "salut" }], tools: [] };
const museOk = (text: string, extra: Record<string, unknown> = {}) =>
  Response.json({ choices: [{ message: { role: "assistant", content: text, ...extra }, finish_reason: "stop" }], usage: { prompt_tokens: 20, completion_tokens: 9, completion_tokens_details: { reasoning_tokens: 4 }, prompt_tokens_details: { cached_tokens: 6 } } });
const geminiOk = (text: string) => Response.json({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2 } });
const isMeta = (url: unknown) => String(url).startsWith(MUSE_BASE_URL);

/** `fetch` simulat: răspunsuri pe furnizor și lista adreselor chemate. */
function stubFetch(answer: { muse?: () => Response; gemini?: () => Response }) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return isMeta(url) ? (answer.muse ?? (() => museOk("de la Muse")))() : (answer.gemini ?? (() => geminiOk("de la Gemini")))();
  }));
  return { calls, muse: () => calls.filter((c) => isMeta(c.url)).length, gemini: () => calls.filter((c) => !isMeta(c.url)).length };
}
/** MU3 — evidența refuzurilor ținută în memorie, cu aceeași regulă ca funcțiile din bază; nimic nu ajunge la baza reală. */
function memoryHealth(broken = false) {
  let h: MuseHealth = { refusals: 0, pausedUntil: null, lastStatus: null, lastRefusedAt: null };
  const calls = { read: 0, refusal: 0, success: 0 };
  const store: MuseHealthStore = {
    async read() { calls.read++; if (broken) throw new Error("bază indisponibilă"); return { ...h }; },
    async refusal(status) {
      calls.refusal++;
      if (broken) throw new Error("bază indisponibilă");
      const now = Date.now();
      const refusals = h.refusals + 1;
      h = { refusals, lastStatus: status, lastRefusedAt: now, pausedUntil: refusals >= 3 ? (h.pausedUntil && h.pausedUntil > now ? h.pausedUntil : now + MUSE_PAUSE_MS) : h.pausedUntil };
      return { ...h };
    },
    async success() { calls.success++; if (broken) throw new Error("bază indisponibilă"); h = { ...h, refusals: 0, pausedUntil: null }; },
  };
  return { calls, store, state: () => h };
}
let health = memoryHealth();
const museOn = (model: string | null = null) => setAiModelSettingsLoader(async () => ({ textProvider: "muse", museModel: model }));

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "g-fixture");
  vi.stubEnv("MISTRAL_API_KEY", "");
  vi.stubEnv("META_MODEL_API_KEY", META_KEY);
  setAiModelSettingsLoader(async () => null);
  health = memoryHealth();
  setMuseHealthStore(health.store);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  setAiModelSettingsLoader(null);
  setMuseHealthStore(memoryHealth().store);
});

describe("cererea către Muse", () => {
  it("trimite instrumentele fără tool_choice și niciun parametru nesuportat", () => {
    const body = museRequestBody(MUSE_DEFAULT_MODEL, { ...request, tools: [TOOL], maxOutputTokens: 500 });
    expect(body["model"]).toBe("muse-spark-1.3");
    expect(body["tools"]).toEqual([{ type: "function", function: TOOL }]);
    expect(body["reasoning_effort"]).toBe("low");
    expect(body["max_completion_tokens"]).toBe(500 + MUSE_REASONING_HEADROOM);
    for (const key of ["tool_choice", "temperature", "top_p", "stop", "n", "logprobs", "logit_bias", "presence_penalty", "frequency_penalty", "max_tokens", "stream"]) expect(body).not.toHaveProperty(key);
    expect((body["messages"] as { role: string }[])[0]).toEqual({ role: "developer", content: "Reguli." });
  });
  it("„fără instrumente” înseamnă cerere fără tools; nivelul de gândire cerut se respectă", () => {
    const body = museRequestBody(MUSE_DEFAULT_MODEL, { ...request, tools: [TOOL], toolChoice: "none", thinkingLevel: "medium" });
    expect(body).not.toHaveProperty("tools");
    expect(body["reasoning_effort"]).toBe("medium");
  });
  it("răspuns structurat: schema ajunge în response_format", () => {
    const schema = { type: "object", properties: { rooms: { type: "integer" } }, required: ["rooms"] };
    const body = museRequestBody(MUSE_DEFAULT_MODEL, { ...request, responseSchema: { name: "fapte", schema } });
    expect(body["response_format"]).toEqual({ type: "json_schema", json_schema: { name: "fapte", schema } });
    expect(parseMuseResponse({ choices: [{ message: { content: '{"rooms":3}' }, finish_reason: "stop" }] }).text).toBe('{"rooms":3}');
  });
  it("imaginea și PDF-ul merg în cerere, cu detaliul cerut", () => {
    const messages: AiProviderMessage[] = [{ role: "user", content: "Ce vezi?", attachments: [{ mimeType: "image/jpeg", base64: "AAAA" }, { mimeType: "application/pdf", base64: "BBBB" }] }];
    const content = (toMuseMessages("s", messages, "high")[1] as { content: unknown[] }).content;
    expect(content).toEqual([
      { type: "text", text: "Ce vezi?" },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA", detail: "high" } },
      { type: "file", file: { file_data: "data:application/pdf;base64,BBBB", filename: "document.pdf" } },
    ]);
    expect(() => toMuseMessages("s", [{ role: "user", content: "x", attachments: [{ mimeType: "audio/wav", base64: "CC" }] }])).toThrow(AiProviderError);
  });
  it("apelurile în paralel stau într-un mesaj, fiecare cu rezultatul lui; semnătura Gemini nu se trimite", () => {
    const messages: AiProviderMessage[] = [
      { role: "user", content: "caută" },
      { role: "assistant_tool_call", toolName: "find_properties", arguments: { query: "a" }, signature: "SEMNATURA-GEMINI", callId: "c1" },
      { role: "assistant_tool_call", toolName: "find_leads", arguments: {}, sameTurn: true, callId: "c2" },
      { role: "tool_result", toolName: "find_leads", content: "[]", callId: "c2" },
      { role: "tool_result", toolName: "find_properties", content: "[1]", callId: "c1" },
      { role: "assistant", content: "Gata.", rawContent: [{ thoughtSignature: "SEMNATURA-GEMINI" }] },
    ];
    const out = toMuseMessages("s", messages);
    expect(JSON.stringify(out)).not.toContain("SEMNATURA-GEMINI");
    expect((out[2] as { tool_calls: { id: string }[] }).tool_calls.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(out.slice(3, 5)).toEqual([{ role: "tool", tool_call_id: "c2", content: "[]" }, { role: "tool", tool_call_id: "c1", content: "[1]" }]);
    // Invers: apelurile făcute de Muse, fără semnătură, se traduc pentru Gemini fără eroare și fără semnătură inventată.
    const gemini = toGeminiContents(messages.map((m) => (m.role === "assistant_tool_call" ? { ...m, signature: null } : m)));
    expect(JSON.stringify(gemini)).not.toContain("thoughtSignature");
  });
});

describe("răspunsul de la Muse", () => {
  it("citește textul, apelurile de instrumente și consumul, cu gândirea separat", () => {
    const r = parseMuseResponse({
      choices: [{ message: { content: "", tool_calls: [{ id: "call_1", type: "function", function: { name: "find_properties", arguments: '{"query":"Cluj"}' } }] }, finish_reason: "tool_calls" }],
      usage: { prompt_tokens: 100, completion_tokens: 30, completion_tokens_details: { reasoning_tokens: 12 }, prompt_tokens_details: { cached_tokens: 40 } },
    });
    expect(r.toolCalls).toEqual([{ name: "find_properties", arguments: { query: "Cluj" }, id: "call_1" }]);
    expect(r).toMatchObject({ inputTokens: 100, outputTokens: 18, thinkingTokens: 12, cachedTokens: 40 });
    expect(JSON.stringify(r)).not.toContain("signature");
    expect(parseMuseResponse({ choices: [{ message: { content: "jumătate" }, finish_reason: "length" }] }).truncated).toBe(true);
    expect(() => parseMuseResponse({ choices: [{ message: { content: "" }, finish_reason: "stop" }] })).toThrow(AiProviderError);
    expect(() => parseMuseResponse({ choices: [{ message: { tool_calls: [{ function: { name: "x", arguments: "{rupt" } }] } }] })).toThrow("Apel AI invalid.");
  });
  it("scriere treptată: textul vine pe bucăți, apelurile se adună după index, consumul din ultima bucată", () => {
    const seen: string[] = [];
    const stream = createMuseStream((d) => seen.push(d));
    const sse = [
      { choices: [{ delta: { role: "assistant", content: "Bu" } }] }, { choices: [{ delta: { content: "nă!" } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_9", function: { name: "find_leads", arguments: '{"sta' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'ge":"new"}' } }] }, finish_reason: "tool_calls" }] },
      { choices: [], usage: { prompt_tokens: 7, completion_tokens: 5 } },
    ].map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
    const bytes = new TextEncoder().encode(sse);
    // Bucăți tăiate oriunde, inclusiv în mijlocul unei litere cu diacritice.
    for (let i = 0; i < bytes.length; i += 7) stream.push(bytes.slice(i, i + 7));
    const r = parseMuseResponse(stream.finish());
    expect(seen.join("")).toBe("Bună!");
    expect(r.text).toBe("Bună!");
    expect(r.toolCalls).toEqual([{ name: "find_leads", arguments: { stage: "new" }, id: "call_9" }]);
    expect(r).toMatchObject({ inputTokens: 7, outputTokens: 5 });
  });
  it("o eroare venită în mijlocul scrierii este trecătoare", () => {
    const stream = createMuseStream(() => {});
    expect(() => stream.push(new TextEncoder().encode('data: {"type":"error","code":"server_shutting_down","message":"x"}\n\n'))).toThrow(AiProviderError);
    try { createMuseStream(() => {}).push(new TextEncoder().encode('data: {"error":{"code":"rate_limit_exceeded"}}\n\n')); } catch (e) { expect(e).toMatchObject({ status: 429, retryable: true }); }
  });
});

describe("apelul și erorile", () => {
  it("cheia merge doar în antet; cere scriere treptată cu consum; nu apare în jurnal sau în erori", async () => {
    const sse = `data: ${JSON.stringify({ choices: [{ delta: { content: "OK" }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`;
    const net = stubFetch({ muse: () => new Response(sse, { headers: { "Content-Type": "text/event-stream" } }) });
    const seen: string[] = [];
    const r = await createMuseProvider(META_KEY).generate({ ...request, onText: (d) => seen.push(d) });
    expect(r.text).toBe("OK");
    expect(seen).toEqual(["OK"]);
    const call = net.calls[0]!;
    expect(call.url).toBe("https://api.meta.ai/v1/chat/completions");
    expect((call.init.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${META_KEY}`);
    expect(String(call.init.body)).not.toContain(META_KEY);
    expect(JSON.parse(String(call.init.body))).toMatchObject({ stream: true, stream_options: { include_usage: true } });
  });
  it("clasifică erorile: 429 și 5xx trecătoare, 400/401/402/404 nu; din corp rămân doar tipul și codul", async () => {
    const log = vi.mocked(console.error);
    for (const [status, retryable] of [[429, true], [500, true], [504, true], [400, false], [401, false], [402, false], [404, false]] as const) {
      stubFetch({ muse: () => Response.json({ error: { message: `text secret din cerere ${META_KEY}`, type: "invalid_request_error", code: "model_not_found" } }, { status }) });
      await expect(createMuseProvider(META_KEY).generate(request)).rejects.toMatchObject({ status, retryable });
    }
    const logged = log.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).toContain("invalid_request_error model_not_found");
    expect(logged).not.toContain("text secret");
    expect(logged).not.toContain(META_KEY);
  });
  it("503 se reia o singură dată; limita de timp devine 504 trecător", async () => {
    let n = 0;
    const net = stubFetch({ muse: () => (n++ === 0 ? new Response("", { status: 503 }) : museOk("a doua oară")) });
    expect((await createMuseProvider(META_KEY, MUSE_DEFAULT_MODEL, { retryDelayMs: 0 }).generate(request)).text).toBe("a doua oară");
    expect(net.muse()).toBe(2);
    vi.stubGlobal("fetch", vi.fn(async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); }));
    await expect(createMuseProvider(META_KEY).generate(request)).rejects.toMatchObject({ status: 504, retryable: true });
  });
  it("un model „contributor” este refuzat la salvare, la test și la apel, fără nicio cerere", async () => {
    const net = stubFetch({});
    for (const model of ["muse-spark-1.3-contributor", "muse-spark-1.2-Contributor", "muse-wonder-1.0", "llama-4"]) {
      expect(museModelProblem(model)).toBeTruthy();
      await expect(createMuseProvider(META_KEY, model).generate(request)).rejects.toBeInstanceOf(AiProviderError);
      expect((await runMuseModelTest(model)).ok).toBe(false);
      expect(() => textProviderChange({ textProvider: "gemini", museModel: model }, null, true)).toThrow();
    }
    expect(museModelProblem("muse-spark-1.3-contributor")).toContain("Contributor");
    for (const ok of ["muse-spark-1.3", "muse-spark-1.2", "muse-ember-1.1"]) expect(museModelProblem(ok)).toBeNull();
    expect(net.calls).toHaveLength(0);
    expect(readFileSync("drizzle/migrations/0466_mu1_text_provider.sql", "utf8")).toContain("muse_model !~* 'contributor'");
  });
  it("Muse nu se poate porni fără cheie și fără test reușit pentru modelul ales", async () => {
    expect(() => textProviderChange({ textProvider: "muse" }, null, false)).toThrow(MUSE_NO_KEY);
    expect(() => textProviderChange({ textProvider: "muse" }, { muse_tested_model: null }, true)).toThrow(museNeedsTest("muse-spark-1.3"));
    expect(() => textProviderChange({ textProvider: "muse", museModel: "muse-spark-1.2" }, { muse_tested_model: "muse-spark-1.3" }, true)).toThrow(museNeedsTest("muse-spark-1.2"));
    expect(textProviderChange({ textProvider: "muse" }, { muse_tested_model: "muse-spark-1.3" }, true)).toEqual({ values: { text_provider: "muse", muse_model: null }, changed: true });
    // Salvarea veche, fără câmpurile noi, nu schimbă nimic.
    expect(textProviderChange({}, { text_provider: "muse", muse_model: null, muse_tested_model: "muse-spark-1.3" }, true)).toEqual({ values: { text_provider: "muse", muse_model: null }, changed: false });
    expect(textProviderChange({}, null, false)).toEqual({ values: { text_provider: "gemini", muse_model: null }, changed: false });
    vi.stubEnv("META_MODEL_API_KEY", "");
    const noKey = await runMuseModelTest("");
    expect(noKey).toMatchObject({ ok: false, model: "muse-spark-1.3" });
    expect(noKey.message).not.toContain(META_KEY);
    expect(normalizeAiTextProvider({ textProvider: "altceva" }).textProvider).toBe("gemini");
  });
});

describe("alegerea furnizorului", () => {
  it("cu Muse oprit sau fără cheie, totul merge exact ca înainte", async () => {
    const net = stubFetch({});
    const off = resolveAiProvider("standard")!;
    expect((await off.generate(request)).text).toBe("de la Gemini");
    expect([off.id, off.model, off.fallback?.id, off.fallback?.model]).toEqual(["gemini", "gemini-3.5-flash", "gemini", "gemini-3.5-flash-lite"]);
    expect(net.muse()).toBe(0);
    vi.stubEnv("META_MODEL_API_KEY", "");
    museOn();
    invalidateAiModelSettingsCache();
    const noKey = resolveAiProvider("fast")!;
    const before = resolveContractAiProvider("fast")!;
    expect([noKey.id, noKey.model, noKey.fallback?.id]).toEqual([before.id, before.model, before.fallback?.id]);
    await noKey.generate(request);
    expect(net.muse()).toBe(0);
  });
  it("cu Muse pornit, textul merge la Muse, iar setarea se aplică fără o nouă pornire", async () => {
    const net = stubFetch({});
    const provider = resolveAiProvider("standard")!;
    await provider.generate(request);
    expect(net.muse()).toBe(0);
    museOn("muse-spark-1.2");
    expect((await provider.generate({ ...request, tools: [TOOL] })).text).toBe("de la Muse");
    expect([provider.id, provider.model, provider.fallback?.id]).toEqual(["muse", "muse-spark-1.2", "gemini"]);
    expect(JSON.parse(String(net.calls.at(-1)!.init.body)).model).toBe("muse-spark-1.2");
  });
  it("la o eroare trecătoare a lui Muse răspunde Gemini; la o cerere greșită, nu", async () => {
    museOn();
    let net = stubFetch({ muse: () => new Response("", { status: 429 }) });
    const done = await withAiProviderFallback(resolveAiProvider("standard")!, (p) => p.generate(request));
    expect([done.result.text, done.provider.id, done.fallbackUsed]).toEqual(["de la Gemini", "gemini", true]);
    expect([net.muse(), net.gemini()]).toEqual([1, 1]);
    net = stubFetch({ muse: () => new Response("", { status: 400 }) });
    await expect(withAiProviderFallback(resolveAiProvider("standard")!, (p) => p.generate(request))).rejects.toMatchObject({ status: 400 });
    expect(net.gemini()).toBe(0);
  });
  it("un model „contributor” ajuns în setări nu primește nimic: răspunde Gemini", async () => {
    museOn("muse-spark-1.3-contributor");
    const net = stubFetch({});
    expect((await resolveAiProvider("standard")!.generate(request)).text).toBe("de la Gemini");
    expect(net.muse()).toBe(0);
  });
  it("căutarea Google și înregistrările audio rămân la Gemini", async () => {
    museOn();
    const net = stubFetch({});
    const provider = resolveAiProvider("standard")!;
    await provider.generate({ ...request, googleSearch: true });
    await provider.generate({ ...request, messages: [{ role: "user", content: "notiță", attachments: [{ mimeType: "audio/wav", base64: "AA" }] }] });
    expect([net.muse(), net.gemini(), provider.id]).toEqual([0, 2, "gemini"]);
  });
});

describe("contractele și actele rămân pe Gemini", () => {
  it("funcțiile de contract nu ajung la Muse, nici cu Muse pornit, nici cu Gemini căzut", async () => {
    museOn();
    let net = stubFetch({});
    const provider = resolveContractAiProvider("standard")!;
    const done = await withAiProviderFallback(provider, (p) => p.generate({ ...request, messages: [{ role: "user", content: "traduce contractul", attachments: [{ mimeType: "image/jpeg", base64: "AA" }] }] }));
    expect([done.provider.id, net.muse(), net.gemini()]).toEqual(["gemini", 0, 1]);
    net = stubFetch({ gemini: () => new Response("", { status: 500 }) });
    await expect(withAiProviderFallback(resolveContractAiProvider("standard")!, (p) => p.generate({ ...request, retry503: false }))).rejects.toBeInstanceOf(AiProviderError);
    expect(net.muse()).toBe(0);
    expect(net.gemini()).toBe(2);
    expect(resolveContractAiProvider("standard")!.fallback?.id).toBe("gemini");
  });
  it("fiecare funcție de contract sau de act folosește furnizorul de contracte; nicio alta nu îl ocolește", () => {
    const files: string[] = [];
    const walk = (dir: string) => { for (const name of readdirSync(dir)) { const p = join(dir, name); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(name) && !/\.(test|eval)\.|-test\.|\/tests\//.test(p)) files.push(p); } };
    walk("src");
    const offenders: string[] = [];
    const users = new Map<string, string[]>(CONTRACT_AI_CAPABILITIES.map((c) => [c, []]));
    for (const file of files) {
      if (file.endsWith("providers/registry.server.ts") || file.endsWith("providers/contract-rule.ts")) continue;
      const text = readFileSync(file, "utf8");
      const direct = /\bresolveAiProvider\s*\(/.test(text);
      const capability = CONTRACT_AI_CAPABILITIES.filter((c) => new RegExp(`capability:\\s*["']${c}["']`).test(text));
      for (const c of capability) users.get(c)!.push(file);
      if (direct && (isContractAiPath(file) || capability.length)) offenders.push(file);
      if (capability.length && !/resolveContractAiProvider\s*\(/.test(text)) offenders.push(`${file} (fără resolveContractAiProvider)`);
    }
    expect(offenders).toEqual([]);
    for (const [capability, list] of users) expect(list.length, capability).toBeGreaterThan(0);
  });
  it("orice instrument al asistentului care citește contracte intră sub regulă", () => {
    const contractTools = AI_TOOLS.filter((t) => /contract/i.test(t.capability) || /contract|act de identitate|buletin/i.test(t.description));
    expect(contractTools.map((t) => t.name)).toContain("find_contracts");
    for (const tool of contractTools) expect(isContractTool(tool.name), tool.name).toBe(true);
    expect(isContractTool("find_properties")).toBe(false);
  });
  it("în asistent: rezultatul unui instrument de contract nu pleacă la Muse, întrebarea se reia pe Gemini", async () => {
    museOn();
    const net = stubFetch({});
    const withContract: AiGenerateRequest = { ...request, messages: [
      { role: "user", content: "ce contracte am?" },
      { role: "assistant_tool_call", toolName: "find_contracts", arguments: {}, callId: "c1" },
      { role: "tool_result", toolName: "find_contracts", content: '{"items":[{"number":"EX-1"}]}', callId: "c1" },
    ] };
    expect(contractDataReason(withContract)).toBe("instrumentul find_contracts");
    await expect(resolveAiProvider("standard")!.generate(withContract)).rejects.toBeInstanceOf(AiProviderRerouteError);
    expect(net.calls).toHaveLength(0);
    // Asistentul reia întrebarea de la capăt pe rezervă, ca la orice trecere pe Gemini.
    const runs: string[] = [];
    const done = await withAiProviderFallback(resolveAiProvider("standard")!, async (p) => { runs.push(p.id); return p.generate(runs.length === 1 ? withContract : request); });
    expect([done.provider.id, done.fallbackUsed, net.muse()]).toEqual(["gemini", true, 0]);
    // Cererea marcată de apelant merge direct la Gemini.
    await resolveAiProvider("standard")!.generate({ ...request, contractData: true });
    expect(net.muse()).toBe(0);
  });
  it("o conversație care a citit contracte continuă pe Gemini", () => {
    expect(conversationUsedContracts([{ toolCalls: [{ name: "find_properties" }] }, { toolCalls: [{ name: "find_contracts", arguments: "{}" }] }])).toBe(true);
    expect(conversationUsedContracts([{ toolCalls: [{ name: "find_leads" }] }, {}])).toBe(false);
    const gateway = readFileSync("src/lib/ai/gateway/gateway.server.ts", "utf8");
    expect(gateway).toMatch(/conversationUsedContracts\(usable\)[\s\S]{0,200}resolveContractAiProvider/);
  });
});

describe("conversația continuă după schimbarea furnizorului", () => {
  it("istoricul cu apeluri făcute pe Gemini merge la Muse fără semnături, apoi înapoi la Gemini", async () => {
    const history: AiProviderMessage[] = [
      { role: "user", content: "caută apartamente" },
      { role: "assistant_tool_call", toolName: "find_properties", arguments: { query: "apartament" }, signature: "SEMNATURA-GEMINI", callId: "g1" },
      { role: "tool_result", toolName: "find_properties", content: "[]", callId: "g1" },
      { role: "assistant", content: "Nu am găsit." },
      { role: "user", content: "dar case?" },
    ];
    const net = stubFetch({ muse: () => museOk("", { tool_calls: [{ id: "call_m1", type: "function", function: { name: "find_properties", arguments: '{"query":"casă"}' } }] }) });
    const provider = resolveAiProvider("standard")!;
    museOn();
    const first = await provider.generate({ ...request, messages: history, tools: [TOOL] });
    expect(first.toolCalls[0]).toEqual({ name: "find_properties", arguments: { query: "casă" }, id: "call_m1" });
    expect(String(net.calls[0]!.init.body)).not.toContain("SEMNATURA-GEMINI");
    // Superadminul oprește Muse: aceeași conversație, cu apelul făcut de Muse în istoric, continuă pe Gemini.
    setAiModelSettingsLoader(async () => null);
    const next = await provider.generate({ ...request, tools: [TOOL], messages: [...history,
      { role: "assistant_tool_call", toolName: "find_properties", arguments: { query: "casă" }, callId: "call_m1" },
      { role: "tool_result", toolName: "find_properties", content: "[2]", callId: "call_m1" }] });
    expect([next.text, provider.id, net.muse(), net.gemini()]).toEqual(["de la Gemini", "gemini", 1, 1]);
  });
});

/* MU3 — Meta refuză cheia sau se termină creditul: agențiile nu rămân fără AI. */
describe("MU3 — cheia refuzată sau creditul terminat la Meta", () => {
  const refused = (status: number) => () => Response.json({ error: { type: "billing_error", code: "billing_not_configured", message: "detalii care nu se păstrează" } }, { status });
  const ask = () => withAiProviderFallback(resolveAiProvider("standard")!, (p) => p.generate(request));
  const clock = (iso = "2027-01-04T08:00:00Z") => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };
  const forward = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

  it.each([401, 402, 403])("la %i cererea trece pe Gemini, o singură dată", async (status) => {
    museOn();
    const net = stubFetch({ muse: refused(status) });
    const done = await ask();
    expect([done.result.text, done.provider.id, done.fallbackUsed]).toEqual(["de la Gemini", "gemini", true]);
    expect([net.muse(), net.gemini()]).toEqual([1, 1]);
    expect(health.state()).toMatchObject({ refusals: 1, lastStatus: status, pausedUntil: null });
  });

  it("numai refuzul venit de la Muse trece pe rezervă; aceleași coduri de la alt furnizor rămân erori", () => {
    expect(shouldUseAiFallback(new AiProviderRefusedError(402))).toBe(true);
    for (const status of [401, 402, 403]) expect(shouldUseAiFallback(new AiProviderError("refuzat", status))).toBe(false);
    expect(new AiProviderRefusedError(401).retryable).toBe(false);
  });

  it("dacă și Gemini cade, eroarea ajunge la utilizator fără altă încercare", async () => {
    museOn();
    const net = stubFetch({ muse: refused(402), gemini: () => new Response("", { status: 400 }) });
    await expect(ask()).rejects.toMatchObject({ status: 400 });
    expect([net.muse(), net.gemini()]).toEqual([1, 1]);
  });

  it("după trei refuzuri la rând cererile merg direct la Gemini 15 minute, apoi Muse se încearcă din nou", async () => {
    clock();
    museOn();
    let net = stubFetch({ muse: refused(402) });
    for (let i = 0; i < 3; i++) expect((await ask()).fallbackUsed).toBe(true);
    expect(net.muse()).toBe(3);
    expect(health.state().pausedUntil).toBe(Date.now() + MUSE_PAUSE_MS);

    // În pauză: nimic nu pleacă la Meta, iar răspunsul vine de la Gemini fără „rezervă”.
    forward(14 * 60_000 + 59_000);
    net = stubFetch({ muse: refused(402) });
    const paused = await ask();
    expect([paused.result.text, paused.provider.id, paused.fallbackUsed]).toEqual(["de la Gemini", "gemini", false]);
    expect([net.muse(), net.gemini()]).toEqual([0, 1]);

    // După 15 minute Muse se încearcă o dată; refuzat din nou, pauza repornește imediat.
    forward(2_000);
    net = stubFetch({ muse: refused(402) });
    expect((await ask()).fallbackUsed).toBe(true);
    expect((await ask()).fallbackUsed).toBe(false);
    expect([net.muse(), net.gemini()]).toEqual([1, 2]);

    // După încă 15 minute Meta acceptă cheia: răspunde Muse, iar numărătoarea se șterge.
    forward(MUSE_PAUSE_MS + 1_000);
    net = stubFetch({});
    const back = await ask();
    expect([back.result.text, back.provider.id, back.fallbackUsed]).toEqual(["de la Muse", "muse", false]);
    expect(health.state()).toMatchObject({ refusals: 0, pausedUntil: null });
    net = stubFetch({ muse: refused(401) });
    await ask();
    expect(health.state()).toMatchObject({ refusals: 1, pausedUntil: null });
  });

  it("un răspuns reușit între refuzuri șterge numărătoarea: două refuzuri, reușită, două refuzuri nu pornesc pauza", async () => {
    museOn();
    stubFetch({ muse: refused(401) });
    await ask(); await ask();
    stubFetch({});
    expect((await ask()).provider.id).toBe("muse");
    const net = stubFetch({ muse: refused(401) });
    await ask(); await ask();
    expect(health.state()).toMatchObject({ refusals: 2, pausedUntil: null });
    await ask();
    expect(net.muse()).toBe(3);
  });

  it("setarea salvată nu se schimbă singură: nimic nu scrie în setări, iar alegerea rămâne Muse", async () => {
    const loads = vi.fn(async () => ({ textProvider: "muse", museModel: null }));
    setAiModelSettingsLoader(loads);
    stubFetch({ muse: refused(402) });
    for (let i = 0; i < 4; i++) await ask();
    expect(await loads()).toEqual({ textProvider: "muse", museModel: null });
    const source = readFileSync("src/lib/ai/providers/muse-health.server.ts", "utf8") + readFileSync("src/lib/ai/providers/registry.server.ts", "utf8");
    expect(source).not.toMatch(/ai_model_settings"\)\s*\.(update|upsert|insert)/);
    expect(readFileSync("src/lib/ai/providers/muse-health.server.ts", "utf8")).not.toContain("ai_model_settings\"");
  });

  it("cu evidența din bază indisponibilă, cererea tot trece pe Gemini și pauza se ține în memorie", async () => {
    health = memoryHealth(true);
    setMuseHealthStore(health.store);
    museOn();
    const net = stubFetch({ muse: refused(403) });
    for (let i = 0; i < 3; i++) expect((await ask()).result.text).toBe("de la Gemini");
    expect((await ask()).fallbackUsed).toBe(false);
    expect(net.muse()).toBe(3);
  });

  it("cererea greșită nu se repetă și nu se numără ca refuz", async () => {
    museOn();
    const net = stubFetch({ muse: () => new Response("", { status: 400 }) });
    await expect(ask()).rejects.toMatchObject({ status: 400 });
    expect([net.muse(), net.gemini(), health.calls.refusal]).toEqual([1, 0, 0]);
  });

  it("contractele rămân neatinse: nu ajung la Meta, nu numără refuzuri și nu depind de pauză", async () => {
    museOn();
    const net = stubFetch({ muse: refused(402) });
    const contract = resolveContractAiProvider("standard")!;
    expect((await contract.generate(request)).text).toBe("de la Gemini");
    expect((await resolveAiProvider("standard")!.generate({ ...request, contractData: true })).text).toBe("de la Gemini");
    expect([net.muse(), health.calls.refusal, health.calls.read]).toEqual([0, 0, 0]);
    for (let i = 0; i < 3; i++) await ask();
    const before = net.muse();
    expect((await contract.generate(request)).text).toBe("de la Gemini");
    expect(contract.id).toBe("gemini");
    expect(net.muse()).toBe(before);
  });

  it("nici cheia, nici textul utilizatorului, nici mesajul Meta nu ajung în jurnal sau în eroare", async () => {
    museOn();
    stubFetch({ muse: refused(402) });
    const error = await resolveAiProvider("standard")!.generate({ ...request, messages: [{ role: "user", content: "text privat al agentului" }] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiProviderRefusedError);
    const logged = JSON.stringify((console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls) + String((error as Error).message);
    for (const secret of [META_KEY, "text privat al agentului", "detalii care nu se păstrează"]) expect(logged).not.toContain(secret);
  });

  it("motivul pe înțeles și starea de pe card", () => {
    expect([museRefusalReason(401), museRefusalReason(403), museRefusalReason(402)]).toEqual(["Meta a refuzat cheia", "Meta a refuzat cheia", "S-a terminat creditul la Meta"]);
    const now = Date.parse("2027-01-04T08:00:00Z");
    const time = (iso: string) => iso.slice(11, 16);
    expect(museHealthText(null, now, time)).toBeNull();
    expect(museHealthText({ refusals: 0, reason: "x", pausedUntil: null, lastRefusedAt: null }, now, time)).toBeNull();
    expect(museHealthText({ refusals: 1, reason: "Meta a refuzat cheia", pausedUntil: null, lastRefusedAt: null }, now, time))
      .toBe("Meta a refuzat cheia. Cererile refuzate au trecut pe Gemini (1 din 3 refuzuri la rând). Setarea salvată nu s-a schimbat.");
    expect(museHealthText({ refusals: 3, reason: "S-a terminat creditul la Meta", pausedUntil: "2027-01-04T08:15:00Z", lastRefusedAt: null }, now, time))
      .toBe("S-a terminat creditul la Meta. Cererile merg direct la Gemini până la 08:15, apoi Muse se încearcă din nou. Setarea salvată nu s-a schimbat.");
    expect(museHealthText({ refusals: 3, reason: "S-a terminat creditul la Meta", pausedUntil: "2027-01-04T07:59:00Z", lastRefusedAt: null }, now, time))
      .toContain("Muse se încearcă din nou la următoarea cerere");
  });
});
