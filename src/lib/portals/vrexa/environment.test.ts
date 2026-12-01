import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { vrexaConnectionEnv, vrexaSettingsForSave, VREXA_NO_PRODUCTION_URL } from "./config";
import { vrexaCursor, syncVrexaMessages, type VrexaSyncDeps } from "./messages";
import { withdrawVrexa, type VrexaOffer, type VrexaPublishClient } from "./publish";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  const build = () => {
    const self: Record<string, unknown> = {};
    self["middleware"] = () => self;
    self["inputValidator"] = () => self;
    self["handler"] = (fn: unknown) => fn;
    return self;
  };
  return { ...actual, createServerFn: () => build() };
});
vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));
vi.mock("@/lib/portals/crypto.server", () => ({ encryptPortalCredential: () => "encrypted", decryptPortalCredential: () => "fixture" }));
vi.mock("@/lib/portals/imospot-key-request.server", () => ({ retryPendingKeyRequests: vi.fn() }));

let row: Record<string, unknown> | null = null;
const updates = vi.fn();
const inserts = vi.fn();
const upserts = vi.fn();
function chain(table: string) {
  const q: Record<string, unknown> = {};
  for (const key of ["select", "eq"]) q[key] = () => q;
  q["maybeSingle"] = async () => ({ data: row, error: null });
  q["update"] = (patch: unknown) => { updates(table, patch); return q; };
  q["insert"] = (patch: unknown) => { inserts(table, patch); return q; };
  q["upsert"] = (patch: unknown) => { upserts(table, patch); return q; };
  q["then"] = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null });
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: chain } }));
const save = async (vrexaEnv?: "test" | "production") => {
  const { savePortalConnectionCore } = await import("@/lib/portals.functions");
  return savePortalConnectionCore({ organizationId: "fixture-org", actorId: "fixture-admin", data: { portalId: "vrexa", ...(vrexaEnv ? { vrexaEnv } : {}) } });
};

beforeEach(() => {
  row = { id: "connection", activated: true, settings: { vrexa_env: "test", vrexa_messages_cursor: { test: "40", production: "8" } } };
  updates.mockClear(); inserts.mockClear(); upserts.mockClear();
  vi.stubEnv("VREXA_ENV", "test");
  vi.stubEnv("VREXA_PRODUCTION_URL", "https://production.vrexa.invalid");
});
afterEach(() => vi.unstubAllEnvs());

