// HR2 — răspunsul lui Habi pe măsură ce este scris. Reguli pure, fluxul de la furnizor și bucla de pași cu un model
// simulat: niciun apel real la AI, nicio bază de date, numai date inventate.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { runCoordinator, type CoordinatorEvent } from "../agent/coordinator.server";
import { HABI_ACTION_TOOLS, HABI_READ_TOOLS, HABI_STATUS_ACTION, HABI_STATUS_OTHER, habiToolStatus } from "../assistant/habi";
import {
  createHabiEventReader, encodeHabiEvent, HABI_DROPPED_MESSAGE, HABI_LIVE_START, HABI_SAVED_TRIES, HABI_STATUS_DROPPED, HABI_STATUS_START, habiFollows, habiLiveAfter,
  plainStreamText, runHabiStream, savedHabiAnswer, stableStreamText, type HabiStreamDeps, type HabiStreamEvent,
} from "../assistant/habi-stream";
import { habiStreamResponse, HabiStreamInput } from "../assistant/habi-stream.server";
import { habiSpeedFigure, habiSpeedText } from "../assistant/habi-speed";
import type { AiActor } from "../gateway/types";
import { createGeminiProvider } from "../providers/gemini.server";
import { createGeminiStream } from "../providers/gemini.stream";
import { parseGeminiResponse } from "../providers/gemini.parse";
import { AiProviderError, AiStoppedError, type AIProvider, type AiGenerateRequest, type AiGenerateResult } from "../providers/types";
import { classifyAiError } from "../reliability/retry";
import { shouldUseAiFallback } from "../providers/fallback.server";
import type { HabitooMastraTool } from "../tools/mastra.server";
import { AiTracer } from "../tracing/trace";

const bytes = (text: string) => new TextEncoder().encode(text);
/** Taie octeții în bucăți de mărimea dată: poate cădea în mijlocul unui caracter cu diacritice. */
const cut = (data: Uint8Array, size: number) => Array.from({ length: Math.ceil(data.length / size) }, (_, i) => data.slice(i * size, (i + 1) * size));
afterEach(() => { vi.unstubAllGlobals(); });

