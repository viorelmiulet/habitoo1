// SA2 — uneltele de portaluri ale administratorului de platformă, chemate de telefon: refuz pentru orice cont care nu
// este superadmin înaintea oricărei citiri, cheia arătată o singură dată și absentă din jurnale, secretele necitibile,
// revocarea și celelalte acțiuni cu întrebare numai cu confirmare, și contractul (numai adăugiri). Baza de date și
// nucleele site-ului sunt simulate: nicio cheie reală, niciun portal sau import real, niciun apel către portaluri.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schemas from "@/lib/api-schemas/mobile-platform-portals";
import { contractBreaks, type ContractOp } from "@/lib/mobile-contract-compare";

const ORG = "55555555-5555-4555-8555-555555555555";
const ME = "66666666-6666-4666-8666-666666666666";
const KEY_ID = "77777777-7777-4777-8777-777777777777";
const OTHER_KEY = "88888888-8888-4888-8888-888888888888";
const BASE = "https://crm.example.com";
// Valori inventate, recognoscibile: dacă apar unde nu trebuie, testul le vede.
const NEW_KEY = "hbpk_live_CHEIE_INVENTATA_DE_TEST_0001";
const SAVED_SECRET = "PAROLA_SALVATA_INVENTATA_0002";
const TYPED_SECRET = "PAROLA_NOUA_INVENTATA_0003";

const cores = vi.hoisted(() => ({
  hub: vi.fn(), orgs: vi.fn(), activate: vi.fn(), saveConnection: vi.fn(), test: vi.fn(), disconnect: vi.fn(), issue: vi.fn(), revokeHub: vi.fn(), relay: vi.fn(),
  feedList: vi.fn(), feedCreateKey: vi.fn(), feedRevoke: vi.fn(), feedCreate: vi.fn(), feedUpdate: vi.fn(),
  apiList: vi.fn(), apiSave: vi.fn(), apiGenerate: vi.fn(), apiRevoke: vi.fn(), apiLogs: vi.fn(),
  hookRead: vi.fn(), hookAct: vi.fn(), sandboxReset: vi.fn(), sandboxActivity: vi.fn(), deleteSummary: vi.fn(), deletePortal: vi.fn(),
  impersonation: vi.fn(), logs: vi.fn(), logOps: vi.fn(), google: vi.fn(), googleSave: vi.fn(), keySettings: vi.fn(), noticeSettings: vi.fn(), saveEmail: vi.fn(), immoflux: vi.fn(),
}));
vi.mock("@tanstack/react-start", async (original) => ({ ...(await original<typeof import("@tanstack/react-start")>()), createServerFn: () => { const b = { middleware: () => b, inputValidator: () => b, handler: (fn: unknown) => fn }; return b; } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/portals.functions", () => ({
  portalHubForOrg: cores.hub, listPortalOrganizationsCore: cores.orgs, applyPortalActivationForOrg: cores.activate, savePortalConnectionCore: cores.saveConnection, testPortalConnectionCore: cores.test,
  disconnectPortalCore: cores.disconnect, issuePortalApiKeyCore: cores.issue, revokePortalApiKeyCore: cores.revokeHub, checkPortalRelayIpCore: cores.relay,
}));
vi.mock("@/lib/site-feed/index-keys-admin.server", () => ({ listPortalIndexKeysCore: cores.feedList, createPortalIndexKeyCore: cores.feedCreateKey, revokePortalIndexKeyCore: cores.feedRevoke }));
vi.mock("@/lib/dynamic-feed-portals.server", () => ({ createDynamicFeedPortalCore: cores.feedCreate, updateDynamicFeedPortalCore: cores.feedUpdate }));
vi.mock("@/lib/partner-api/admin.server", () => ({ listPartnerPortalsCore: cores.apiList, savePartnerPortalCore: cores.apiSave, generatePartnerApiKeyCore: cores.apiGenerate, revokePartnerApiKeyCore: cores.apiRevoke, listPartnerApiLogsCore: cores.apiLogs }));
vi.mock("@/lib/partner-api/webhook-admin.server", () => ({ partnerWebhookOverviewCore: cores.hookRead, partnerWebhookActionCore: cores.hookAct }));
vi.mock("@/lib/partner-api/sandbox-admin.server", () => ({ resetPartnerSandboxCore: cores.sandboxReset, partnerSandboxActivityCore: cores.sandboxActivity }));
vi.mock("@/lib/partner-api/portal-delete.server", () => ({ PORTAL_LOGO_BUCKET: "feed-portal-logos", partnerPortalDeletionSummaryCore: cores.deleteSummary, deletePartnerPortalCore: cores.deletePortal }));
vi.mock("@/lib/impersonation.functions", () => ({ assertNoActiveImpersonation: cores.impersonation }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }) }) } } }));
vi.mock("@/lib/portal-logs.server", () => ({ queryPortalLogs: cores.logs, listPortalLogOperations: cores.logOps }));
vi.mock("@/lib/google-business/google-business.server", () => ({ loadGooglePostsSetting: cores.google, saveGooglePostsSettingCore: cores.googleSave }));
vi.mock("@/lib/portals/imospot-key-request.server", () => ({ loadKeyRequestSettings: cores.keySettings }));
vi.mock("@/lib/portals/activation-notice.server", () => ({ loadActivationNoticeSettings: cores.noticeSettings }));
vi.mock("@/lib/portals/platform-settings.server", () => ({ savePlatformEmailSettingsCore: cores.saveEmail }));
vi.mock("@/lib/property-import/immoflux/api-import-list.server", () => ({ listImmofluxImportsCore: cores.immoflux }));

import { ACTIVATION_CHOICES, CONFIRM_FIRST, KEY_ONCE, LOG_RESPONSE_MAX, TYPE_FIRST, apiForm, type ApiPortal } from "@/lib/mobile-platform-portals";
import { mobilePlatformPortalLogoStart, mobilePlatformPortalTool, mobilePlatformPortalToolAct, type ToolActAsk, type ToolAsk } from "@/lib/mobile-platform-portals.server";

type Account = "superadmin" | "administrator de agenție" | "agent" | "cont fără drepturi";
const ROLE: Record<Account, { data: unknown; error: { message: string } | null }> = {
  superadmin: { data: true, error: null },
  "administrator de agenție": { data: false, error: null },
  agent: { data: false, error: null },
  "cont fără drepturi": { data: null, error: { message: "permission denied" } },
};
const OTHERS: Account[] = ["administrator de agenție", "agent", "cont fără drepturi"];