describe("mediul Vrexa la salvarea conexiunii", () => {
  it("alegerea producție înlocuiește testul salvat și păstrează ambele cursoare", async () => {
    const network = vi.spyOn(globalThis, "fetch");
    await save("production");
    expect(updates).toHaveBeenCalledTimes(1);
    expect(updates).toHaveBeenCalledWith("portal_connections", expect.objectContaining({ settings: { vrexa_env: "production", vrexa_messages_cursor: { test: "40", production: "8" }, allow_live: true } }));
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  });
  it("alegerea test înlocuiește producția chiar când VREXA_ENV este production", async () => {
    row = { id: "connection", settings: { vrexa_env: "production" } };
    vi.stubEnv("VREXA_ENV", "production");
    await save("test");
    expect(updates).toHaveBeenCalledWith("portal_connections", expect.objectContaining({ settings: expect.objectContaining({ vrexa_env: "test" }) }));
  });
  it.each(["test", "production"] as const)("conexiunile noi folosesc producția chiar cu VREXA_ENV=%s", async (mode) => {
    row = null;
    vi.stubEnv("VREXA_ENV", mode);
    await save();
    expect(inserts).toHaveBeenCalledWith("portal_connections", expect.objectContaining({ settings: expect.objectContaining({ vrexa_env: "production" }) }));
  });
  it("o conexiune nouă pornește pe producție chiar dacă SuperAdmin trimite test", async () => {
    row = null;
    await save("test");
    expect(inserts).toHaveBeenCalledWith("portal_connections", expect.objectContaining({ settings: expect.objectContaining({ vrexa_env: "production" }) }));
  });
  it("SuperAdmin păstrează testul existent la salvarea fără schimbarea selectorului", async () => {
    vi.stubEnv("VREXA_ENV", "production");
    await save();
    expect(updates).toHaveBeenCalledWith("portal_connections", expect.objectContaining({ settings: expect.objectContaining({ vrexa_env: "test" }) }));
  });
  it.each([true, false])("crearea prin activare (%s) pornește pe producție", async (activated) => {
    row = null;
    const { applyPortalActivationForOrg } = await import("@/lib/portals.functions");
    await applyPortalActivationForOrg({ organizationId: "fixture-org", actorId: "fixture-admin", portalId: "vrexa", activated });
    expect(upserts).toHaveBeenCalledWith("portal_connections", expect.objectContaining({ settings: { vrexa_env: "production", allow_live: activated } }));
  });
  it("activarea păstrează mediul test al conexiunii existente", async () => {
    const { applyPortalActivationForOrg } = await import("@/lib/portals.functions");
    await applyPortalActivationForOrg({ organizationId: "2fda8e02-0d9b-435a-8cf6-0be2309f44aa", actorId: "fixture-admin", portalId: "vrexa", activated: false });
    expect(upserts).toHaveBeenCalledWith("portal_connections", expect.objectContaining({ settings: expect.objectContaining({ vrexa_env: "test" }) }));
  });
  it.each(["", "invalid", "http://vrexa.invalid", "https://user:password@vrexa.invalid"])("producția fără URL HTTPS valid (%s) refuză salvarea fără cereri", async (url) => {
    vi.stubEnv("VREXA_PRODUCTION_URL", url);
    const network = vi.spyOn(globalThis, "fetch");
    await expect(save("production")).rejects.toThrow(VREXA_NO_PRODUCTION_URL);
    expect(updates).not.toHaveBeenCalled();
    expect(inserts).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  });
  it("salvarea altor câmpuri fără alegere nouă păstrează mediul conexiunii", () => {
    expect(vrexaSettingsForSave({ vrexa_env: "production" }, undefined, { VREXA_ENV: "test", VREXA_PRODUCTION_URL: "https://vrexa.invalid" })["vrexa_env"]).toBe("production");
  });
});

describe("schimbarea mediului nu transferă datele vechi", () => {
  it("preluarea mesajelor folosește cursorul noului mediu, păstrând cursorul vechi", async () => {
    const settings = vrexaSettingsForSave({ vrexa_env: "test", vrexa_messages_cursor: { test: "40", production: "8" } }, "production", { VREXA_PRODUCTION_URL: "https://vrexa.invalid" });
    const fetchPage = vi.fn(async () => ({ ok: true as const, status: 200, data: { items: [], next: "9", hasMore: false } }));
    const deps: VrexaSyncDeps = {
      env: vrexaConnectionEnv(settings, {}), organizationId: "org", settings, fetchPage, now: () => Date.parse("2026-12-01T07:16:00Z"),
      saveSettings: async (patch) => { Object.assign(settings, patch); },
      findOffer: async () => null, insertMessage: async () => null, findPendingReply: async () => null,
      confirmReply: async () => undefined, loadLink: async () => null, createLead: async () => "lead",
      saveLink: async () => undefined, appendNote: async () => undefined, notify: async () => undefined,
      unmatched: async () => undefined,
    };
    await syncVrexaMessages(deps);
    expect(fetchPage).toHaveBeenCalledExactlyOnceWith("8");
    expect(vrexaCursor(settings, "test")).toBe("40");
    expect(vrexaCursor(settings, "production")).toBe("9");
  });
  it("anunțurile din test nu sunt retrase prin conexiunea de producție", async () => {
    const old: VrexaOffer = { env: "test", external_id: "OLD-V", reference: "OLD-V", id: "old", transaction: "sale", url: "", vrexa_id: "old", status: "active", rejection_reason: null, body_hash: null, photos_hash: null };
    const client: VrexaPublishClient = { put: vi.fn(), get: vi.fn(), del: vi.fn() };
    expect(await withdrawVrexa([old], "production", client, "2026-12-01T07:16:00Z")).toEqual({ offers: [], actions: [] });
    expect(client.put).not.toHaveBeenCalled(); expect(client.get).not.toHaveBeenCalled(); expect(client.del).not.toHaveBeenCalled();
    expect(old.status).toBe("active");
  });
});