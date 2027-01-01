// GB1 — conexiunea Google a agenției, cu răspunsuri Google simulate și bază în memorie. Niciun apel real, numai date inventate.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/portals/storia/test-db";
import { decryptPortalCredential, encryptPortalCredential } from "@/lib/portals/crypto.server";
import { REVIEW_DEMO_MESSAGES } from "@/lib/review-demo";
import {
  GOOGLE_BUSINESS_SCOPE,
  GOOGLE_BUSINESS_STATE_TTL_MS,
  buildGoogleBusinessOAuthUrl,
  canManageGoogleProfile,
  formatGoogleAddress,
  googleBusinessRedirectUri,
  signGoogleBusinessState,
  verifyGoogleBusinessState,
} from "./core";
import {
  chooseGoogleBusinessProfile,
  disconnectGoogleBusiness,
  googleBusinessOverview,
  handleGoogleBusinessCallback,
  listGoogleBusinessProfiles,
  startGoogleBusiness,
  type GoogleBusinessDeps,
} from "./google-business.server";
import { GOOGLE_BUSINESS_EXPIRED, GOOGLE_BUSINESS_NO_PROFILES, GOOGLE_POSTS_SETTING_KEY, googleBusinessErrorText, googlePostsAllowed, parseGooglePostsSetting } from "./messages";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "99999999-9999-4999-8999-999999999999";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const AGENT = "33333333-3333-4333-8333-333333333333";
const SECRET = "secret-inventat";
const ENV = { clientId: "client-inventat.apps.example", clientSecret: SECRET };
const REFRESH = "refresh-token-inventat";
const ACCESS = "access-token-inventat";
const NOW = Date.parse("2027-01-01T10:00:00Z");

beforeAll(() => {
  process.env["PORTAL_CREDENTIALS_KEY"] = "cheie-de-test-inventata";
});

type Loc = { id: string; title: string; line: string; city: string };
const loc = (l: Loc) => ({ name: `locations/${l.id}`, title: l.title, storefrontAddress: { addressLines: [l.line], locality: l.city }, phoneNumbers: { primaryPhone: "0700 000 000" } });
const A: Loc = { id: "501", title: "Agenția Exemplu", line: "Strada Exemplului 10", city: "București" };
const B: Loc = { id: "502", title: "Agenția Exemplu – Vest", line: "Bulevardul Model 25", city: "Ilfov" };
const C: Loc = { id: "503", title: "Agenția Exemplu – Nord", line: "Aleea Fictivă 3", city: "Cluj-Napoca" };

/** Google simulat: conturi și profiluri pe pagini, schimb de cod, reînnoire și revocare. */
function google(opts: { accounts?: Record<string, Loc[][]>; refresh?: "ok" | "invalid_grant"; revoke?: number; exchange?: Record<string, unknown> } = {}) {
  const accounts = opts.accounts ?? { "accounts/1": [[A]] };
  const names = Object.keys(accounts);
  const calls: { url: string; method: string; body: string }[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = typeof init?.body === "string" ? init.body : "";
    calls.push({ url: url.toString(), method: init?.method ?? "GET", body });
    if (url.href.startsWith("https://oauth2.googleapis.com/token")) {
      const p = new URLSearchParams(body);
      if (p.get("grant_type") === "authorization_code") {
        return json(opts.exchange ?? { access_token: ACCESS, refresh_token: REFRESH, scope: GOOGLE_BUSINESS_SCOPE, expires_in: 3600 });
      }
      return opts.refresh === "invalid_grant" ? json({ error: "invalid_grant" }, 400) : json({ access_token: ACCESS, expires_in: 3600 });
    }
    if (url.href.startsWith("https://oauth2.googleapis.com/revoke")) return json({}, opts.revoke ?? 200);
    if (url.host === "mybusinessaccountmanagement.googleapis.com") {
      // Un cont pe pagină, ca paginarea să fie parcursă.
      const index = Number(url.searchParams.get("pageToken") ?? "0");
      const name = names[index];
      return json({ accounts: name ? [{ name }] : [], ...(index + 1 < names.length ? { nextPageToken: String(index + 1) } : {}) });
    }
    if (url.host === "mybusinessbusinessinformation.googleapis.com") {
      const account = url.pathname.replace(/^\/v1\//, "").replace(/\/locations$/, "");
      const pages = accounts[account] ?? [];
      const index = Number(url.searchParams.get("pageToken") ?? "0");
      return json({ locations: (pages[index] ?? []).map(loc), ...(index + 1 < pages.length ? { nextPageToken: String(index + 1) } : {}) });
    }
    return json({ error: "necunoscut" }, 404);
  });
  return { fetch: fetchMock as unknown as typeof fetch, calls };
}