/** O bază de date simulată: agenția, starea releului, descrierea unui portal și depozitul de sigle. */
function fakeDb(account: Account, files: { name: string; metadata: { size: number; mimetype: string } }[] = []) {
  const from = vi.fn((table: string) => {
    const q: Record<string, unknown> = {};
    for (const method of ["select", "eq", "order", "limit"]) q[method] = () => q;
    q["maybeSingle"] = async () => ({ data: table === "organizations" ? { id: ORG, name: "Agenția Probă" } : table === "portal_relay_health" ? { responding: true, last_checked_at: "2027-01-02T08:00:00.000Z", paused_until: null } : { public_description: "Descriere inventată." }, error: null });
    return q;
  });
  const removed: string[][] = [];
  const signed: string[] = [];
  const storage = {
    from: vi.fn(() => ({
      createSignedUploadUrl: async (path: string) => (signed.push(path), { data: { signedUrl: `https://storage.invalid/upload/${path}?token=t` }, error: null }),
      list: async () => ({ data: files, error: null }),
      remove: async (paths: string[]) => (removed.push(paths), { data: [], error: null }),
    })),
  };
  const rpc = vi.fn(async (name: string) => (name === "is_superadmin" ? ROLE[account] : { data: null, error: null }));
  return { db: { from, rpc, storage } as never, from, rpc, removed, signed };
}

function hubItem(over: Record<string, unknown> = {}, connection: Record<string, unknown> = {}) {
  return {
    portal: {
      id: "imo24", display_name: "imo24.ro", description: "", logo: "I2", status: "available", directions: ["habitoo_to_portal"], authentication: ["portal_api_key", "habitoo_api_key"], capabilities: ["publish_listing", "test_connection"],
      configuration_schema: { fields: [{ key: "account", label: "ID cont", target: "external_account_id" }, { key: "api_key", label: "Cheie API", secret: true, target: "credentials" }, { key: "hook", label: "Secret webhook", secret: true, target: "webhook_secret" }] },
      notes: "Notă inventată.",
    },
    connection: { exists: true, status: "connected", direction: "habitoo_to_portal", authenticationMode: "portal_api_key", externalAccountId: "CONT-1", hasPortalCredential: true, hasWebhookSecret: false, endpointUrl: null, allowLiveRequests: true, activated: true, lastSyncAt: "2027-01-02T08:00:00.000Z", lastSyncStatus: "success", lastSyncError: null, ...connection },
    keys: [{ id: KEY_ID, label: "Cheie imo24", keyPrefix: "hb24_abcd", scopes: ["feed:read"], status: "active", lastUsedAt: null, requestCount: 3, createdAt: "2026-12-01T08:00:00.000Z" }],
    listings: { published: 4, failed: 1, pending: 0 }, eligibleProperties: 9, feedUrl: "https://feed.invalid/agentie", feedUrlCsv: null, feedOnly: false, supportsConnectionTest: true, supportsFeedPreview: false, keysAllowed: true, indexOnly: false, hasConnectionFields: true, indexStatus: null,
    feed: { ok: true, apiVersion: "1.0", properties: 9, agents: 2, selected: null, excluded: null }, oauth: null,
    ...over,
  };
}
const apiPortal = (over: Partial<ApiPortal> = {}): ApiPortal => ({ slug: "portal-proba", display_name: "Portal Probă", website: "https://portal.example", logo_path: null, logo_url: null, xml_enabled: false, propertybook_xml_enabled: false, active: true, show_public: false, integration_mode: "api", rate_limit_per_minute: 120, activation_mode: "approval", activation_config: {}, agency_visible: true, ...over });
const apiKey = (over: Record<string, unknown> = {}) => ({ id: KEY_ID, portal: "portal-proba", prefix: "hbpk_live_", last4: "0001", environment: "live", status: "active", created_at: "2026-12-01T08:00:00.000Z", last_used_at: null, ...over });
const feedPortal = (over: Record<string, unknown> = {}) => ({ portal: "portal-feed", prefix: "hbpf_", displayName: "Portal Feed", dynamic: true, active: true, showPublic: false, xmlEnabled: false, propertybookXmlEnabled: false, indexUrl: "https://www.example.com/api/public/feed/portal-feed/index/{indexKey}", keys: [{ id: KEY_ID, prefix: "hbpf_", last4: "9f3a", status: "active", last_used_at: null }], legacy: null, ...over });

const TOOLS: ToolAsk[] = [
  { tool: "agencies" }, { tool: "agency", agencyId: ORG }, { tool: "agency-portal", agencyId: ORG, id: "imo24" }, { tool: "feed" }, { tool: "feed-portal", id: "portal-feed" }, { tool: "api" },
  { tool: "api-portal", id: "portal-proba" }, { tool: "api-logs" }, { tool: "settings" }, { tool: "logs" }, { tool: "immoflux" },
];
const ACTIONS: ToolActAsk[] = [
  { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "activate" }, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "deactivate", confirmed: true },
  { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "connection", values: { api_key: TYPED_SECRET } }, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "test" },
  { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "disconnect", confirmed: true }, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "key", values: { label: "Cheie nouă" } },
  { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "revoke", target: KEY_ID, confirmed: true },
  { tool: "feed", action: "feed-new", values: { display_name: "Portal Nou", slug: "portal-nou", website: "https://nou.example" } },
  { tool: "feed-portal", id: "portal-feed", action: "inactive" }, { tool: "feed-portal", id: "portal-feed", action: "show-public" }, { tool: "feed-portal", id: "portal-feed", action: "description", values: { public_description: "Text" } },
  { tool: "feed-portal", id: "portal-feed", action: "generate" }, { tool: "feed-portal", id: "portal-feed", action: "revoke", target: KEY_ID, confirmed: true },
  { tool: "api", action: "api-new", values: { display_name: "Portal Nou", slug: "portal-nou", website: "https://nou.example" } }, { tool: "api-portal", id: "portal-proba", action: "api-edit", values: {} },
  { tool: "api-portal", id: "portal-proba", action: "generate-test" }, { tool: "api-portal", id: "portal-proba", action: "generate-live" }, { tool: "api-portal", id: "portal-proba", action: "revoke", target: KEY_ID, confirmed: true },
  { tool: "api-portal", id: "portal-proba", action: "webhook-test" }, { tool: "api-portal", id: "portal-proba", action: "webhook-reactivate" }, { tool: "api-portal", id: "portal-proba", action: "sandbox-reset", confirmed: true },
  { tool: "api-portal", id: "portal-proba", action: "delete", confirmed: true, typed: "portal-proba" },
  { tool: "settings", action: "relay-check" }, { tool: "settings", action: "google", values: { mode: "on" } }, { tool: "settings", action: "key-request:imospot", values: { to: "a@example.com", from: "b@example.com", cc: "c@example.com" } },
  { tool: "settings", action: "notice:propertybook-ro", values: { to: "", from: "b@example.com", cc: "c@example.com" } },
];
const WRITES = ["activate", "saveConnection", "test", "disconnect", "issue", "revokeHub", "relay", "feedCreateKey", "feedRevoke", "feedCreate", "feedUpdate", "apiSave", "apiGenerate", "apiRevoke", "hookAct", "sandboxReset", "deletePortal", "googleSave", "saveEmail"] as const;
const status = (problem: unknown) => (problem as { status?: number }).status;
const failure = async (work: Promise<unknown>) => work.then(() => null, (problem: unknown) => problem as Error & { status?: number });
const apiValues = (over: Record<string, string> = {}) => ({ ...Object.fromEntries(apiForm(null).sections.flatMap((s) => s.fields).map((f) => [f.key, f.value])), display_name: "Portal Nou", slug: "portal-nou", website: "https://nou.example", ...over });