describe("HR2: liniile fluxului dintre server și ecran", () => {
  const events: HabiStreamEvent[] = [
    { t: "status", text: "Mă uit la lead-uri…" },
    { t: "text", d: "Ai două lead-uri în Florești, județul Cluj: " },
    { t: "text", d: "[Ștefănuță Țîru](/app/leads?lead=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee) și Dănuț." },
    { t: "reset" },
    { t: "done", result: { status: "ok", answer: "gata" } },
  ];

  it("bucăți care taie un caracter cu diacritice sau o linie în două dau aceleași evenimente, în aceeași ordine", () => {
    const wire = bytes(events.map(encodeHabiEvent).join(""));
    for (const size of [1, 2, 3, 5, 7, 64, wire.length]) {
      const got: HabiStreamEvent[] = [];
      const reader = createHabiEventReader((event) => got.push(event));
      for (const piece of cut(wire, size)) reader.push(piece);
      reader.end();
      expect(got, `bucăți de ${size}`).toEqual(events);
    }
  });

  it("o linie care nu este a noastră este sărită, iar ultima linie fără sfârșit de rând este citită", () => {
    const got: HabiStreamEvent[] = [];
    const reader = createHabiEventReader((event) => got.push(event));
    reader.push(bytes('nu e json\n{"t":"necunoscut"}\n{"t":"text","d":7}\n{"t":"text","d":"ș"}'));
    reader.end();
    expect(got).toEqual([{ t: "text", d: "ș" }]);
  });

  it("ecranul: starea apare imediat, dispare la primul text și revine când textul nu era răspunsul", () => {
    let live = HABI_LIVE_START;
    expect(live).toEqual({ status: HABI_STATUS_START, text: "" });
    live = habiLiveAfter(live, { t: "status", text: "Verific portalurile…" });
    expect(live).toEqual({ status: "Verific portalurile…", text: "" });
    live = habiLiveAfter(habiLiveAfter(live, { t: "text", d: "Ai " }), { t: "text", d: "două." });
    expect(live).toEqual({ status: null, text: "Ai două." });
    expect(habiLiveAfter(live, { t: "reset" })).toEqual({ status: HABI_STATUS_START, text: "" });
  });

  it("textul care crește nu arată semne pe jumătate: legătura apare cu numele ei până vine adresa întreagă", () => {
    const whole = "Lead: [Ana Pop](/app/leads?lead=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee) este **prioritar**.\n- sună azi";
    const seenText: string[] = [];
    for (let end = 1; end <= whole.length; end += 1) {
      const shown = stableStreamText(whole.slice(0, end));
      seenText.push(shown);
      // Niciodată o paranteză de legătură deschisă sau un semn de îngroșare fără pereche.
      expect(shown, whole.slice(0, end)).not.toMatch(/\]\([^)]*$/);
      expect(shown).not.toMatch(/\[[^\]]*$/);
      expect((shown.match(/\*\*/g) ?? []).length % 2).toBe(0);
    }
    expect(stableStreamText("Lead: [Ana P")).toBe("Lead: Ana P");
    expect(stableStreamText("Lead: [Ana Pop](/app/lea")).toBe("Lead: Ana Pop");
    expect(stableStreamText("este **priori")).toBe("este priori");
    expect(stableStreamText("gata.\n- ")).toBe("gata.\n");
    expect(stableStreamText("gata.\n1. ")).toBe("gata.\n");
    expect(stableStreamText(whole)).toBe(whole);
    // Textul vizibil nu se scurtează niciodată când vine o bucată nouă (nimic nu sare înapoi).
    const visible = seenText.map((text) => plainStreamText(text).replace(/\s+$/, "").length);
    for (let i = 1; i < visible.length; i += 1) expect(visible[i], whole.slice(0, i + 1)).toBeGreaterThanOrEqual((visible[i - 1] ?? 0) - 1);
    expect(plainStreamText(whole)).toBe("Lead: Ana Pop este prioritar.\n- sună azi");
  });

  it("ecranul coboară singur numai când cititorul este deja jos", () => {
    expect(habiFollows(0)).toBe(true);
    expect(habiFollows(48)).toBe(true);
    expect(habiFollows(49)).toBe(false);
    expect(habiFollows(900)).toBe(false);
  });

  it("copia din aplicația de telefon este aceeași, octet cu octet", () => {
    expect(readFileSync("expo/lib/habi-stream.ts", "utf8")).toBe(readFileSync("src/lib/ai/assistant/habi-stream.ts", "utf8"));
  });
});