function world(opts: { mode?: unknown; env?: GoogleBusinessDeps["env"]; google?: Parameters<typeof google>[0]; row?: Record<string, unknown>; demo?: boolean } = {}) {
  const db = fakeDb({
    profiles: [{ id: ADMIN, organization_id: ORG }, { id: AGENT, organization_id: ORG }],
    user_roles: [
      { user_id: ADMIN, role: "agency_admin", organization_id: ORG },
      { user_id: AGENT, role: "agent", organization_id: ORG },
    ],
    platform_settings: opts.mode === undefined ? [{ key: GOOGLE_POSTS_SETTING_KEY, value: { mode: "on", organizationIds: [] } }] : opts.mode === null ? [] : [{ key: GOOGLE_POSTS_SETTING_KEY, value: opts.mode }],
    google_business_connections: opts.row ? [{ organization_id: ORG, ...opts.row }] : [],
    audit_logs: [],
  });
  const g = google(opts.google);
  const deps: GoogleBusinessDeps = {
    db: db.admin,
    fetch: g.fetch,
    env: opts.env ?? ENV,
    now: () => NOW,
    assertDemoAllows: async () => {
      if (opts.demo) throw new Error(REVIEW_DEMO_MESSAGES.publish);
    },
  };
  const row = () => db.tables["google_business_connections"]?.[0] as Record<string, unknown> | undefined;
  return { deps, db, row, calls: g.calls };
}

const state = (userId = ADMIN, organizationId = ORG, at = NOW) => signGoogleBusinessState({ organizationId, userId }, SECRET, at);
const pendingRow = () => ({ status: "pending", refresh_token_enc: encryptPortalCredential(REFRESH), connected_by: ADMIN });
const code = async (work: Promise<unknown>) => work.then(() => "ok", (e: { code?: string; message?: string }) => e.code ?? e.message);