let logged: string[] = [];
beforeEach(() => {
  for (const fn of Object.values(cores)) fn.mockReset();
  logged = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(JSON.stringify(args)));
  // Nucleele care scriu răspund ca pe site; fiecare test care verifică un răspuns anume și-l pune singur.
  for (const name of WRITES) cores[name].mockResolvedValue({ ok: true });
  cores.impersonation.mockResolvedValue(undefined);
  cores.orgs.mockResolvedValue([{ id: ORG, name: "Agenția Probă" }]);
  cores.hub.mockResolvedValue([hubItem()]);
  cores.feedList.mockResolvedValue([feedPortal()]);
  cores.apiList.mockResolvedValue({ portals: [apiPortal()], keys: [apiKey(), apiKey({ id: OTHER_KEY, portal: "alt-portal" })] });
  cores.apiLogs.mockResolvedValue({ rows: [], total: 0 });
  // Nucleul site-ului întoarce webhookul fără secret; aici îl punem intenționat, ca să vedem că nu trece mai departe.
  cores.hookRead.mockResolvedValue({ webhook: { url: "https://hook.example/primire", status: "active", consecutive_failures: 0, last_success_at: null, secret: SAVED_SECRET }, deliveries: { data: [] } });
  cores.sandboxActivity.mockResolvedValue([]);
  cores.deleteSummary.mockResolvedValue({});
  cores.logs.mockResolvedValue({ rows: [], total: 0, page: 1, pageSize: 50 });
  cores.logOps.mockResolvedValue(["publish", "withdraw"]);
  cores.google.mockResolvedValue({ mode: "selected", organizationIds: [ORG] });
  cores.keySettings.mockResolvedValue({ to: "chei@example.com", from: "noreply@example.com", cc: "" });
  cores.noticeSettings.mockResolvedValue({ to: "", from: "noreply@example.com", cc: "" });
  cores.immoflux.mockResolvedValue([]);
});

describe("SA2 numai superadminul: refuz înaintea oricărei citiri", () => {
  for (const account of OTHERS) {
    it(`${account}: niciun ecran al uneltelor de portaluri`, async () => {
      for (const ask of TOOLS) {
        const { db, from } = fakeDb(account);
        const problem = await failure(mobilePlatformPortalTool(db, BASE, ask));
        expect([ask.tool, status(problem), problem?.message]).toEqual([ask.tool, 403, "Acces rezervat administratorului platformei."]);
        expect(from).not.toHaveBeenCalled();
      }
      for (const fn of Object.values(cores)) expect(fn).not.toHaveBeenCalled();
    });
    it(`${account}: nicio acțiune, nicio cheie, nicio siglă`, async () => {
      for (const ask of ACTIONS) {
        const { db, from } = fakeDb(account);
        const problem = await failure(mobilePlatformPortalToolAct(db, ME, BASE, ask));
        expect([ask.tool, ask.action, status(problem)]).toEqual([ask.tool, ask.action, 403]);
        expect(from).not.toHaveBeenCalled();
      }
      const { db, signed } = fakeDb(account);
      expect(status(await failure(mobilePlatformPortalLogoStart(db, { slug: "portal-proba" })))).toBe(403);
      expect(signed).toEqual([]);
      for (const fn of Object.values(cores)) expect(fn).not.toHaveBeenCalled();
    });
  }
  it("fiecare acțiune din listă există pentru superadmin (lista de refuzuri acoperă tot ce se poate face)", async () => {
    cores.test.mockResolvedValue({ ok: true, live: true, detail: null, feed: null });
    cores.issue.mockResolvedValue({ ok: true, key: NEW_KEY, prefix: "hb24_", feedUrl: null });
    cores.feedCreate.mockResolvedValue({ key: NEW_KEY });
    cores.feedCreateKey.mockResolvedValue({ key: NEW_KEY });
    cores.apiGenerate.mockResolvedValue({ key: NEW_KEY });
    cores.deletePortal.mockResolvedValue({ ok: true, deleted: {}, logo_removed: true });
    cores.relay.mockResolvedValue({ ok: true, ip: "192.0.2.10", expected: true });
    for (const ask of ACTIONS) {
      const values = ask.action === "api-new" ? apiValues() : ask.action === "api-edit" ? apiValues({ slug: "" }) : ask.values;
      const result = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { ...ask, ...(values ? { values } : {}) });
      expect([ask.action, typeof result.message]).toEqual([ask.action, "string"]);
    }
    for (const name of WRITES) expect(cores[name], name).toHaveBeenCalled();
  });
  it("cât administratorul lucrează pe site în contul cuiva, nicio acțiune nu trece", async () => {
    cores.impersonation.mockRejectedValue(new Error("Închide întâi sesiunea din contul utilizatorului."));
    const problem = await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "generate-live" }));
    expect(status(problem)).toBe(409);
    expect(cores.apiGenerate).not.toHaveBeenCalled();
  });
});

