import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEMINI_QUOTA_UNAVAILABLE_MESSAGE, geminiQuotaUnavailable, parseGeminiQuotaError } from "./gemini-quota";
import { PNG, fakeSupabase } from "./floor-plan.fixture";
import { startAiMediaPrediction, startFloorPlanPrediction } from "./providers.server";
import { loadLastQuotaRefusals } from "./quota-refusals.server";

const LONG_MESSAGE = "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits. * Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-3-pro-image. Please retry in 31.5s. SECRET-PROMPT-ECHO";
const freeTierBody = (extra: Record<string, unknown> = {}) => ({ error: {
  code: 429, status: "RESOURCE_EXHAUSTED", message: LONG_MESSAGE,
  details: [
    { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{
      quotaMetric: "generativelanguage.googleapis.com/generate_content_free_tier_requests",
      quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
      quotaDimensions: { location: "global", model: "gemini-3-pro-image" }, quotaValue: "0", ...extra,
    }] },
    { "@type": "type.googleapis.com/google.rpc.Help", links: [{ description: "Learn more about Gemini API quotas", url: "https://ai.google.dev/gemini-api/docs/rate-limits" }] },
    { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "31s" },
  ],
} });
const SAVED = {
  gemini_status: "RESOURCE_EXHAUSTED",
  quota_metric: "generativelanguage.googleapis.com/generate_content_free_tier_requests",
  quota_id: "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
  quota_limit: 0,
  quota_model: "gemini-3-pro-image",
};
const request = vi.fn();
const refuse = (body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 429 });
const plan = () => startFloorPlanPrediction({ image: { bytes: PNG, mimeType: "image/png" } }).catch((e) => e);
const marketing = () => startAiMediaPrediction({ kind: "marketing_image", prompt: "Living luminos", sourceUrl: null }).catch((e) => e);