describe("GB1: conectarea OAuth, separată de „Intră cu Google”", () => {
  it("cere un singur drept, acces offline și adresa de redirecționare de pe domeniul CRM", () => {
    const u = new URL(buildGoogleBusinessOAuthUrl(ENV.clientId, "st"));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/business.manage");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toContain("consent");
    expect(u.searchParams.get("client_id")).toBe(ENV.clientId);
    expect(u.searchParams.get("redirect_uri")).toBe(googleBusinessRedirectUri());
    expect(new URL(googleBusinessRedirectUri()).pathname).toBe("/api/public/google-business/oauth/callback");
    expect(new URL(googleBusinessRedirectUri()).hostname).toMatch(/^crm\./);
  });

  it("nu refolosește clientul sau secretele de la „Intră cu Google”", () => {
    const sources = ["google-business.functions.ts", "google-business.server.ts", "core.ts"].map((f) => readFileSync(resolve(__dirname, f), "utf8")).join("\n")
      + readFileSync(resolve(__dirname, "../../routes/api/public/google-business/oauth.callback.ts"), "utf8");
    expect(sources).toContain('process.env["GOOGLE_BUSINESS_CLIENT_ID"]');
    expect(sources).toContain('process.env["GOOGLE_BUSINESS_CLIENT_SECRET"]');
    expect(sources).not.toMatch(/integrations\/lovable|signInWithOAuth|\bGOOGLE_CLIENT_(ID|SECRET)\b/);
    expect(sources).not.toMatch(/console\.(log|error|warn|info)/);
  });

  it("state: legat de agenție și utilizator, valabil 10 minute", () => {
    const s = state();
    expect(verifyGoogleBusinessState(s, SECRET, NOW + GOOGLE_BUSINESS_STATE_TTL_MS - 1)).toMatchObject({ organizationId: ORG, userId: ADMIN });
    expect(verifyGoogleBusinessState(s, SECRET, NOW + GOOGLE_BUSINESS_STATE_TTL_MS + 1)).toBeNull();
    expect(verifyGoogleBusinessState(s, "alt-secret", NOW)).toBeNull();
    expect(verifyGoogleBusinessState(null, SECRET, NOW)).toBeNull();
    const forged = Buffer.from(JSON.stringify({ o: OTHER_ORG, u: ADMIN, exp: NOW + 60_000 })).toString("base64url");
    expect(verifyGoogleBusinessState(`${forged}.${s.split(".")[1]}`, SECRET, NOW)).toBeNull();
  });

  it("state invalid sau expirat: întoarcerea este respinsă fără niciun apel către Google", async () => {
    for (const bad of [null, "gunoi", state(ADMIN, ORG, NOW - GOOGLE_BUSINESS_STATE_TTL_MS - 1), signGoogleBusinessState({ organizationId: ORG, userId: ADMIN }, "alt-secret", NOW)]) {
      const w = world();
      expect(await handleGoogleBusinessCallback(w.deps, { state: bad, code: "cod", error: null })).toEqual({ ok: false, error: "invalid_state" });
      expect(w.calls).toHaveLength(0);
      expect(w.row()).toBeUndefined();
    }
  });

  it("state-ul altei agenții sau al unui agent este respins", async () => {
    const w = world();
    expect(await handleGoogleBusinessCallback(w.deps, { state: state(ADMIN, OTHER_ORG), code: "cod", error: null })).toEqual({ ok: false, error: "invalid_state" });
    expect(await handleGoogleBusinessCallback(w.deps, { state: state(AGENT), code: "cod", error: null })).toEqual({ ok: false, error: "invalid_state" });
    expect(w.calls).toHaveLength(0);
  });

  it("refuzul la Google sau lipsa tokenului de reînnoire nu salvează nimic", async () => {
    const denied = world();
    expect(await handleGoogleBusinessCallback(denied.deps, { state: state(), code: null, error: "access_denied" })).toEqual({ ok: false, error: "denied" });
    const noRefresh = world({ google: { exchange: { access_token: ACCESS, scope: GOOGLE_BUSINESS_SCOPE } } });
    expect(await handleGoogleBusinessCallback(noRefresh.deps, { state: state(), code: "cod", error: null })).toEqual({ ok: false, error: "denied" });
    expect(noRefresh.row()).toBeUndefined();
  });
});

describe("GB1: drepturi", () => {
  it("numai administratorul propriei agenții", () => {
    expect(canManageGoogleProfile([{ role: "agency_admin", organization_id: ORG }], ORG)).toBe(true);
    expect(canManageGoogleProfile([{ role: "agent", organization_id: ORG }], ORG)).toBe(false);
    expect(canManageGoogleProfile([{ role: "agency_admin", organization_id: OTHER_ORG }], ORG)).toBe(false);
    expect(canManageGoogleProfile([{ role: "agency_admin", organization_id: ORG }], null)).toBe(false);
  });

  it("agentul este refuzat la stare, conectare, alegere și deconectare", async () => {
    const w = world({ row: { ...pendingRow() } });
    expect(await code(googleBusinessOverview(w.deps, AGENT))).toBe("forbidden");
    expect(await code(startGoogleBusiness(w.deps, AGENT))).toBe("forbidden");
    expect(await code(listGoogleBusinessProfiles(w.deps, AGENT))).toBe("forbidden");
    expect(await code(chooseGoogleBusinessProfile(w.deps, AGENT, { accountId: "1", locationId: "501" }))).toBe("forbidden");
    expect(await code(disconnectGoogleBusiness(w.deps, AGENT))).toBe("forbidden");
    expect(w.calls).toHaveLength(0);
    expect(w.row()).toMatchObject({ status: "pending" });
  });

  it("agenția demonstrativă primește refuzul de la Facebook și nu ajunge la Google", async () => {
    const w = world({ demo: true });
    expect(await code(startGoogleBusiness(w.deps, ADMIN))).toBe(REVIEW_DEMO_MESSAGES.publish);
    expect(await handleGoogleBusinessCallback(w.deps, { state: state(), code: "cod", error: null })).toEqual({ ok: false, error: "demo" });
    expect(w.calls).toHaveLength(0);
  });
});