describe("SA2 cheia nouă: arătată o singură dată, nicăieri altundeva", () => {
  it("cheia API vine numai în `secret`, cu avertismentul site-ului; ecranul de lângă ea nu o conține", async () => {
    cores.apiGenerate.mockResolvedValue({ key: NEW_KEY });
    const result = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "generate-live" });
    expect(cores.apiGenerate).toHaveBeenCalledWith(expect.anything(), ME, { portal: "portal-proba", environment: "live" });
    expect(result.secret).toMatchObject({ title: "Cheia API nouă", warning: KEY_ONCE, value: NEW_KEY });
    expect(JSON.stringify(result.view)).not.toContain(NEW_KEY);
    expect(JSON.stringify({ ...result, secret: null })).not.toContain(NEW_KEY);
    expect(schemas.PortalToolAct.safeParse(result).success).toBe(true);
  });
  it("o citire de după nu mai poate arăta cheia: ecranul are numai prefixul și ultimele caractere", async () => {
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-portal", id: "portal-proba" });
    const keys = view.sections.flatMap((s) => s.items).filter((i) => i.kind === "key");
    expect(keys.map((k) => k.label)).toEqual(["hbpk_live_…0001"]);
    expect(JSON.stringify(view)).not.toContain(NEW_KEY);
    // Schema ecranului nu are niciun loc pentru o cheie în clar: `secret` există numai în răspunsul acțiunii.
    expect(Object.keys(schemas.PortalToolView.shape)).not.toContain("secret");
  });
  it("cheia nu ajunge în jurnalele serverului, la nicio unealtă care creează chei", async () => {
    cores.apiGenerate.mockResolvedValue({ key: NEW_KEY });
    cores.feedCreateKey.mockResolvedValue({ key: NEW_KEY });
    cores.feedCreate.mockResolvedValue({ key: NEW_KEY });
    cores.issue.mockResolvedValue({ ok: true, key: NEW_KEY, prefix: "hb24_", feedUrl: `https://feed.invalid/${NEW_KEY}` });
    const asks: ToolActAsk[] = [
      { tool: "api-portal", id: "portal-proba", action: "generate-test" }, { tool: "feed-portal", id: "portal-feed", action: "generate" },
      { tool: "feed", action: "feed-new", values: { display_name: "Portal Nou", slug: "portal-nou", website: "https://nou.example" } }, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "key", values: { label: "Cheie nouă" } },
    ];
    for (const ask of asks) {
      const result = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, ask);
      expect([ask.action, result.secret?.value]).toEqual([ask.action, NEW_KEY]);
      expect(JSON.stringify(result.view), ask.action).not.toContain(NEW_KEY);
    }
    expect(logged.join("\n")).not.toContain(NEW_KEY);
    expect(readFileSync("src/lib/mobile-platform-portals.server.ts", "utf8")).not.toMatch(/console\.|logOperation|audit_logs/);
  });
  it("linkul de feed cu cheia vine tot o singură dată, lângă cheie", async () => {
    cores.issue.mockResolvedValue({ ok: true, key: NEW_KEY, prefix: "hb24_", feedUrl: `https://feed.invalid/${NEW_KEY}` });
    const result = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "key", values: { label: "Cheie nouă" } });
    expect(cores.issue).toHaveBeenCalledWith({ organizationId: ORG, actorId: ME, portalId: "imo24", label: "Cheie nouă" });
    expect(result.secret?.extra).toEqual([{ label: "Adresa feedului cu cheia", value: `https://feed.invalid/${NEW_KEY}` }]);
  });
  it("cheia unui portal dezactivat sau doar cu feed nu se poate cere; numele cheii este verificat", async () => {
    cores.apiList.mockResolvedValue({ portals: [apiPortal({ integration_mode: "feed" })], keys: [] });
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-portal", id: "portal-proba" });
    expect(view.sections.flatMap((s) => s.items).filter((i) => i.id.startsWith("generate")).map((i) => i.refusal)).toEqual(["Activează modul API pentru portal.", "Activează modul API pentru portal."]);
    const problem = await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "key", values: { label: "x" } }));
    expect(status(problem)).toBe(400);
    expect(cores.issue).not.toHaveBeenCalled();
  });
});

describe("SA2 secretele salvate: se înlocuiesc, nu se citesc", () => {
  it("ecranul portalului spune numai „Setat” sau „Nesetat”", async () => {
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24" });
    const config = view.sections.find((s) => s.title === "Configurare");
    expect(config?.items.filter((i) => i.kind === "line").map((i) => [i.label, i.value])).toEqual([["ID cont", "CONT-1"], ["Cheie API", "Setat"], ["Secret webhook", "Nesetat"]]);
    expect(schemas.PortalToolView.safeParse(view).success).toBe(true);
  });
  it("formularul aduce secretele goale, cu `set`; valoarea neschimbată nu se trimite", async () => {
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", form: "connection" });
    const fields = view.form?.sections.flatMap((s) => s.fields) ?? [];
    expect(fields.map((f) => [f.key, f.kind, f.value, f.set])).toEqual([["account", "text", "CONT-1", null], ["api_key", "secret", "", true], ["hook", "secret", "", false]]);
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "connection", values: { account: "CONT-2", api_key: "", hook: "" } });
    expect(cores.saveConnection).toHaveBeenCalledWith({ organizationId: ORG, actorId: ME, data: { portalId: "imo24", externalAccountId: "CONT-2" } });
  });
  it("un secret nou îl înlocuiește pe cel vechi și nu se întoarce în răspuns sau în jurnale", async () => {
    const result = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "connection", values: { account: "CONT-1", api_key: TYPED_SECRET, hook: "" } });
    expect(cores.saveConnection).toHaveBeenCalledWith({ organizationId: ORG, actorId: ME, data: { portalId: "imo24", externalAccountId: "CONT-1", credential: TYPED_SECRET } });
    expect(JSON.stringify(result)).not.toContain(TYPED_SECRET);
    expect(result.secret).toBeNull();
    expect(logged.join("\n")).not.toContain(TYPED_SECRET);
  });
  it("adresa feedului iMove poartă cheia portalului și nu ajunge pe telefon", async () => {
    cores.hub.mockResolvedValue([hubItem({ portal: { ...hubItem().portal, id: "imove", display_name: "iMove" }, feedUrl: `https://feed.invalid/imove?key=${SAVED_SECRET}`, feedUrlCsv: `https://feed.invalid/imove.csv?key=${SAVED_SECRET}` })]);
    for (const ask of [{ tool: "agency", agencyId: ORG }, { tool: "agency-portal", agencyId: ORG, id: "imove" }, { tool: "agency-portal", agencyId: ORG, id: "imove", form: "connection" }] as ToolAsk[])
      expect(JSON.stringify(await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, ask))).not.toContain(SAVED_SECRET);
  });
  it("secretul webhookului nu trece de server, nici dacă citirea l-ar aduce", async () => {
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-portal", id: "portal-proba" });
    expect(JSON.stringify(view)).toContain("https://hook.example/primire");
    expect(JSON.stringify(view)).not.toContain(SAVED_SECRET);
  });
  it("„Setări portaluri” nu citește și nu arată chei: numai dacă cheile Google sunt adăugate", async () => {
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "settings" });
    expect(view.sections.map((s) => s.title)).toEqual(["Postări pe Google", "IP fix pentru portaluri", "Cereri de cheie Imospot", "Cereri de cheie VDI.ro", "Cereri de cheie Vrexa.ro", "Cereri de activare PropertyBook"]);
    expect(view.sections[0]?.items[0]?.label).toBe("Cheile clientului Google pentru profiluri nu sunt adăugate încă. Până atunci cardul rămâne ascuns, orice ai alege aici.");
    expect(JSON.stringify(view)).not.toMatch(/GOOGLE_BUSINESS|client_secret/i);
  });
  it("nicio schemă de citire nu are câmp pentru parole, chei sau tokenuri", () => {
    const keys = JSON.stringify(Object.keys(schemas.PortalToolView.shape));
    expect(keys).not.toMatch(/password|parola|apiKey|api_key|token|secret|credential/i);
  });
});