describe("HR2: un răspuns, oricum ar ajunge", () => {
  type Result = { answer: string };
  async function* lines(list: (HabiStreamEvent | "drop")[]): AsyncGenerator<Uint8Array> {
    for (const item of list) {
      if (item === "drop") throw new Error("legătura a căzut");
      yield bytes(encodeHabiEvent(item));
    }
  }
  const deps = (over: Partial<HabiStreamDeps<Result>>): HabiStreamDeps<Result> & { shown: HabiStreamEvent[]; waits: number[] } => {
    const shown: HabiStreamEvent[] = [];
    const waits: number[] = [];
    return {
      open: async () => ({ status: 200, chunks: lines([]) }),
      legacy: vi.fn(async () => ({ answer: "calea veche" })),
      saved: vi.fn(async () => null),
      wait: async (ms) => { waits.push(ms); },
      stopped: () => false,
      onEvent: (event) => shown.push(event),
      shown,
      waits,
      ...over,
    };
  };

  it("fluxul întreg: starea și textul ajung la ecran, rezultatul vine din ultima linie, fără calea veche", async () => {
    const d = deps({ open: async () => ({ status: 200, chunks: lines([{ t: "status", text: "Mă uit la lead-uri…" }, { t: "text", d: "Ai " }, { t: "text", d: "două." }, { t: "done", result: { answer: "Ai două." } }]) }) });
    expect(await runHabiStream(d)).toEqual({ kind: "done", result: { answer: "Ai două." }, via: "stream" });
    expect(d.shown).toEqual([{ t: "status", text: "Mă uit la lead-uri…" }, { t: "text", d: "Ai " }, { t: "text", d: "două." }]);
    expect(d.legacy).not.toHaveBeenCalled();
    expect(d.saved).not.toHaveBeenCalled();
  });

  it("server vechi sau flux refuzat: se folosește automat calea de acum, o singură dată", async () => {
    for (const status of [404, 405, 500, 501]) {
      const d = deps({ open: async () => ({ status, chunks: null }) });
      expect(await runHabiStream(d)).toEqual({ kind: "done", result: { answer: "calea veche" }, via: "legacy" });
      expect(d.legacy).toHaveBeenCalledTimes(1);
    }
    const unreachable = deps({ open: async () => { throw new Error("fără rețea"); } });
    expect(await runHabiStream(unreachable)).toMatchObject({ kind: "done", via: "legacy" });
  });

  it("legătură căzută la mijloc: ecranul cere răspunsul salvat și nu trimite întrebarea a doua oară", async () => {
    let asked = 0;
    const d = deps({
      open: async () => ({ status: 200, chunks: lines([{ t: "text", d: "Ai " }, "drop"]) }),
      saved: vi.fn(async () => { asked += 1; return asked < 3 ? null : { answer: "Ai două lead-uri." }; }),
    });
    expect(await runHabiStream(d)).toEqual({ kind: "done", result: { answer: "Ai două lead-uri." }, via: "saved" });
    expect(d.shown.at(-1)).toEqual({ t: "status", text: HABI_STATUS_DROPPED });
    expect(d.legacy).not.toHaveBeenCalled();
    expect(d.waits).toHaveLength(2);
  });

  it("legătură căzută și nimic salvat: eroarea, după un număr fix de încercări, fără a doua întrebare", async () => {
    const d = deps({ open: async () => ({ status: 200, chunks: lines([{ t: "status", text: "Mă uit…" }]) }) });
    expect(await runHabiStream(d)).toEqual({ kind: "failed", message: HABI_DROPPED_MESSAGE });
    expect(d.saved).toHaveBeenCalledTimes(HABI_SAVED_TRIES);
    expect(d.legacy).not.toHaveBeenCalled();
    // Și când citirea răspunsului salvat eșuează (încă fără internet), rezultatul este tot eroarea, nu o excepție.
    const offline = deps({ open: async () => ({ status: 200, chunks: lines(["drop"]) }), saved: async () => { throw new Error("fără rețea"); } });
    expect(await runHabiStream(offline)).toEqual({ kind: "failed", message: HABI_DROPPED_MESSAGE });
  });

  it("„Oprește”: fluxul închis de utilizator nu caută nimic și nu retrimite", async () => {
    let stopped = false;
    const d = deps({
      open: async () => ({ status: 200, chunks: (async function* () { yield bytes(encodeHabiEvent({ t: "text", d: "Ai " })); stopped = true; throw new Error("închis"); })() }),
      stopped: () => stopped,
    });
    expect(await runHabiStream(d)).toEqual({ kind: "stopped" });
    expect(d.saved).not.toHaveBeenCalled();
    expect(d.legacy).not.toHaveBeenCalled();
    // Oprit înainte ca fluxul să se deschidă.
    expect(await runHabiStream(deps({ open: async () => { throw new Error("închis"); }, stopped: () => true }))).toEqual({ kind: "stopped" });
  });

  it("eroarea trimisă de server pe flux se arată ca atare", async () => {
    const d = deps({ open: async () => ({ status: 200, chunks: lines([{ t: "error", message: "Contul agenției tale este suspendat." }]) }) });
    expect(await runHabiStream(d)).toEqual({ kind: "failed", message: "Contul agenției tale este suspendat." });
  });

  it("răspunsul salvat: răspuns, eroare, text oprit; nota pentru o întrebare veche nu este un răspuns salvat", () => {
    const q = "Ce lead-uri am?";
    const row = (id: string, mine: boolean, content: string, extra: object = {}) => ({ id, mine, content, ...extra });
    expect(savedHabiAnswer([row("1", true, q)], q)).toBeNull();
    expect(savedHabiAnswer([row("1", true, q), row("intrerupt-1", false, "Nu am apucat să răspund", { failed: true })], q)).toBeNull();
    expect(savedHabiAnswer([row("1", true, q), row("2", false, "Ai două.")], q)).toEqual({ content: "Ai două.", failed: false, stopped: false });
    expect(savedHabiAnswer([row("1", true, q), row("2", false, "Serviciul AI…", { failed: true })], q)).toMatchObject({ failed: true });
    expect(savedHabiAnswer([row("1", true, q), row("2", false, "Ai", { stopped: true })], q)).toMatchObject({ stopped: true });
    // Răspunsul unei întrebări mai vechi cu același text nu ține loc de răspuns la cea nouă.
    expect(savedHabiAnswer([row("1", true, q), row("2", false, "Ai două."), row("3", true, q)], q)).toBeNull();
    expect(savedHabiAnswer([row("1", true, "altceva"), row("2", false, "Da.")], q)).toBeNull();
  });
});

