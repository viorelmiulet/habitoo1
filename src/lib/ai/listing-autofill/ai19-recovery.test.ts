import { afterEach, describe, expect, it, vi } from "vitest";
import { executeListingAutofill, autofillFailureMessage, AUTOFILL_OVERLOADED_MESSAGE } from "./charge.server";
import { AiProviderError, type AIProvider } from "../providers/types";
import { createGeminiProvider } from "../providers/gemini.server";
import { resolveAutofillReserve } from "../providers/registry.server";
import { buildAutofillPhotoRequest, buildAutofillTextRequest } from "./autofill.server";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
const success = { text: '{"fields":[]}', toolCalls: [], inputTokens: 1, outputTokens: 1 };
const actor = { organizationId: "org", userId: "user" };
function setup() {
  const rows: Record<string, unknown>[] = [];
  const rpc = vi.fn(async (name: string) => ({ data: name === "ai_credit_reserve" ? "reservation" : null, error: null }));
  return { rows, options: { client: { rpc }, usageClient: { from: () => ({ insert: async (r: Record<string, unknown>) => { rows.push(r); return { error: null }; } }) }, pausesMs: [0, 0], sleep: async () => undefined }, rpc };
}
function provider(id: string, generate: AIProvider["generate"], fallback?: AIProvider): AIProvider {
  return { id, model: id === "gemini" ? "gemini-3.5-flash" : "mistral-small-latest", supportsTools: true, generate, fallback };
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("AI19 autofill recovery", () => {
  it("503 is retried on the same model twice, then the configured Mistral reserve runs once", async () => {
    const reserve = provider("mistral", vi.fn(async () => success));
    const primary = provider("gemini", vi.fn(async () => { throw new AiProviderError("503", 503, true); }), reserve);
    const s = setup();
    expect((await executeListingAutofill(actor, primary, { images: [], text: "Apartament 3 camere" }, s.options)).ok).toBe(true);
    expect(s.rpc).toHaveBeenCalledWith("ai_credit_settle", { p_id: "reservation", p_success: true });
    expect(s.rows[0]).toMatchObject({ provider: "mistral", fallback_used: true, extra_info: { steps: { text: "ok" } } });
    const attempts = (s.rows[0]?.["extra_info"] as { attempts: { step: string; provider: string; status: number }[] }).attempts.filter((a) => a.step === "text");
    expect(attempts.map((a) => `${a.provider}:${a.status}`)).toEqual(["gemini:503", "gemini:503", "gemini:503", "mistral:200"]);
  });
  it("a 503 that clears on the second try needs no reserve", async () => {
    let n = 0;
    const reserve = provider("mistral", vi.fn(async () => success));
    const primary = provider("gemini", vi.fn(async () => { if (n++ === 0) throw new AiProviderError("503", 503, true); return success; }), reserve);
    const s = setup();
    expect((await executeListingAutofill(actor, primary, { images: [], text: "Apartament 3 camere" }, s.options)).ok).toBe(true);
    expect(reserve.generate).not.toHaveBeenCalled();
    expect(s.rows[0]).toMatchObject({ provider: "gemini", fallback_used: false });
  });
  it("primary timeout aborts the call and runs reserve", async () => {
    let signal: AbortSignal | undefined;
    const reserve = provider("mistral", vi.fn(async () => success));
    const primary = provider("gemini", (r) => { signal = r.signal; return new Promise(() => {}); }, reserve);
    const s = setup();
    expect((await executeListingAutofill(actor, primary, { images: [], text: "2 camere" }, { ...s.options, primaryTimeoutMs: 10 })).ok).toBe(true);
    expect(signal?.aborted).toBe(true);
    expect(reserve.generate).toHaveBeenCalledTimes(1);
    expect(s.rows[0]).toMatchObject({ extra_info: { attempts: [{ status: 504 }, { status: 200 }] } });
  });
  it("missing Mistral uses flash-lite with the same photos and compact request", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-key");
    vi.stubEnv("MISTRAL_API_KEY", "");
    let body: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_url: unknown, init: RequestInit | undefined) => {
      body = JSON.parse(String(init?.body));
      return Response.json({ candidates: [{ content: { parts: [{ text: success.text }] } }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const primary = provider("gemini", async () => { throw new AiProviderError("503", 503, true); });
    expect(resolveAutofillReserve(primary)?.model).toBe("gemini-3.5-flash-lite");
    const s = setup();
    await executeListingAutofill(actor, primary, { images: [{ mimeType: "image/jpeg", base64: "AAAA" }], text: "3 camere" }, s.options);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("gemini-3.5-flash-lite");
    const bodies = fetchMock.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)) as Record<string, unknown>);
    expect(bodies).toContainEqual(expect.objectContaining({ generationConfig: expect.objectContaining({ maxOutputTokens: 6000, mediaResolution: "MEDIA_RESOLUTION_HIGH" }), contents: [{ role: "user", parts: [{ text: expect.stringContaining("Poze atașate: 1") }, { inlineData: { mimeType: "image/jpeg", data: "AAAA" } }] }] }));
    void body;
  });
  it("final failure records final provider/model, durations and both attempts, then refunds", async () => {
    const reserve = provider("mistral", async () => { throw new AiProviderError("overload", 503, true); });
    const primary = provider("gemini", async () => { throw new AiProviderError("timeout", 504, true); }, reserve);
    const s = setup();
    await expect(executeListingAutofill(actor, primary, { images: [], text: "x" }, s.options)).rejects.toMatchObject({ status: 503 });
    expect(s.rows[0]).toMatchObject({ provider: "mistral", model: "mistral-small-latest", success: false, latency_ms: expect.any(Number), extra_info: { attempts: [{ provider: "gemini", status: 504, ms: expect.any(Number) }, { provider: "mistral", status: 503, ms: expect.any(Number) }] } });
    // Un timeout nu se reia pe același model: trece direct la rezervă.
    expect(s.rpc).toHaveBeenCalledWith("ai_credit_settle", { p_id: "reservation", p_success: false });
  });
  it("permission denials never invoke a reserve", async () => {
    const reserve = provider("mistral", vi.fn(async () => success));
    const primary = provider("gemini", async () => { throw new AiProviderError("denied", 403); }, reserve);
    const s = setup();
    await expect(executeListingAutofill(actor, primary, { images: [], text: "x" }, s.options)).rejects.toMatchObject({ status: 403 });
    expect(reserve.generate).not.toHaveBeenCalled();
  });
  it("the provider's own slow 503 retry stays off: the step loop owns the retries", async () => {
    const fetchMock = vi.fn(async () => new Response("", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(createGeminiProvider("test").generate(buildAutofillTextRequest({ images: [], text: "x" }))).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("503/timeout have the exact user-facing message", () => {
    expect(autofillFailureMessage(new AiProviderError("503", 503))).toBe(AUTOFILL_OVERLOADED_MESSAGE);
    expect(autofillFailureMessage(new AiProviderError("timeout", 504))).toBe("AI-ul este momentan supraîncărcat. Încearcă din nou peste un minut.");
  });
  it("photo facts are read at high detail and the photo catalog has no explicit-only fields", () => {
    const request = buildAutofillPhotoRequest({ images: [{ mimeType: "image/jpeg", base64: "AAAA" }], text: "x" });
    expect(request.mediaResolution).toBe("high");
    expect(request.system).not.toMatch(/\n(?:price|usable_surface|floor|build_year|address)\|/);
    expect(request.system).toMatch(/\nfloor_finishes\|multi/);
  });
});