beforeEach(() => { vi.stubGlobal("fetch", request); vi.stubEnv("GEMINI_API_KEY", "test-gemini"); vi.stubEnv("FAL_KEY", "test-fal"); request.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("429 de la Gemini la generarea de imagini", () => {
  it.each([["floor_plan_3d", plan], ["marketing_image", marketing]] as const)("%s: cotă de plan gratuit cu limita 0 → gemini_quota_unavailable, mesajul nou, fără reîncercare", async (_kind, call) => {
    request.mockImplementation(async () => refuse(freeTierBody()));
    const error = await call();
    expect(error).toMatchObject({ code: "gemini_quota_unavailable", retryable: false, message: "Generarea de imagini nu este disponibilă momentan. Contactează administratorul platformei." });
    expect(error.details).toEqual(SAVED);
    expect(request).toHaveBeenCalledTimes(1);
  });
  it.each([["floor_plan_3d", plan], ["marketing_image", marketing]] as const)("%s: 429 fără detalii de cotă păstrează codul și mesajul de acum", async (_kind, call) => {
    for (const body of ["Too Many Requests", { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Resource has been exhausted (e.g. check quota)." } }]) {
      request.mockImplementation(async () => refuse(body));
      const error = await call();
      expect(error).toMatchObject({ code: "gemini_http_429", retryable: true, message: "Serviciul de generare este ocupat. Încearcă din nou mai târziu." });
      expect(error.details?.quota_metric).toBeUndefined();
    }
  });
  it("o cotă plătită depășită (limită pozitivă) rămâne «ocupat», dar păstrează datele cotei", async () => {
    request.mockImplementation(async () => refuse({ error: { status: "RESOURCE_EXHAUSTED", message: "x", details: [{ violations: [{ quotaMetric: "generativelanguage.googleapis.com/generate_requests_per_model", quotaId: "GenerateRequestsPerMinutePerProjectPerModel", quotaDimensions: { model: "gemini-3-pro-image" }, quotaValue: "10" }] }] } }));
    const error = await plan();
    expect(error).toMatchObject({ code: "gemini_http_429", retryable: true });
    expect(error.details).toEqual({ gemini_status: "RESOURCE_EXHAUSTED", quota_metric: "generativelanguage.googleapis.com/generate_requests_per_model", quota_id: "GenerateRequestsPerMinutePerProjectPerModel", quota_limit: 10, quota_model: "gemini-3-pro-image" });
  });
  it("limita 0 este cotă lipsă chiar fără plan gratuit, iar planul gratuit chiar fără limită", () => {
    expect(geminiQuotaUnavailable({ quota_limit: 0, quota_id: "GenerateRequestsPerDayPerProjectPerModel" })).toBe(true);
    expect(geminiQuotaUnavailable({ quota_metric: "generativelanguage.googleapis.com/generate_content_free_tier_input_token_count" })).toBe(true);
    expect(geminiQuotaUnavailable({ quota_limit: 5, quota_id: "GenerateRequestsPerMinutePerProjectPerModel" })).toBe(false);
    expect(geminiQuotaUnavailable({})).toBe(false);
  });
  it("când limita lipsește din detalii, din mesaj se extrage doar numărul", () => {
    expect(parseGeminiQuotaError(freeTierBody({ quotaValue: undefined }))).toEqual(SAVED);
  });
  it("mesajul întreg al erorii și alte date nu ajung în câmpurile păstrate", async () => {
    request.mockImplementation(async () => refuse(freeTierBody({ quotaMetric: "metric with spaces and the prompt text", quotaId: LONG_MESSAGE })));
    const error = await plan();
    const kept = JSON.stringify(error.details);
    for (const leaked of ["You exceeded", "SECRET-PROMPT-ECHO", "prompt text", "rate-limits", "retryDelay", "31s", "Learn more"]) expect(kept).not.toContain(leaked);
    expect(Object.keys(error.details).sort()).toEqual(["gemini_status", "quota_limit", "quota_model"]);
    expect(String(error.message)).toBe(GEMINI_QUOTA_UNAVAILABLE_MESSAGE);
  });
  it("alte erori decât 429 păstrează mesajele de acum", async () => {
    for (const [status, code, message] of [[500, "gemini_http_500", "Serviciul nu a putut genera acest material. Încearcă din nou."], [403, "gemini_http_403", "Conexiunea serviciului de generare trebuie verificată de administrator."]] as const) {
      request.mockImplementation(async () => new Response(JSON.stringify(freeTierBody()), { status }));
      const error = await marketing();
      expect(error).toMatchObject({ code, message });
      expect(error.details).toBeUndefined();
    }
  });
});

describe("ultimul refuz de cotă pentru SuperAdmin", () => {
  const NOW = Date.parse("2026-12-09T22:00:00Z");
  const event = (created_at: string, model: string, extra_info: Record<string, unknown>, more: Record<string, unknown> = {}) => ({ created_at, model, capability: "ai_media", provider: "gemini", success: false, extra_info, ...more });
  it("întoarce cel mai recent refuz din ultimele 7 zile, pe modelul fiecărui câmp", async () => {
    const { client } = fakeSupabase({ ai_usage_events: [
      event("2026-12-09T21:31:51Z", "gemini-3-pro-image", { error_code: "gemini_quota_unavailable", ...SAVED }),
      event("2026-12-08T10:00:00Z", "gemini-3-pro-image", { error_code: "gemini_quota_unavailable", ...SAVED, quota_limit: 5 }),
      event("2026-12-09T21:40:00Z", "gemini-3-pro-image", { error_code: "gemini_http_500" }),
      event("2026-12-01T10:00:00Z", "gemini-2.5-flash-image", { error_code: "gemini_quota_unavailable", ...SAVED }),
      event("2026-12-09T20:00:00Z", "fal-ai/flux-pro/kontext", { error_code: "fal_http_429", quota_metric: "x" }, { provider: "fal" }),
    ] });
    expect(await loadLastQuotaRefusals(client, { image: "gemini-2.5-flash-image", floor_plan: "gemini-3-pro-image" }, NOW)).toEqual({
      floor_plan: { at: "2026-12-09T21:31:51Z", metric: SAVED.quota_metric, limit: 0 },
    });
  });
  it("fără niciun refuz nu întoarce nimic", async () => {
    const { client } = fakeSupabase({ ai_usage_events: [event("2026-12-09T21:40:00Z", "gemini-3-pro-image", { error_code: "gemini_http_429" })] });
    expect(await loadLastQuotaRefusals(client, { image: "gemini-2.5-flash-image", floor_plan: "gemini-3-pro-image" }, NOW)).toEqual({});
  });
});