describe("GB1: profilurile administrate", () => {
  it("zero profiluri: mesajul cerut, accesul se retrage și nu se păstrează nimic", async () => {
    const w = world({ google: { accounts: { "accounts/1": [[]] } } });
    expect(await handleGoogleBusinessCallback(w.deps, { state: state(), code: "cod", error: null })).toEqual({ ok: false, error: "no_profiles" });
    expect(googleBusinessErrorText("no_profiles")).toBe(GOOGLE_BUSINESS_NO_PROFILES);
    expect(GOOGLE_BUSINESS_NO_PROFILES).toBe("Contul acesta nu administrează niciun profil Google. Conectează-te cu contul care administrează profilul agenției.");
    expect(w.calls.some((c) => c.url.includes("/revoke"))).toBe(true);
    expect(w.row()).toBeUndefined();
  });

  it("un singur profil: tot se cere confirmarea lui", async () => {
    const w = world();
    expect(await handleGoogleBusinessCallback(w.deps, { state: state(), code: "cod", error: null })).toEqual({ ok: true });
    expect(w.row()).toMatchObject({ status: "pending", location_id: null, connected_by: ADMIN });
    expect(await googleBusinessOverview(w.deps, ADMIN)).toEqual({ available: true, status: "pending", profile: null, locationId: null });
    const { profiles } = await listGoogleBusinessProfiles(w.deps, ADMIN);
    expect(profiles).toEqual([{ accountId: "1", locationId: "501", name: "Agenția Exemplu", address: "Strada Exemplului 10, București" }]);
    await chooseGoogleBusinessProfile(w.deps, ADMIN, { accountId: "1", locationId: "501" });
    expect(w.row()).toMatchObject({ status: "connected", account_id: "1", location_id: "501", location_name: "Agenția Exemplu", location_address: "Strada Exemplului 10, București", location_phone: "0700 000 000" });
    expect(await googleBusinessOverview(w.deps, ADMIN)).toEqual({ available: true, status: "connected", profile: { name: "Agenția Exemplu", address: "Strada Exemplului 10, București" }, locationId: "501" });
  });

  it("mai multe profiluri, pe mai multe conturi și pagini, fără dubluri", async () => {
    const w = world({ row: pendingRow(), google: { accounts: { "accounts/1": [[A], [B]], "accounts/2": [[C, A]] } } });
    const { profiles } = await listGoogleBusinessProfiles(w.deps, ADMIN);
    expect(profiles.map((p) => `${p.accountId}/${p.locationId}`)).toEqual(["1/501", "1/502", "2/503"]);
    expect(profiles[1]).toMatchObject({ name: "Agenția Exemplu – Vest", address: "Bulevardul Model 25, Ilfov" });
    expect(w.calls.filter((c) => c.url.includes("mybusinessaccountmanagement")).length).toBe(2);
    expect(w.calls.filter((c) => c.url.includes("/accounts/1/locations")).length).toBe(2);
    expect(formatGoogleAddress({ addressLines: ["Strada Test 1"], administrativeArea: "Ilfov" })).toBe("Strada Test 1, Ilfov");
  });

  it("profil străin: refuzat, conexiunea rămâne neschimbată", async () => {
    const w = world({ row: pendingRow(), google: { accounts: { "accounts/1": [[A, B]] } } });
    expect(await code(chooseGoogleBusinessProfile(w.deps, ADMIN, { accountId: "1", locationId: "999" }))).toBe("foreign_profile");
    expect(await code(chooseGoogleBusinessProfile(w.deps, ADMIN, { accountId: "7", locationId: "501" }))).toBe("foreign_profile");
    expect(w.row()).toMatchObject({ status: "pending" });
    expect(w.row()?.["location_id"]).toBeUndefined();
  });

  it("token expirat: conexiunea devine „expirată”, tokenul se șterge, cardul cere reconectarea", async () => {
    const w = world({ row: { ...pendingRow(), status: "connected", account_id: "1", location_id: "501", location_name: "Agenția Exemplu", location_address: "x" }, google: { refresh: "invalid_grant" } });
    expect(await code(listGoogleBusinessProfiles(w.deps, ADMIN))).toBe("expired");
    expect(w.row()).toMatchObject({ status: "expired", refresh_token_enc: null });
    expect(await googleBusinessOverview(w.deps, ADMIN)).toMatchObject({ available: true, status: "expired", profile: null });
    expect(googleBusinessErrorText("expired")).toBe("Conexiunea a expirat. Conectează din nou.");
    expect(GOOGLE_BUSINESS_EXPIRED).toBe("Conexiunea a expirat. Conectează din nou.");
    expect(await code(chooseGoogleBusinessProfile(w.deps, ADMIN, { accountId: "1", locationId: "501" }))).toBe("expired");
  });
});

