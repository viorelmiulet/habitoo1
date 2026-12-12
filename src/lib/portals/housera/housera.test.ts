import { beforeEach, describe, expect, it, vi } from "vitest";
import { houseraBaseUrl, houseraConfigured, houseraConsentUrl, houseraEnv, houseraKeyMode, maskHouseraKey, HOUSERA_CALLBACK, HOUSERA_RECONNECT_MESSAGE } from "./config";
import { createHouseraClient, HouseraError, resetHouseraRateState } from "./client.server";

const KEY = "12|hsr_test_abcdefgh1234WXYZ";
const BASE = "https://staging.housera.ro/api/v1/";

function res(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}
function client(responses: Response[], extra: Partial<Parameters<typeof createHouseraClient>[0]> = {}) {
  const fetch = vi.fn(async () => responses.shift()!);
  const sleep = vi.fn(async () => {});
  return { fetch, sleep, c: createHouseraClient({ key: KEY, baseUrl: BASE, fetch: fetch as never, sleep, ...extra }) };
}

beforeEach(() => resetHouseraRateState());

describe("config", () => {
  it("staging is the default", () => {
    expect(houseraEnv({})).toBe("staging");
    expect(houseraBaseUrl({})).toBe("https://staging.housera.ro/api/v1/");
    expect(houseraConsentUrl({ HOUSERA_ENV: "staging" })).toBe("https://staging.housera.ro/setari/api/conectare");
  });
  it("production", () => {
    const env = { HOUSERA_ENV: "production" };
    expect(houseraBaseUrl(env)).toBe("https://housera.ro/api/v1/");
    expect(houseraConsentUrl(env)).toBe("https://housera.ro/setari/api/conectare");
  });
  it("callback and configured", () => {
    expect(HOUSERA_CALLBACK).toBe("https://crm.habitoo.ro/api/public/portal/v1/housera/oauth/callback");
    expect(houseraConfigured({ HOUSERA_CLIENT_ID: "a" })).toBe(false);
    expect(houseraConfigured({ HOUSERA_CLIENT_ID: "a", HOUSERA_CLIENT_SECRET: "b" })).toBe(true);
  });
  it("masks keys to the last 4 characters", () => {
    expect(maskHouseraKey(KEY)).toBe("••••WXYZ");
    expect(maskHouseraKey(KEY)).not.toContain("hsr_");
    expect(maskHouseraKey(null)).toBeNull();
  });
  it("key format", () => {
    expect(houseraKeyMode(KEY)).toBe("test");
    expect(houseraKeyMode("7|hsr_live_abcdefgh123")).toBe("live");
    expect(houseraKeyMode("hsr_test_abcdefgh123")).toBeNull();
  });
});