describe("HR2: răspunsul furnizorului, primit pe bucăți", () => {
  const sse = (chunks: unknown[]) => bytes(chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\r\n\r\n`).join(""));
  const text = (value: string, extra: object = {}) => ({ candidates: [{ content: { parts: [{ text: value }] }, ...extra }] });
  const answer = [
    text("Ai două lead-uri în Florești: "),
    text("Ștefănuță Țîru și "),
    { candidates: [{ content: { parts: [{ text: "gândesc…", thought: true }] } }] },
    { ...text("Dănuț.", { finishReason: "STOP" }), usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 12, thoughtsTokenCount: 30, cachedContentTokenCount: 800 } },
  ];

  it("orice tăietură a octeților dă aceleași bucăți de text și același răspuns întreg ca primit dintr-o dată", () => {
    const wire = sse(answer);
    for (const size of [1, 3, 4, 17, wire.length]) {
      const deltas: string[] = [];
      const stream = createGeminiStream((delta) => deltas.push(delta));
      for (const piece of cut(wire, size)) stream.push(piece);
      const result = parseGeminiResponse(stream.finish());
      expect(deltas, `bucăți de ${size}`).toEqual(["Ai două lead-uri în Florești: ", "Ștefănuță Țîru și ", "Dănuț."]);
      expect(result).toMatchObject({ text: "Ai două lead-uri în Florești: Ștefănuță Țîru și Dănuț.", toolCalls: [], inputTokens: 900, outputTokens: 12, thinkingTokens: 30, cachedTokens: 800 });
      expect(result.truncated).toBeUndefined();
    }
  });

  it("cererea de instrument, semnătura ei și limita de lungime se păstrează; un flux gol este un răspuns invalid", () => {
    const stream = createGeminiStream(() => undefined);
    stream.push(sse([{ candidates: [{ content: { parts: [{ functionCall: { name: "search_crm_leads", args: { city: "Florești" } }, thoughtSignature: "semn" }] }, finishReason: "STOP" }] }]));
    expect(parseGeminiResponse(stream.finish()).toolCalls).toEqual([{ name: "search_crm_leads", arguments: { city: "Florești" }, signature: "semn" }]);
    const cutShort = createGeminiStream(() => undefined);
    cutShort.push(sse([text("Prima parte", { finishReason: "MAX_TOKENS" })]));
    expect(parseGeminiResponse(cutShort.finish())).toMatchObject({ text: "Prima parte", truncated: true });
    expect(() => parseGeminiResponse(createGeminiStream(() => undefined).finish())).toThrow(AiProviderError);
    const blocked = createGeminiStream(() => undefined);
    blocked.push(sse([{ promptFeedback: { blockReason: "SAFETY" } }]));
    expect(() => parseGeminiResponse(blocked.finish())).toThrow(/blocată/);
  });

  const body = (chunks: Uint8Array[], signal?: AbortSignal) =>
    new ReadableStream<Uint8Array>({
      async pull(controller) {
        const next = chunks.shift();
        if (next) return controller.enqueue(next);
        if (!signal) return controller.close();
        // Rămâne deschis până la oprire, ca un răspuns întrerupt la mijloc.
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
        controller.error(Object.assign(new Error("oprit"), { name: "AbortError" }));
      },
    });
  const request = (extra: Partial<AiGenerateRequest> = {}): AiGenerateRequest => ({ system: "reguli", messages: [{ role: "user", content: "întrebare" }], tools: [], ...extra });

  it("cu ecran care ascultă se cere fluxul; fără el, cererea rămâne cea de până acum; cheia stă numai în antet", async () => {
    const urls: string[] = [];
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      urls.push(url);
      expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("cheie-inventata");
      return url.includes("streamGenerateContent") ? new Response(body(cut(sse(answer), 9))) : Response.json({ candidates: [{ content: { parts: [{ text: "Întreg." }] } }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const provider = createGeminiProvider("cheie-inventata", "gemini-3.5-flash");
    const deltas: string[] = [];
    const streamed = await provider.generate(request({ onText: (delta) => deltas.push(delta) }));
    expect(streamed.text).toBe("Ai două lead-uri în Florești: Ștefănuță Țîru și Dănuț.");
    expect(deltas.join("")).toBe(streamed.text);
    expect((await provider.generate(request())).text).toBe("Întreg.");
    expect(urls[0]).toMatch(/:streamGenerateContent\?alt=sse$/);
    expect(urls[1]).toMatch(/:generateContent$/);
    for (const url of urls) expect(url).not.toContain("cheie-inventata");
  });

  it("oprirea întrerupe apelul la furnizor și nu este o eroare de furnizor: fără reîncercare și fără modelul de rezervă", async () => {
    const stop = new AbortController();
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      expect(init.signal?.aborted).toBe(false);
      return new Response(body([sse([text("Ai două ")])], init.signal as AbortSignal));
    }));
    const deltas: string[] = [];
    const pending = createGeminiProvider("cheie-inventata").generate(request({ signal: stop.signal, onText: (delta) => { deltas.push(delta); stop.abort(); } }));
    const error = await pending.catch((problem: unknown) => problem);
    expect(error).toBeInstanceOf(AiStoppedError);
    expect(deltas).toEqual(["Ai două "]);
    expect(classifyAiError(error).retryable).toBe(false);
    expect(shouldUseAiFallback(error)).toBe(false);
    // Deja oprit: apelul nici nu pleacă.
    const never = vi.fn();
    vi.stubGlobal("fetch", never);
    await expect(createGeminiProvider("cheie-inventata").generate(request({ signal: stop.signal }))).rejects.toBeInstanceOf(AiStoppedError);
    expect(never).not.toHaveBeenCalled();
  });

  it("furnizor ocupat: 503 se reia o dată pe flux, iar 429 rămâne o eroare care se poate reîncerca", async () => {
    const statuses = [503, 200];
    vi.stubGlobal("fetch", vi.fn(async () => (statuses.shift() === 503 ? new Response("ocupat", { status: 503 }) : new Response(body([sse(answer)])))));
    const deltas: string[] = [];
    const result = await createGeminiProvider("cheie-inventata", "gemini-3.5-flash", { retryDelayMs: 1 }).generate(request({ onText: (delta) => deltas.push(delta) }));
    expect(result.text).toContain("Dănuț.");
    expect(deltas).toHaveLength(3);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("prea multe cereri, cheie-inventata", { status: 429 })));
    const busy = await createGeminiProvider("cheie-inventata").generate(request({ onText: () => undefined })).catch((problem: unknown) => problem);
    expect(busy).toMatchObject({ status: 429, retryable: true });
    expect((busy as Error).message).not.toContain("cheie");
  });
});

describe("HR2: bucla de pași spune ce face și trimite numai textul răspunsului", () => {
  const actor: AiActor = { userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", organizationId: "11111111-1111-4111-8111-111111111111", role: "agent" };
  const declarations = ["find_properties", "search_crm_leads", "create_task"].map((name) => ({ name, description: name, parameters: { type: "object", properties: {} } }));
  const tools = Object.fromEntries(declarations.map((d) => [d.name, { id: d.name, execute: async () => ({ ok: true, capability: "read:properties", data: { from: d.name }, summary: "rezultat", sources: [] }) as never } satisfies HabitooMastraTool]));
  type Step = Partial<AiGenerateResult> & { pieces?: string[]; fail?: unknown };
  /** Model simulat: fiecare pas își trimite bucățile (dacă ecranul ascultă) și întoarce textul întreg. */
  function model(steps: Step[]) {
    const seen: AiGenerateRequest[] = [];
    const provider: AIProvider = {
      id: "simulat", model: "simulat", supportsTools: true,
      generate: async (request) => {
        seen.push(request);
        if (request.signal?.aborted) throw new AiStoppedError();
        const step = steps.shift();
        if (!step) throw new Error("fără pas pregătit");
        for (const piece of step.pieces ?? []) request.onText?.(piece);
        if (step.fail) throw step.fail;
        return { text: (step.pieces ?? []).join("").trim(), toolCalls: [], inputTokens: 10, outputTokens: 5, ...step };
      },
    };
    return { provider, seen };
  }
  const run = (steps: Step[], extra: object = {}) => {
    const events: CoordinatorEvent[] = [];
    const { provider, seen } = model(steps);
    const tracer = new AiTracer("trace-hr2", { organizationId: actor.organizationId, userId: actor.userId });
    const result = runCoordinator({ actor, provider, system: "reguli", messages: [{ role: "user", content: "întrebare" }], declarations, tracer, tools, onEvent: (event) => events.push(event), ...extra });
    return { result, events, seen };
  };
  const call = (name: string, id: string) => ({ name, arguments: {}, id });

  it("instrumentul care rulează cu adevărat, apoi textul pe bucăți; răspunsul întreg rămâne cel întors", async () => {
    const { result, events } = run([{ toolCalls: [call("search_crm_leads", "a")] }, { pieces: ["Ai două ", "lead-uri."] }]);
    expect((await result).answer).toBe("Ai două lead-uri.");
    expect(events).toEqual([{ type: "tool", name: "search_crm_leads" }, { type: "text", delta: "Ai două " }, { type: "text", delta: "lead-uri." }]);
  });

  it("textul scris înaintea unei cereri de instrument nu este răspunsul: ecranul îl șterge", async () => {
    const { result, events } = run([{ pieces: ["Mă uit acum."], toolCalls: [call("find_properties", "a")] }, { pieces: ["Ai trei anunțuri."] }]);
    expect((await result).answer).toBe("Ai trei anunțuri.");
    expect(events).toEqual([{ type: "text", delta: "Mă uit acum." }, { type: "reset" }, { type: "tool", name: "find_properties" }, { type: "text", delta: "Ai trei anunțuri." }]);
  });

  it("răspunsul dat fără instrumente și cerut din nou: prima încercare nu apare deloc pe ecran", async () => {
    const { result, events, seen } = run([{ pieces: ["Prima variantă."] }, { pieces: ["Varianta ", "finală."] }], { thinkingLevel: "low", toollessLevel: "medium" });
    expect((await result).answer).toBe("Varianta finală.");
    expect(events).toEqual([{ type: "text", delta: "Varianta " }, { type: "text", delta: "finală." }]);
    expect(seen[0]?.onText).toBeUndefined();
    expect(typeof seen[1]?.onText).toBe("function");
  });

  it("un răspuns continuat după limita de lungime curge fără întrerupere, cu spațiul dintre părți", async () => {
    const { result, events } = run([{ pieces: ["Prima parte"], truncated: true }, { pieces: ["a doua", " parte."] }], { maxContinuations: 2 });
    const done = await result;
    expect(done.answer).toBe("Prima parte a doua parte.");
    expect(events.filter((event) => event.type === "reset")).toEqual([]);
    expect(events.map((event) => (event.type === "text" ? event.delta : "")).join("")).toBe(done.answer);
  });

  it("furnizor ocupat la mijlocul textului: încercarea reluată scrie de la capăt, fără text dublat", async () => {
    const { result, events } = run([{ pieces: ["Ai do"], fail: new AiProviderError("ocupat", 503, true) }, { pieces: ["Ai două lead-uri."] }]);
    expect((await result).answer).toBe("Ai două lead-uri.");
    expect(events).toEqual([{ type: "text", delta: "Ai do" }, { type: "reset" }, { type: "text", delta: "Ai două lead-uri." }]);
  });

  it("oprirea: apelul în curs se întrerupe, nu mai pornește niciun pas și niciun instrument", async () => {
    const stop = new AbortController();
    const first = run([{ pieces: ["Ai două "], fail: new AiStoppedError() }, { pieces: ["nu ajunge aici"] }], { signal: stop.signal, throwProviderErrors: false });
    await expect(first.result).rejects.toBeInstanceOf(AiStoppedError);
    expect(first.seen).toHaveLength(1);
    // Oprit cât rula un instrument: pasul următor nu mai cheamă modelul.
    const log: string[] = [];
    const slow = { ...tools, find_properties: { id: "find_properties", execute: async () => { log.push("citit"); stop.abort(); return { ok: true, capability: "read:properties", data: {}, summary: "rezultat", sources: [] } as never; } } };
    const second = run([{ toolCalls: [call("find_properties", "a")] }, { pieces: ["nu ajunge aici"] }], { signal: stop.signal, tools: slow });
    await expect(second.result).rejects.toBeInstanceOf(AiStoppedError);
    expect(log).toEqual(["citit"]);
    expect(second.seen).toHaveLength(1);
  });

  it("fără ecran care ascultă (aplicațiile instalate), modelul este chemat exact ca până acum", async () => {
    const { provider, seen } = model([{ pieces: ["Ai două lead-uri."] }]);
    const tracer = new AiTracer("trace-vechi", { organizationId: actor.organizationId, userId: actor.userId });
    const done = await runCoordinator({ actor, provider, system: "reguli", messages: [{ role: "user", content: "întrebare" }], declarations, tracer, tools });
    expect(done.answer).toBe("Ai două lead-uri.");
    expect(seen[0]?.onText).toBeUndefined();
    expect(seen[0]?.signal).toBeUndefined();
  });
});

describe("HR2: ce spune Habi că face", () => {
  it("fiecare instrument are o stare scrisă de noi, fără nume tehnice, date sau argumente", () => {
    for (const tool of [...HABI_READ_TOOLS, ...HABI_ACTION_TOOLS]) {
      const status = habiToolStatus(tool);
      expect(status, tool).toMatch(/^[A-ZĂÂÎȘȚ][a-zăâîșț ,-]+…$/);
      expect(status).not.toContain("_");
      expect(status.toLowerCase()).not.toContain(tool);
      expect(status, tool).not.toBe(HABI_STATUS_OTHER);
    }
    expect(habiToolStatus("search_crm_leads")).toBe("Mă uit la lead-uri…");
    expect(habiToolStatus("get_property_portals")).toBe("Verific portalurile…");
    expect(habiToolStatus("create_task")).toBe(HABI_STATUS_ACTION);
    // Un instrument necunoscut primește textul general, niciodată numele lui.
    expect(habiToolStatus("delete_everything")).toBe(HABI_STATUS_OTHER);
  });
});

describe("HR2: fluxul serverului", () => {
  const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const input = HabiStreamInput.parse({ surface: "web", turnId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", message: "  Ce lead-uri am?  " });
  const read = async (response: Response) => {
    const events: HabiStreamEvent[] = [];
    const reader = createHabiEventReader((event) => events.push(event));
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) reader.push(chunk);
    reader.end();
    return events;
  };
  type Live = Parameters<NonNullable<Parameters<typeof habiStreamResponse>[3]>["turn"]>[1];

  it("starea pleacă prima, înaintea oricărei verificări; apoi textul; ultima linie este răspunsul întreg", async () => {
    const order: string[] = [];
    const response = habiStreamResponse({} as never, USER, input, {
      assertActive: async () => { order.push("acces"); },
      turn: async (given, live) => {
        order.push("răspuns");
        expect(given.message).toBe("Ce lead-uri am?");
        live.onEvent({ t: "status", text: "Mă uit la lead-uri…" });
        live.onEvent({ t: "text", d: "Ai două." });
        return { status: "ok", answer: "Ai două.", warnings: ["avertisment"], run: { id: "run-1" } };
      },
      stopRequested: async () => false,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const events = await read(response);
    expect(order).toEqual(["acces", "răspuns"]);
    expect(events).toEqual([
      { t: "status", text: HABI_STATUS_START },
      { t: "status", text: "Mă uit la lead-uri…" },
      { t: "text", d: "Ai două." },
      // Avertismentele și propunerea de aprobat vin numai aici, după textul întreg.
      { t: "done", result: { status: "ok", answer: "Ai două.", warnings: ["avertisment"], run: { id: "run-1" } } },
    ]);
  });

  it("agenție fără acces: eroarea în română, fără niciun apel la Habi; o eroare neașteptată nu scoate detalii tehnice", async () => {
    const turn = vi.fn();
    const blocked = await read(habiStreamResponse({} as never, USER, input, { assertActive: async () => { throw new Error("ORG_ACCESS_BLOCKED:suspended: Contul agenției tale este suspendat."); }, turn, stopRequested: async () => false }));
    expect(blocked.at(-1)).toEqual({ t: "error", message: "Contul agenției tale este suspendat." });
    expect(turn).not.toHaveBeenCalled();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = await read(habiStreamResponse({} as never, USER, input, { assertActive: async () => undefined, turn: async () => { throw new Error("x-goog-api-key cheie-inventata 500 la generativelanguage"); }, stopRequested: async () => false }));
    expect(JSON.stringify(broken)).not.toMatch(/cheie|goog|generativelanguage|500/);
    expect(broken.at(-1)).toMatchObject({ t: "error" });
  });

  /** Un răspuns care așteaptă, ca testul să închidă fluxul la mijloc. */
  const hanging = () => {
    let live: Live | null = null;
    let finish: (value: unknown) => void = () => undefined;
    const turn = (_input: HabiStreamInput, given: Live) => { live = given; return new Promise<unknown>((resolve) => { finish = resolve; }); };
    return { turn, live: () => live as Live | null, finish: (value: unknown) => finish(value) };
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

  it("legătură căzută (fără cerere de oprire): răspunsul își continuă drumul până la capăt", async () => {
    const work = hanging();
    const response = habiStreamResponse({} as never, USER, input, { assertActive: async () => undefined, turn: work.turn, stopRequested: async () => false });
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    await settle();
    await reader.cancel();
    await settle();
    expect(work.live()?.signal.aborted).toBe(false);
    // Scrierile spre ecranul plecat nu strică nimic.
    work.live()?.onEvent({ t: "text", d: "continuă" });
    work.finish({ status: "ok" });
    await settle();
  });

  it("„Oprește”: fluxul închis după cererea de oprire întrerupe răspunsul; oprirea altui răspuns nu îl atinge pe acesta", async () => {
    const work = hanging();
    const asked: string[] = [];
    const response = habiStreamResponse({} as never, USER, input, {
      assertActive: async () => undefined,
      turn: work.turn,
      stopRequested: async (user, turnId) => { asked.push(`${user}:${turnId}`); return true; },
    });
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    await settle();
    await reader.cancel();
    await settle();
    expect(asked).toEqual([`${USER}:${input.turnId}`]);
    expect(work.live()?.signal.aborted).toBe(true);
    work.finish({ status: "ok", stopped: true });

    // Două file: oprirea cerută în una (alt identificator) lasă răspunsul celeilalte să curgă.
    const { registerHabiTurn } = await import("../assistant/habi-stop.server");
    const tabA = new AbortController();
    const tabB = new AbortController();
    const doneA = registerHabiTurn(USER, "aaaaaaaa-0000-4000-8000-000000000001", tabA);
    registerHabiTurn(USER, "aaaaaaaa-0000-4000-8000-000000000002", tabB);
    registerHabiTurn("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "aaaaaaaa-0000-4000-8000-000000000001", new AbortController());
    doneA();
    expect(tabA.signal.aborted).toBe(false);
    expect(tabB.signal.aborted).toBe(false);
  });

  it("cererea către flux: numai câmpurile cunoscute, identificatori valizi, mesaj nevid", () => {
    expect(HabiStreamInput.safeParse({ surface: "web", turnId: "nu-e-uuid", message: "x" }).success).toBe(false);
    expect(HabiStreamInput.safeParse({ surface: "web", turnId: input.turnId, message: "   " }).success).toBe(false);
    expect(HabiStreamInput.safeParse({ surface: "desktop", turnId: input.turnId, message: "x" }).success).toBe(false);
    expect(HabiStreamInput.parse({ surface: "mobile", turnId: input.turnId, message: "x", userId: "altcineva", organizationId: "alta" })).not.toHaveProperty("userId");
  });
});

describe("HR2: timpii din SuperAdmin → Funcții AI", () => {
  it("medie și cel mai lent, numai din măsurători valide; fără măsurători, liniuță", () => {
    expect(habiSpeedFigure([1200, 2400, null, undefined, -5, 3000])).toEqual({ count: 3, averageMs: 2200, slowestMs: 3000 });
    expect(habiSpeedFigure([])).toEqual({ count: 0, averageMs: null, slowestMs: null });
    expect(habiSpeedText(2200)).toBe("2,2 s");
    expect(habiSpeedText(480)).toBe("0,5 s");
    expect(habiSpeedText(null)).toBe("–");
  });
});