describe("GB1: deconectarea", () => {
  it("revocă la Google și șterge tokenul și profilul, chiar dacă revocarea răspunde cu eroare", async () => {
    for (const revoke of [200, 500]) {
      const w = world({ row: { ...pendingRow(), status: "connected", account_id: "1", location_id: "501", location_name: "Agenția Exemplu", location_address: "x", location_phone: "y" }, google: { revoke } });
      expect(await disconnectGoogleBusiness(w.deps, ADMIN)).toEqual({ ok: true });
      const sent = w.calls.find((c) => c.url.includes("/revoke"));
      expect(sent?.method).toBe("POST");
      expect(new URLSearchParams(sent?.body).get("token")).toBe(REFRESH);
      expect(w.row()).toMatchObject({ status: "disconnected", refresh_token_enc: null, account_id: null, location_id: null, location_name: null, location_address: null, location_phone: null });
      expect((w.db.tables["audit_logs"]?.[0] as { new_values?: unknown } | undefined)?.new_values).toEqual({ revoked: revoke === 200 });
    }
  });

  it("șterge tokenul și când cererea către Google nu pleacă deloc", async () => {
    const w = world({ row: { ...pendingRow() } });
    w.deps.fetch = (async () => {
      throw new Error("rețea");
    }) as unknown as typeof fetch;
    await disconnectGoogleBusiness(w.deps, ADMIN);
    expect(w.row()).toMatchObject({ status: "disconnected", refresh_token_enc: null });
  });
});