describe("client", () => {
  it("sends the whole key, accept and language headers and manual redirect", async () => {
    const { c, fetch } = client([res(200, { data: [] })]);
    await c.request("account/listings", { query: { fields: "code,status", per_page: 1 }, headers: { "Accept-Language": "en" } });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://staging.housera.ro/api/v1/account/listings?fields=code%2Cstatus&per_page=1");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect((init.headers as Record<string, string>).Accept).toBe("application/json");
    expect((init.headers as Record<string, string>)["Accept-Language"]).toBe("ro");
    expect(init.redirect).toBe("manual");
  });
  it("401 marks reconnect with the reconnect message", async () => {
    const onUnauthorized = vi.fn();
    const { c } = client([res(401, { code: "unauthenticated", detail: "secret detail" })], { onUnauthorized });
    const e = (await c.request("account/listings").catch((x: HouseraError) => x)) as HouseraError;
    expect(e).toBeInstanceOf(HouseraError);
    expect(e.message).toBe(HOUSERA_RECONNECT_MESSAGE);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });
  it("409 listing_busy retries 3 times at 1.5 s", async () => {
    const busy = () => res(409, { code: "listing_busy" });
    const { c, fetch, sleep } = client([busy(), busy(), busy(), res(200, { ok: 1 })]);
    await expect(c.request("x")).resolves.toEqual({ ok: 1 });
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map((a) => (a as unknown[])[0])).toEqual([1500, 1500, 1500]);
  });
  it("409 listing_busy gives up after 3 retries", async () => {
    const busy = () => res(409, { code: "listing_busy" });
    const { c, fetch } = client([busy(), busy(), busy(), busy()]);
    const e = (await c.request("x").catch((x: HouseraError) => x)) as HouseraError;
    expect(e.kind).toBe("busy");
    expect(fetch).toHaveBeenCalledTimes(4);
  });
  it("422 shows the form labels and Housera explanations without retrying", async () => {
    const { c, fetch } = client([res(422, { errors: [
      { pointer: "/commercial_location", code: "invalid", detail: "Alege o amplasare validă." },
      { pointer: "/floor", code: "floor_above_total", detail: "Etajul depășește numărul de etaje." },
    ] })]);
    const e = (await c.request("x").catch((x: HouseraError) => x)) as HouseraError;
    expect(e.kind).toBe("validation");
    expect(e.codes).toEqual(["invalid", "floor_above_total"]);
    expect(e.fields).toEqual(["commercial_location", "floor"]);
    expect(e.message).toBe("Housera a refuzat anunțul.\nAmplasare: Alege o amplasare validă.\nEtaj: Etajul depășește numărul de etaje.");
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("422 keeps unknown field names and uses the code when detail is missing", async () => {
    const { c } = client([res(422, { errors: [
      { pointer: "/field_from_housera", code: "invalid", detail: "Valoare neacceptată." },
      { pointer: "/other_field", code: "missing" },
    ] })]);
    const e = (await c.request("x").catch((x: HouseraError) => x)) as HouseraError;
    expect(e.message).toContain("field_from_housera: Valoare neacceptată.");
    expect(e.message).toContain("other_field: missing");
    expect(e.codes).toEqual(["invalid", "missing"]);
    expect(e.fields).toEqual(["field_from_housera", "other_field"]);
  });
  it("422 shows only the first six errors and the remaining count", async () => {
    const errors = Array.from({ length: 8 }, (_, i) => ({ pointer: `/field_${i + 1}`, code: `code_${i + 1}`, detail: `Explicația ${i + 1}` }));
    const { c } = client([res(422, { errors })]);
    const e = (await c.request("x").catch((x: HouseraError) => x)) as HouseraError;
    expect(e.message).toContain("field_1: Explicația 1");
    expect(e.message).toContain("field_6: Explicația 6");
    expect(e.message).not.toContain("Explicația 7");
    expect(e.message).toContain("și încă 2");
    expect(e.codes).toHaveLength(8);
    expect(e.fields).toHaveLength(8);
  });
  it.each(["listings/ref/HB-1-sale", "account/listings/another"])("422 pending_limit_reached on /listing explains the moderation queue for PUT %s", async (path) => {
    const { c, fetch } = client([res(422, { errors: [{ pointer: "/listing", code: "pending_limit_reached", detail: "Queue full" }] })]);
    const e = (await c.request(path, { method: "PUT" }).catch((x: HouseraError) => x)) as HouseraError;
    expect(e.message).toBe("Housera a refuzat anunțul.\nAnunț: Coada de moderare a contului Housera este plină. Reîncearcă după ce Housera aprobă o parte dintre anunțurile aflate în moderare.");
    expect(e.message).not.toContain("Queue full");
    expect(e.codes).toEqual(["pending_limit_reached"]);
    expect(e.fields).toEqual(["listing"]);
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("422 pending_limit_reached on another pointer keeps the Housera explanation even at /listing", async () => {
    const { c } = client([res(422, { errors: [{ pointer: "/floor", code: "pending_limit_reached", detail: "Explicația primită de la Housera." }] })]);
    const e = (await c.request("/listing", { method: "PUT" }).catch((x: HouseraError) => x)) as HouseraError;
    expect(e.message).toBe("Housera a refuzat anunțul.\nEtaj: Explicația primită de la Housera.");
    expect(e.codes).toEqual(["pending_limit_reached"]);
    expect(e.fields).toEqual(["floor"]);
  });
  it("429 waits Retry-After (max 60 s) and retries once", async () => {
    const { c, fetch, sleep } = client([res(429, {}, { "Retry-After": "120" }), res(200, { ok: 1 })]);
    await expect(c.request("x")).resolves.toEqual({ ok: 1 });
    expect(sleep).toHaveBeenCalledWith(60_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("429 twice fails as rate limited", async () => {
    const { c } = client([res(429, {}, { "Retry-After": "2" }), res(429, {}, { "Retry-After": "2" })]);
    expect(((await c.request("x").catch((x: HouseraError) => x)) as HouseraError).kind).toBe("rate_limited");
  });
  it("5xx and timeout are temporary", async () => {
    expect(((await client([res(503, {})]).c.request("x").catch((x: HouseraError) => x)) as HouseraError).kind).toBe("temporary");
    const fetch = vi.fn(async () => { throw new DOMException("t", "TimeoutError"); });
    const c = createHouseraClient({ key: KEY, baseUrl: BASE, fetch: fetch as never, sleep: async () => {} });
    expect(((await c.request("x").catch((x: HouseraError) => x)) as HouseraError).kind).toBe("temporary");
  });
  it("slows down when X-RateLimit-Remaining is low", async () => {
    const { c, sleep } = client([res(200, {}, { "X-RateLimit-Remaining": "3" }), res(200, {})]);
    await c.request("x");
    expect(sleep).not.toHaveBeenCalled();
    await c.request("x");
    expect(sleep).toHaveBeenCalledOnce();
  });
});