describe("SA2 acțiunile cu întrebare: numai cu confirmare", () => {
  const needs: ToolActAsk[] = [
    { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "deactivate" }, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "disconnect" }, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "revoke", target: KEY_ID },
    { tool: "feed-portal", id: "portal-feed", action: "revoke", target: KEY_ID }, { tool: "api-portal", id: "portal-proba", action: "revoke", target: KEY_ID }, { tool: "api-portal", id: "portal-proba", action: "sandbox-reset" },
    { tool: "api-portal", id: "portal-proba", action: "delete", typed: "portal-proba" },
  ];
  it("fără `confirmed`, serverul refuză și nu schimbă nimic", async () => {
    for (const ask of needs) {
      for (const confirmed of [undefined, false]) {
        const problem = await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { ...ask, ...(confirmed === undefined ? {} : { confirmed }) }));
        expect([ask.tool, ask.action, status(problem), problem?.message]).toEqual([ask.tool, ask.action, 400, CONFIRM_FIRST]);
      }
    }
    for (const name of WRITES) expect(cores[name], name).not.toHaveBeenCalled();
  });
  it("fiecare dintre ele are pe ecran întrebarea site-ului", async () => {
    const hub = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24" });
    const api = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-portal", id: "portal-proba" });
    const feed = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "feed-portal", id: "portal-feed" });
    const asks = (view: typeof hub) => Object.fromEntries(view.sections.flatMap((s) => s.items).filter((i) => i.ask).map((i) => [i.id, i.ask?.question]));
    expect(asks(hub)).toEqual({ deactivate: "Dezactivezi portalul pentru agenție?", disconnect: "Deconectezi portalul?", revoke: "Revoci cheia?" });
    expect(asks(api)).toEqual({ revoke: "Revoci cheia API?", "sandbox-reset": "Resetezi datele demo?", delete: "Ștergi definitiv Portal Probă?" });
    expect(asks(feed)).toEqual({ revoke: "Revoci hbpf_…9f3a?" });
  });
  it("revocarea confirmată trece o singură dată, numai pentru cheia portalului deschis", async () => {
    const done = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "revoke", target: KEY_ID, confirmed: true });
    expect([done.done, done.message]).toEqual([true, "Cheia API a fost revocată."]);
    expect(cores.apiRevoke).toHaveBeenCalledTimes(1);
    expect(cores.apiRevoke).toHaveBeenCalledWith(expect.anything(), KEY_ID);
    // Cheia altui portal nu se poate revoca de aici.
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "revoke", target: OTHER_KEY, confirmed: true })))).toBe(404);
    expect(cores.apiRevoke).toHaveBeenCalledTimes(1);
  });
  it("o cheie deja revocată nu se mai revocă și nu mai are întrebare", async () => {
    cores.apiList.mockResolvedValue({ portals: [apiPortal()], keys: [apiKey({ status: "revoked" })] });
    const result = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "revoke", target: KEY_ID, confirmed: true });
    expect([result.done, result.message]).toEqual([false, "Cheia era deja revocată."]);
    expect(cores.apiRevoke).not.toHaveBeenCalled();
    expect(result.view?.sections.flatMap((s) => s.items).find((i) => i.kind === "key")?.ask).toBeNull();
  });
  it("cheile de index și cheile Habitoo ale unei agenții se revocă prin nucleele site-ului", async () => {
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "feed-portal", id: "portal-feed", action: "revoke", target: KEY_ID, confirmed: true });
    expect(cores.feedRevoke).toHaveBeenCalledWith(expect.anything(), ME, { portal: "portal-feed", id: KEY_ID, legacy: false });
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "revoke", target: KEY_ID, confirmed: true });
    expect(cores.revokeHub).toHaveBeenCalledWith({ organizationId: ORG, actorId: ME, keyId: KEY_ID });
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "feed-portal", id: "portal-feed", action: "revoke", target: OTHER_KEY, confirmed: true })))).toBe(404);
  });
  it("activarea se face direct, ca pe site; dezactivarea și deconectarea cer confirmarea", async () => {
    cores.hub.mockResolvedValue([hubItem({}, { activated: false })]);
    const on = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "activate" });
    expect(on.message).toBe("Portalul este activat pentru agenție: își poate publica singură ofertele.");
    expect(cores.activate).toHaveBeenCalledWith({ organizationId: ORG, actorId: ME, portalId: "imo24", activated: true });
    // Deja în starea cerută: nu se mai scrie nimic.
    const same = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "deactivate", confirmed: true });
    expect(same.done).toBe(false);
    expect(cores.activate).toHaveBeenCalledTimes(1);
    cores.hub.mockResolvedValue([hubItem()]);
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "agency-portal", agencyId: ORG, id: "imo24", action: "disconnect", confirmed: true });
    expect(cores.disconnect).toHaveBeenCalledWith({ organizationId: ORG, actorId: ME, portalId: "imo24" });
  });
  it("ștergerea unui portal cere confirmarea și identificatorul scris exact; un portal integrat în cod nu are buton", async () => {
    const wrong = await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "delete", confirmed: true, typed: "portal-prob" }));
    expect([status(wrong), wrong?.message]).toEqual([400, TYPE_FIRST]);
    expect(cores.deletePortal).not.toHaveBeenCalled();
    cores.deletePortal.mockResolvedValue({ ok: true, deleted: {}, logo_removed: true });
    const gone = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "delete", confirmed: true, typed: "portal-proba" });
    expect([gone.gone, gone.view, gone.message]).toEqual([true, null, "Portalul Portal Probă a fost șters definitiv."]);
    expect(cores.deletePortal).toHaveBeenCalledWith(expect.anything(), expect.anything(), { slug: "portal-proba", confirmation: "portal-proba" });
    cores.apiList.mockResolvedValue({ portals: [apiPortal({ slug: "mvaimobiliare", display_name: "mvaimobiliare.ro" })], keys: [] });
    const builtin = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-portal", id: "mvaimobiliare" });
    expect(builtin.sections.flatMap((s) => s.items).some((i) => i.id === "delete")).toBe(false);
    const ask = (await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-portal", id: "mvaimobiliare" })).sections;
    expect(JSON.stringify(ask)).not.toContain("Ștergi definitiv");
  });
  it("o agenție sau un portal care nu există: 404, fără nicio scriere", async () => {
    expect(status(await failure(mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "agency-portal", agencyId: ORG, id: "portal-inexistent" })))).toBe(404);
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "alt-portal-x", action: "generate-live" })))).toBe(404);
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "ceva-necunoscut" })))).toBe(404);
    expect(cores.apiGenerate).not.toHaveBeenCalled();
  });
});