describe("GB1: comutatorul „Postări pe Google”", () => {
  it("implicit Oprit; „Doar agențiile alese” numai pentru cele din listă", () => {
    expect(parseGooglePostsSetting(null)).toEqual({ mode: "off", organizationIds: [] });
    expect(parseGooglePostsSetting({ mode: "altceva", organizationIds: "x" })).toEqual({ mode: "off", organizationIds: [] });
    expect(googlePostsAllowed(parseGooglePostsSetting(undefined), ORG)).toBe(false);
    expect(googlePostsAllowed({ mode: "selected", organizationIds: [ORG] }, ORG)).toBe(true);
    expect(googlePostsAllowed({ mode: "selected", organizationIds: [OTHER_ORG] }, ORG)).toBe(false);
    expect(googlePostsAllowed({ mode: "on", organizationIds: [] }, ORG)).toBe(true);
    expect(googlePostsAllowed({ mode: "on", organizationIds: [] }, null)).toBe(false);
  });

  it("oprit, neales sau fără secrete: starea spune „indisponibil” și serverul refuză tot, fără apeluri către Google", async () => {
    const cases = [
      world({ mode: null, row: pendingRow() }),
      world({ mode: { mode: "off", organizationIds: [ORG] }, row: pendingRow() }),
      world({ mode: { mode: "selected", organizationIds: [OTHER_ORG] }, row: pendingRow() }),
      world({ env: { clientId: ENV.clientId }, row: pendingRow() }),
      world({ env: {}, row: pendingRow() }),
    ];
    for (const w of cases) {
      expect(await googleBusinessOverview(w.deps, ADMIN)).toEqual({ available: false });
      expect(await googleBusinessOverview(w.deps, AGENT)).toEqual({ available: false });
      expect(await code(startGoogleBusiness(w.deps, ADMIN))).toBe("disabled");
      expect(await code(listGoogleBusinessProfiles(w.deps, ADMIN))).toBe("disabled");
      expect(await code(chooseGoogleBusinessProfile(w.deps, ADMIN, { accountId: "1", locationId: "501" }))).toBe("disabled");
      expect(await code(disconnectGoogleBusiness(w.deps, ADMIN))).toBe("disabled");
      const back = await handleGoogleBusinessCallback(w.deps, { state: state(), code: "cod", error: null });
      expect(back.ok).toBe(false);
      expect(w.calls).toHaveLength(0);
      expect(w.row()).toMatchObject({ status: "pending" });
    }
  });

  it("agenția aleasă vede cardul și poate porni conectarea", async () => {
    const w = world({ mode: { mode: "selected", organizationIds: [ORG] } });
    expect(await googleBusinessOverview(w.deps, ADMIN)).toEqual({ available: true, status: "none", profile: null, locationId: null });
    const { url } = await startGoogleBusiness(w.deps, ADMIN);
    expect(verifyGoogleBusinessState(new URL(url).searchParams.get("state"), SECRET, NOW)).toMatchObject({ organizationId: ORG, userId: ADMIN });
    expect(w.calls).toHaveLength(0);
  });
});

describe("GB1: tokenurile nu ies din server", () => {
  it("niciun token sau secret în răspunsuri; în bază numai criptat", async () => {
    const w = world({ google: { accounts: { "accounts/1": [[A, B]] } } });
    const out: unknown[] = [await startGoogleBusiness(w.deps, ADMIN)];
    out.push(await handleGoogleBusinessCallback(w.deps, { state: state(), code: "cod", error: null }));
    out.push(await googleBusinessOverview(w.deps, ADMIN));
    out.push(await listGoogleBusinessProfiles(w.deps, ADMIN));
    out.push(await chooseGoogleBusinessProfile(w.deps, ADMIN, { accountId: "1", locationId: "502" }));
    out.push(await googleBusinessOverview(w.deps, ADMIN));
    const stored = String(w.row()?.["refresh_token_enc"]);
    const text = JSON.stringify(out);
    for (const secret of [REFRESH, ACCESS, SECRET, stored]) expect(text).not.toContain(secret);
    expect(text).not.toMatch(/refresh_token|access_token|token_enc/);
    expect(stored).not.toContain(REFRESH);
    expect(decryptPortalCredential(stored)).toBe(REFRESH);
    expect(JSON.stringify(w.db.tables["audit_logs"])).not.toContain(REFRESH);
    out.push(await disconnectGoogleBusiness(w.deps, ADMIN));
    expect(JSON.stringify(out)).not.toContain(REFRESH);
  });

  it("migrarea: RLS pornit, fără drepturi pentru anon sau authenticated, fără funcții noi", () => {
    const sql = readFileSync(resolve(__dirname, "../../../drizzle/migrations/0486_gb1_google_business_connections.sql"), "utf8");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("REVOKE ALL ON public.google_business_connections FROM PUBLIC, anon, authenticated");
    expect(sql).toMatch(/GRANT ALL ON public\.google_business_connections TO service_role;/);
    expect(sql).not.toMatch(/^GRANT[^;]*\bTO\b[^;]*\b(anon|authenticated|public)\b/im);
    expect(sql).not.toMatch(/CREATE POLICY|CREATE (OR REPLACE )?FUNCTION|^\s*(DELETE|UPDATE|DROP|TRUNCATE|INSERT)\b/im);
  });
});