describe("SA2 „Portaluri API”: adăugare și editare", () => {
  it("câmpul „Activare”: prima opțiune este activarea directă, implicită la un portal nou", () => {
    expect(ACTIVATION_CHOICES.map((c) => c.label)).toEqual(["Direct de agenție, fără aprobare", "Cu confirmarea portalului"]);
    const fields = apiForm(null).sections.flatMap((s) => s.fields);
    expect(fields.find((f) => f.key === "activation_mode")).toMatchObject({ value: "approval", kind: "choice", choices: ACTIVATION_CHOICES });
    expect(fields.find((f) => f.key === "agency_visible")).toMatchObject({ value: "true", kind: "switch", label: "Vizibil agențiilor" });
    // Setările confirmării apar numai la felul cu confirmarea portalului.
    expect(fields.filter((f) => f.when).every((f) => f.when?.key === "activation_mode" && f.when.value === "portal_confirmation")).toBe(true);
    expect(fields.find((f) => f.key === "account_url")?.when).not.toBeNull();
  });
  it("un portal nou se salvează cu schema și nucleul paginii de pe site, ascuns agențiilor dacă așa s-a ales", async () => {
    const result = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api", action: "api-new", values: apiValues({ agency_visible: "false" }) });
    expect(result.message).toBe("Portalul API a fost adăugat.");
    expect(cores.apiSave).toHaveBeenCalledWith(expect.anything(), ME, expect.objectContaining({ editing: false, slug: "portal-nou", display_name: "Portal Nou", integration_mode: "api", rate_limit_per_minute: 120, activation_mode: "approval", agency_visible: false, active: true, logo_path: null }));
  });
  it("editarea păstrează identificatorul și sigla și nu acceptă un fel de activare necunoscut", async () => {
    cores.apiList.mockResolvedValue({ portals: [apiPortal({ logo_path: "portal-proba/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg" })], keys: [] });
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "api-edit", values: apiValues({ slug: "alt-identificator", display_name: "Portal Probă 2" }) });
    expect(cores.apiSave).toHaveBeenCalledWith(expect.anything(), ME, expect.objectContaining({ editing: true, slug: "portal-proba", display_name: "Portal Probă 2", logo_path: "portal-proba/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg" }));
    const problem = await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "api-edit", values: apiValues({ activation_mode: "self_service" }) }));
    expect([status(problem), problem?.message]).toEqual([400, "Verifică „Activare”."]);
    expect(cores.apiSave).toHaveBeenCalledTimes(1);
  });
  it("valorile greșite sunt refuzate înainte de orice scriere, cu numele câmpului", async () => {
    const wrong: [Record<string, string>, string][] = [
      [apiValues({ slug: "Portal Nou" }), "Identificatorul trebuie să aibă 2–40 de litere mici, cifre sau cratime."],
      [apiValues({ website: "nu-e-adresa" }), "Verifică „Site”: scrie adresa întreagă, cu https://."],
      [apiValues({ website: "http://nou.example" }), "Folosește o adresă HTTPS."],
      [apiValues({ rate_limit_per_minute: "0" }), "Verifică „Cereri pe minut / cheie”."],
      [apiValues({ display_name: "" }), "Verifică „Nume”."],
    ];
    for (const [values, message] of wrong) {
      const problem = await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api", action: "api-new", values }));
      expect([status(problem), problem?.message]).toEqual([400, message]);
    }
    expect(cores.apiSave).not.toHaveBeenCalled();
  });
  it("sigla: adresa de încărcare stă în folderul portalului; la salvare se verifică locul, felul și mărimea", async () => {
    const start = fakeDb("superadmin");
    const upload = await mobilePlatformPortalLogoStart(start.db, { slug: "portal-nou" });
    expect(upload.path).toMatch(/^portal-nou\/[0-9a-f-]{36}\.jpg$/);
    expect(start.signed).toEqual([upload.path]);
    const ok = fakeDb("superadmin", [{ name: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg", metadata: { size: 40_000, mimetype: "image/jpeg" } }]);
    await mobilePlatformPortalToolAct(ok.db, ME, BASE, { tool: "api", action: "api-new", values: apiValues(), logoPath: "portal-nou/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg" });
    expect(cores.apiSave).toHaveBeenLastCalledWith(expect.anything(), ME, expect.objectContaining({ logo_path: "portal-nou/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg" }));
    // Altă cale decât folderul portalului.
    expect(status(await failure(mobilePlatformPortalToolAct(ok.db, ME, BASE, { tool: "api", action: "api-new", values: apiValues(), logoPath: "alt-portal/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg" })))).toBe(400);
    // Prea mare: fișierul se șterge și salvarea e refuzată.
    const big = fakeDb("superadmin", [{ name: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg", metadata: { size: 3_000_000, mimetype: "image/jpeg" } }]);
    const problem = await failure(mobilePlatformPortalToolAct(big.db, ME, BASE, { tool: "api", action: "api-new", values: apiValues(), logoPath: "portal-nou/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg" }));
    expect([status(problem), problem?.message, big.removed]).toEqual([400, "Alege PNG, JPG sau WebP, maximum 2 MB.", [["portal-nou/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg"]]]);
    expect(cores.apiSave).toHaveBeenCalledTimes(1);
  });
  it("dacă salvarea eșuează, sigla încărcată se șterge, ca pe site", async () => {
    cores.apiSave.mockRejectedValue(new Error("Identificatorul există deja."));
    const db = fakeDb("superadmin", [{ name: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg", metadata: { size: 40_000, mimetype: "image/jpeg" } }]);
    const problem = await failure(mobilePlatformPortalToolAct(db.db, ME, BASE, { tool: "api", action: "api-new", values: apiValues(), logoPath: "portal-nou/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg" }));
    expect([status(problem), problem?.message, db.removed]).toEqual([409, "Identificatorul există deja.", [["portal-nou/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg"]]]);
  });
  it("webhookul și datele demo merg pe mediul ales", async () => {
    await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-portal", id: "portal-proba", filters: { environment: "test" } });
    expect(cores.hookRead).toHaveBeenLastCalledWith({ portal: "portal-proba", environment: "test" });
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "webhook-reactivate", filters: { environment: "test" } });
    expect(cores.hookAct).toHaveBeenCalledWith({ portal: "portal-proba", environment: "test", action: "reactivate" });
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "api-portal", id: "portal-proba", action: "sandbox-reset", confirmed: true });
    expect(cores.sandboxReset).toHaveBeenCalledWith("portal-proba");
  });
});

describe("SA2 „Portaluri cu feed”, setări, jurnale și importuri", () => {
  it("un portal cu feed nou primește prima cheie o singură dată; comutatoarele merg numai la portalurile adăugate din SuperAdmin", async () => {
    cores.feedCreate.mockResolvedValue({ key: NEW_KEY });
    const created = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "feed", action: "feed-new", values: { display_name: "Portal Nou", slug: "portal-nou", website: "https://nou.example", xml_enabled: "true" } });
    expect(cores.feedCreate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ slug: "portal-nou", display_name: "Portal Nou", xml_enabled: true, show_public: false, logo_path: null }));
    expect(created.secret?.value).toBe(NEW_KEY);
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "feed-portal", id: "portal-feed", action: "inactive" });
    expect(cores.feedUpdate).toHaveBeenCalledWith(expect.anything(), { slug: "portal-feed", active: false });
    cores.feedList.mockResolvedValue([feedPortal({ dynamic: false })]);
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "feed-portal", id: "portal-feed", action: "inactive" })))).toBe(409);
    const fixed = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "feed-portal", id: "portal-feed" });
    expect(fixed.sections.flatMap((s) => s.items).filter((i) => i.kind === "switch")).toEqual([]);
  });
  it("cheia veche din secrete apare numai ca prefix și ultimele caractere", async () => {
    cores.feedList.mockResolvedValue([feedPortal({ legacy: { prefix: "hbpf_", last4: "zz91", status: "active", last_used_at: null } })]);
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "feed-portal", id: "portal-feed" });
    const legacy = view.sections.flatMap((s) => s.items).find((i) => i.id === "revoke-legacy");
    expect([legacy?.label, legacy?.ask?.question]).toEqual(["hbpf_…zz91", "Revoci cheia existentă din secrete?"]);
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "feed-portal", id: "portal-feed", action: "revoke-legacy", confirmed: true });
    expect(cores.feedRevoke).toHaveBeenCalledWith(expect.anything(), ME, { portal: "portal-feed", id: undefined, legacy: true });
  });
  it("setările de e-mail se salvează cu regulile site-ului; „Postări pe Google” păstrează agențiile alese", async () => {
    cores.saveEmail.mockResolvedValue({ ok: true });
    const saved = await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "settings", action: "key-request:imospot", values: { to: "a@example.com", from: "b@example.com", cc: "c@example.com" } });
    expect(saved.message).toBe("Setările Imospot au fost salvate.");
    expect(cores.saveEmail).toHaveBeenCalledWith(ME, expect.any(String), expect.objectContaining({ to: "a@example.com", from: "b@example.com" }));
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "settings", action: "key-request:imospot", values: { to: "greșit", from: "b@example.com", cc: "c@example.com" } })))).toBe(400);
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "settings", action: "key-request:alt-portal", values: {} })))).toBe(404);
    await mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "settings", action: "google", values: { mode: "on" } });
    expect(cores.googleSave).toHaveBeenCalledWith(ME, { mode: "on", organizationIds: [ORG] });
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "settings", action: "google", values: { mode: "altceva" } })))).toBe(400);
  });
  it("jurnalul portalurilor: filtrele și pagina ajung la citirea site-ului; răspunsul lung este tăiat", async () => {
    const row = (n: number) => ({ id: `log-${n}`, createdAt: "2027-01-02T08:00:00.000Z", organizationId: ORG, organizationName: "Agenția Probă", portal: "imo24", operation: "publish", propertyId: null, propertyReference: "HB-1001", success: false, summary: "Eroare inventată", httpStatus: 422, durationMs: 310, externalId: null, environment: "live", errorCode: "VALIDATION_ERROR", portalResponse: { text: "x".repeat(9000) } });
    cores.logs.mockResolvedValue({ rows: Array.from({ length: 50 }, (_, n) => row(n)), total: 120, page: 2, pageSize: 50 });
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "logs", offset: 50, search: " HB-1001 ", filters: { org: ORG, portal: "imo24", status: "error", period: "7d", operation: "all", completare: "1" } });
    expect(cores.logs).toHaveBeenCalledWith(expect.anything(), { page: 2, organizationId: ORG, portal: "imo24", status: "error", period: "7d", reference: "HB-1001", includeListingErrors: true });
    expect([view.rows.length, view.next, view.subtitle]).toEqual([50, 100, "120 de înregistrări · pagina 2 din 3"]);
    const response = view.rows[0]?.more.find((l) => l.label === "Răspunsul portalului")?.value ?? "";
    expect(response.length).toBeLessThan(LOG_RESPONSE_MAX + 60);
    expect(view.rows[0]?.badge).toEqual({ label: "Eroare", tone: "danger" });
    expect(status(await failure(mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "logs", filters: { status: "altceva" } })))).toBe(400);
    const last = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "logs", offset: 100 });
    expect(last.next).toBeNull();
  });
  it("jurnalul cererilor API: portalul, statusul și calea exactă; un status greșit este refuzat", async () => {
    await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-logs", id: "portal-proba", search: "/listings", offset: 50, filters: { status: "429" } });
    expect(cores.apiLogs).toHaveBeenCalledWith(expect.anything(), { portal: "portal-proba", status: 429, path: "/listings", page: 1 });
    const problem = await failure(mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "api-logs", filters: { status: "999" } }));
    expect([status(problem), problem?.message]).toEqual([400, "Statusul trebuie să fie între 100 și 599."]);
  });
  it("importurile IMMOFLUX: starea de pe site, pe pagini; fără nicio acțiune de pornire", async () => {
    const job = (n: number) => ({ id: `job-${n}`, organizationId: ORG, organizationName: "Agenția Probă", requestedBy: ME, requestedByName: "Admin Probă", status: n === 0 ? "running" : "done", createdAt: "2027-01-02T08:00:00.000Z", finishedAt: null, nextPage: 3, lastPage: 7, total: 140, mode: n === 1 ? "repair" : "import", imported: 12, existing: 4, errors: 1, unmappedCodes: ["X9"], imagesFailed: 2, imagesTotal: 80, lastError: null, report: [{ immofluxId: "501", ref: "HB-1", kind: "error", message: "Mențiune inventată" }] });
    cores.immoflux.mockResolvedValue(Array.from({ length: 35 }, (_, n) => job(n)));
    const view = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "immoflux" });
    expect([view.rows.length, view.next, view.rows[0]?.badge?.label, view.rows[1]?.badge?.label]).toEqual([30, 30, "În curs (pagina 3/7)", "Completare · Finalizat"]);
    expect(view.rows[0]?.lines[1]).toBe("Importate 12 · Existente 4 · Erori 1 · Poze eșuate 2/80");
    expect(view.sections).toEqual([]);
    expect(ACTIONS.some((a) => a.tool === ("immoflux" as string))).toBe(false);
    expect(status(await failure(mobilePlatformPortalToolAct(fakeDb("superadmin").db, ME, BASE, { tool: "immoflux", action: "start" })))).toBe(404);
  });
  it("lista agențiilor și a portalurilor unei agenții: căutare fără diacritice, starea de pe site", async () => {
    cores.orgs.mockResolvedValue([{ id: ORG, name: "Agenția Probă" }, { id: KEY_ID, name: "Vest Exemplu", statusLabel: "Expirată" }]);
    const agencies = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "agencies", search: "agentia" });
    expect(cores.orgs).toHaveBeenCalledWith({ operationalOnly: true });
    expect(agencies.rows.map((r) => [r.title, r.open])).toEqual([["Agenția Probă", { tool: "agency", id: null, agencyId: ORG }]]);
    const portals = await mobilePlatformPortalTool(fakeDb("superadmin").db, BASE, { tool: "agency", agencyId: ORG });
    expect(portals.rows.map((r) => [r.title, r.badge?.label, r.open?.tool])).toEqual([["imo24.ro", "Activ", "agency-portal"]]);
  });
});

describe("SA2 contractul operațiilor pentru telefon: numai adăugiri", () => {
  const NEW = ["getMobilePlatformPortalTool", "actMobilePlatformPortalTool", "startMobilePlatformPortalLogo"];
  const read = (ref: string) => JSON.parse(execSync(`git show ${ref}:expo/lib/api-contract.json`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })) as { apiVersion: unknown; operations: ContractOp[] };
  const now = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { apiVersion: unknown; operations: ContractOp[] };
  // Versiunea publicată (`6e1a6d19`) și cea salvată după SA1 (`8d93252e`).
  const published = read("6e1a6d19"), before = read("8d93252e");

  it("nimic din ce folosesc versiunile instalate nu lipsește și nu s-a schimbat", () => {
    expect(contractBreaks(published, now)).toEqual([]);
    expect(contractBreaks(before, now)).toEqual([]);
    expect(now.apiVersion).toEqual(published.apiVersion);
  });
  it("operațiile noi sunt exact cele ale SA2, toate cu autentificare, iar cele vechi au rămas neatinse", () => {
    const old = new Map(before.operations.map((op) => [op.name, JSON.stringify([op.method, op.path, op.input, op.output, op.public])]));
    // Salvarea SA2 (`3c84df5e`): operațiile adăugate după ea au testele lor.
    expect(read("3c84df5e").operations.filter((op) => !old.has(op.name)).map((op) => op.name).sort()).toEqual([...NEW].sort());
    for (const op of now.operations.filter((o) => NEW.includes(o.name))) expect([op.name, op.public, op.path.startsWith("/api/public/mobile/platform/portal-tools")]).toEqual([op.name, false, true]);
    expect(now.operations.filter((op) => old.has(op.name) && old.get(op.name) !== JSON.stringify([op.method, op.path, op.input, op.output, op.public])).map((op) => op.name)).toEqual([]);
  });
  it("o cheie în clar are loc numai în răspunsul acțiunii care o creează", () => {
    const of = (name: string) => JSON.stringify(now.operations.find((op) => op.name === name)?.output);
    expect(of("actMobilePlatformPortalTool")).toContain('"secret"');
    for (const name of ["getMobilePlatformPortalTool", "startMobilePlatformPortalLogo"]) expect(of(name), name).not.toMatch(/"(password|parola|apiKey|api_key|token|secret|credential)"/i);
  });
});
