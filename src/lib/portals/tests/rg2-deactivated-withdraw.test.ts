/**
 * RG2 — retragerea unui anunț de pe un portal dezactivat pentru agenție, pe fiecare cale de retragere.
 * Portalul și baza de date sunt simulate: nimic real nu se retrage, nu se publică și nu se dezactivează.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("@tanstack/react-start", () => {
  const build = () => {
    const self: Record<string, unknown> = {};
    self["middleware"] = () => self;
    self["inputValidator"] = (fn: (i: unknown) => unknown) => {
      self["_validator"] = fn;
      return self;
    };
    self["handler"] =
      (fn: (a: { data: unknown; context: unknown }) => unknown) =>
      (args: { data: unknown; context: unknown }) =>
        fn({
          data: (self["_validator"] as (i: unknown) => unknown)(args.data),
          context: args.context,
        });
    return self;
  };
  return {
    createServerFn: () => build(),
    createMiddleware: () => ({ middleware: () => ({ server: () => ({}) }), server: () => ({}) }),
  };
});

vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));


const PORTAL_PUSH = "lacheie";
const PORTAL_FEED = "locuit";
type Scenario = {
  portal: string;
  /** Rândul de conexiune al agenției; `null` = nu mai există date de conectare. */
  connection: { activated: boolean; status: string; settings: Record<string, unknown> } | null;
  ticked: boolean;
  externalId: string | null;
  developmentId: string | null;
};
let scene: Scenario;
let withdrawResult: unknown;
const adapterCalls: { action: string; live: boolean; externalId: string | null }[] = [];
const writes: { table: string; op: string; row: Record<string, unknown> }[] = [];

function chain(table: string) {
  const q: Record<string, unknown> = {};
  const listFor = (): unknown[] => {
    if (table === "portal_publications") return scene.ticked ? [{ portal_key: scene.portal, enabled: true }] : [];
    if (table === "portal_listings") return scene.externalId ? [{ portal: scene.portal, status: "published", external_id: scene.externalId }] : [];
    if (table === "portal_connections") return scene.connection ? [{ portal: scene.portal, ...scene.connection }] : [];
    return [];
  };
  const singleFor = (): unknown => {
    if (table === "properties") return { id: "prop-1", publish_status: "published", status: "active", deleted_at: null, assigned_to: "agent-1", development_id: scene.developmentId };
    if (table === "profiles") return { full_name: "Agent Exemplu", email: "agent@example.com", phone: "0700000000" };
    if (table === "portal_listings") return scene.externalId ? { id: "l-1", status: "published", external_id: scene.externalId } : null;
    if (table === "portal_connections") return scene.connection
      ? { portal: scene.portal, direction: null, authentication_mode: null, external_account_id: null, portal_credentials_encrypted: null, ...scene.connection }
      : null;
    return null;
  };
  const pass = () => q;
  for (const k of ["select", "eq", "order", "limit", "in", "is", "gte", "neq"]) q[k] = pass;
  q["maybeSingle"] = async () => ({ data: singleFor(), error: null });
  q["insert"] = async (row: Record<string, unknown>) => { writes.push({ table, op: "insert", row }); return { data: null, error: null }; };
  q["update"] = (row: Record<string, unknown>) => { writes.push({ table, op: "update", row }); return q; };
  q["upsert"] = async (row: Record<string, unknown>) => { writes.push({ table, op: "upsert", row }); return { data: null, error: null }; };
  q["then"] = (resolve: (v: unknown) => unknown) => resolve({ data: listFor(), error: null, count: listFor().length });
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => chain(table), rpc: async () => ({ data: null, error: null }) },
}));
vi.mock("@/lib/portals/crypto.server", () => ({ decryptPortalCredential: () => "exemplu", encryptPortalCredential: () => "enc" }));
vi.mock("@/lib/portals/rate-limit.server", () => ({ portalRateLimited: () => false }));
vi.mock("@/lib/property-completeness.server", () => ({ loadPropertyCompleteness: async () => ({ message: null }) }));
vi.mock("@/lib/review-demo.server", () => ({ assertReviewDemoAllows: async () => undefined, reviewDemoRefusal: async () => null }));
vi.mock("@/lib/portals/adapters/index.server", () => ({
  getPortalAdapter: (id: string) => (id === PORTAL_PUSH ? {
    publishListing: async (ctx: { allowLiveRequests: boolean }) => { adapterCalls.push({ action: "publish", live: ctx.allowLiveRequests, externalId: null }); return { ok: true, data: { live: true, detail: null, externalId: "LC-1" } }; },
    updateListing: async (ctx: { allowLiveRequests: boolean }) => { adapterCalls.push({ action: "update", live: ctx.allowLiveRequests, externalId: null }); return { ok: true, data: { live: true, detail: null, externalId: "LC-1" } }; },
    // Ca adaptoarele reale: fără trimiteri reale, retragerea „reușește” fără să întrebe portalul.
    withdrawListing: async (ctx: { allowLiveRequests: boolean }, ref: { externalId: string | null }) => {
      adapterCalls.push({ action: "withdraw", live: ctx.allowLiveRequests, externalId: ref.externalId });
      return ctx.allowLiveRequests ? withdrawResult : { ok: true, data: { live: false, detail: "dry_run", externalId: ref.externalId } };
    },
  } : undefined),
}));

const propertyId = "11111111-1111-4111-8111-111111111111";
const deactivated = { activated: false, status: "connected", settings: { allow_live: false } };
const active = { activated: true, status: "connected", settings: { allow_live: true } };

async function apply(input: { enabled: boolean; superadmin?: boolean; reason?: string; portal?: string }) {
  const { applyPortalSelectionForOrg } = await import("@/lib/portals.functions");
  return applyPortalSelectionForOrg({
    organizationId: "org-1", superadmin: input.superadmin ?? false, actorId: "user-1",
    data: { propertyId, selections: [{ portalId: input.portal ?? scene.portal, enabled: input.enabled }], syncExisting: false },
    ...(input.reason ? { withdrawReason: input.reason } : {}),
  });
}
const realWithdrawals = () => adapterCalls.filter((call) => call.action === "withdraw" && call.live);

beforeEach(() => {
  adapterCalls.length = 0;
  writes.length = 0;
  withdrawResult = { ok: true, data: { live: true, detail: null, externalId: "LC-1" } };
  scene = { portal: PORTAL_PUSH, connection: deactivated, ticked: true, externalId: "LC-1", developmentId: null };
});

describe("RG2 retragerea pe un portal dezactivat", () => {
  it("regula: numai retragerea trece pe un portal dezactivat; fără rând de conexiune nu există date de conectare", async () => {
    const { deactivatedWithdrawMode } = await import("@/lib/portals/deactivated-withdraw");
    expect(deactivatedWithdrawMode({ action: "withdraw", connection: { activated: true } })).toBe("normal");
    expect(deactivatedWithdrawMode({ action: "withdraw", connection: { activated: false } })).toBe("live");
    expect(deactivatedWithdrawMode({ action: "withdraw", connection: null })).toBe("no_connection");
    for (const action of ["publish", "update"] as const) expect(deactivatedWithdrawMode({ action, connection: { activated: false } })).toBe("normal");
  });

  it("debifarea unui anunț (și coada de grup): portalul dezactivat este întrebat cu adevărat și anunțul este retras", async () => {
    const out = await apply({ enabled: false });
    expect(realWithdrawals()).toEqual([{ action: "withdraw", live: true, externalId: "LC-1" }]);
    expect(out.results).toHaveLength(1);
    expect(out.results[0]).toMatchObject({ portalId: PORTAL_PUSH, ok: true, action: "withdrawn" });
    expect(writes.some((w) => w.table === "portal_publications" && w.op === "upsert" && w.row["enabled"] === false)).toBe(true);
  });

  it("coada de grup: un portal dezactivat cât rula coada întoarce un rezultat, nu „Portalul nu a întors un rezultat.”", async () => {
    const { realPortalBulkDeps, BULK_NO_RESULT } = await import("@/lib/portals/bulk.server");
    const outcomes = await (await realPortalBulkDeps()).apply({ organizationId: "org-1", actorId: "user-1", propertyId, selections: [{ portalId: PORTAL_PUSH, enabled: false }] });
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({ portalId: PORTAL_PUSH, ok: true });
    expect(outcomes[0]?.message).not.toBe(BULK_NO_RESULT);
    expect(realWithdrawals()).toHaveLength(1);
  });

  it("fără date de conectare: portalul nu este apelat, iar rezultatul spune motivul adevărat", async () => {
    const { PORTAL_DEACTIVATED_NO_CONNECTION } = await import("@/lib/portals/deactivated-withdraw");
    scene.connection = null;
    const out = await apply({ enabled: false });
    expect(adapterCalls).toEqual([]);
    expect(out.results).toHaveLength(1);
    expect(out.results[0]).toMatchObject({ ok: false, action: "blocked" });
    expect(out.results[0]?.message).toContain(PORTAL_DEACTIVATED_NO_CONNECTION);
    expect(PORTAL_DEACTIVATED_NO_CONNECTION).toBe("Portalul este dezactivat și nu mai are date de conectare. Activează-l din nou ca să retragi anunțul.");
  });

  it("conexiunea există, dar portalul o refuză: același motiv adevărat, nu o eroare tehnică", async () => {
    const { PORTAL_DEACTIVATED_NO_CONNECTION } = await import("@/lib/portals/deactivated-withdraw");
    withdrawResult = { ok: false, code: "CONFIG_ERROR", message: "Integrarea nu este configurată complet." };
    const out = await apply({ enabled: false });
    expect(realWithdrawals()).toHaveLength(1);
    expect(out.results[0]?.ok).toBe(false);
    expect(out.results[0]?.message).toContain(PORTAL_DEACTIVATED_NO_CONNECTION);
    // Un refuz de alt fel al portalului rămâne cu mesajul lui.
    withdrawResult = { ok: false, code: "PORTAL_ERROR", message: "La Cheie: eroare internă la portal.", httpStatus: 500 };
    const other = await apply({ enabled: false });
    expect(other.results[0]?.message).toMatch(/eroare internă/);
    expect(other.results[0]?.message).not.toContain(PORTAL_DEACTIVATED_NO_CONNECTION);
  });

  it("publicarea pe un portal dezactivat rămâne refuzată și nu ajunge la portal", async () => {
    scene.ticked = false; scene.externalId = null;
    const out = await apply({ enabled: true });
    expect(adapterCalls).toEqual([]);
    expect(out.results[0]).toMatchObject({ ok: false, action: "blocked" });
    expect(out.results[0]?.message).toMatch(/nu este activat pentru agenția ta/);
  });

  it("un portal care așteaptă dezactivarea de după retrageri nu mai primește publicări", async () => {
    const { DEACTIVATE_AFTER_WITHDRAW_KEY } = await import("@/lib/portals/deactivated-withdraw");
    scene = { ...scene, ticked: false, externalId: null, connection: { ...active, settings: { allow_live: true, [DEACTIVATE_AFTER_WITHDRAW_KEY]: { by: "user-1", at: "2027-01-02T10:00:00Z" } } } };
    const out = await apply({ enabled: true });
    expect(adapterCalls).toEqual([]);
    expect(out.results[0]?.ok).toBe(false);
    expect(out.results[0]?.message).toMatch(/se dezactivează/);
  });

  it("portal care citește singur lista: debifarea scoate anunțul din listă, fără niciun apel", async () => {
    scene = { ...scene, portal: PORTAL_FEED, externalId: null, connection: { activated: false, status: "not_configured", settings: { allow_live: false } } };
    const out = await apply({ enabled: false });
    expect(adapterCalls).toEqual([]);
    expect(out.results).toHaveLength(1);
    expect(out.results[0]).toMatchObject({ portalId: PORTAL_FEED, ok: true, action: "withdrawn" });
    expect(out.results[0]?.message).toMatch(/nu mai apare în feed|nu era nimic de retras/);
    expect(writes.some((w) => w.table === "portal_publications" && w.op === "upsert" && w.row["enabled"] === false)).toBe(true);
  });

  // Punctul 5: celelalte căi de retragere. Înainte, adaptorul primea „fără trimiteri reale” și raporta o retragere care nu avusese loc.
  for (const [path, reason] of [["vândut", "status_sold"], ["închiriat", "status_rented"], ["arhivare", "archived"], ["ștergere", "deleted"]] as const) {
    it(`${path}: retragerea automată întreabă cu adevărat portalul dezactivat`, async () => {
      const { realProcessDeps } = await import("@/lib/portals/status-withdraw.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const out = await (await realProcessDeps(supabaseAdmin as never)).withdraw({ organizationId: "org-1", propertyId, portalId: PORTAL_PUSH, actorId: "user-1", reason });
      expect(out.ok).toBe(true);
      expect(realWithdrawals()).toEqual([{ action: "withdraw", live: true, externalId: "LC-1" }]);
      expect(adapterCalls.some((call) => !call.live)).toBe(false);
    });
  }

  it("vândut, fără date de conectare: eșec cu motivul adevărat, nu o retragere pretinsă", async () => {
    const { PORTAL_DEACTIVATED_NO_CONNECTION } = await import("@/lib/portals/deactivated-withdraw");
    const { realProcessDeps } = await import("@/lib/portals/status-withdraw.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    scene.connection = null;
    const out = await (await realProcessDeps(supabaseAdmin as never)).withdraw({ organizationId: "org-1", propertyId, portalId: PORTAL_PUSH, actorId: "user-1", reason: "status_sold" });
    expect(out.ok).toBe(false);
    expect(out.message).toContain(PORTAL_DEACTIVATED_NO_CONNECTION);
  });

  it("ansambluri: retragerea unei unități (cu drepturi de lucrător) întreabă cu adevărat portalul dezactivat", async () => {
    scene.developmentId = "dev-1";
    const out = await apply({ enabled: false, superadmin: true });
    expect(out.results[0]).toMatchObject({ ok: true, action: "withdrawn" });
    expect(realWithdrawals()).toHaveLength(1);
  });

  it("ștergerea contului sau a agenției: retragerea directă întreabă cu adevărat portalul dezactivat", async () => {
    const { performPortalWithdraw } = await import("@/lib/portals.functions");
    const out = await performPortalWithdraw({ organizationId: "org-1", actorId: null, portalId: PORTAL_PUSH, propertyId, withdrawReason: "account_deleted" });
    expect(out).toMatchObject({ ok: true, attempted: true });
    expect(realWithdrawals()).toHaveLength(1);
  });

  it("portalul activat merge ca înainte", async () => {
    scene.connection = active;
    const out = await apply({ enabled: false });
    expect(out.results[0]).toMatchObject({ ok: true, action: "withdrawn" });
    expect(realWithdrawals()).toHaveLength(1);
  });

  it("nicio cale de retragere nu mai sare în tăcere", () => {
    const source = readFileSync("src/lib/portals.functions.ts", "utf8");
    const start = source.indexOf("export async function applyPortalSelectionForOrg");
    const core = source.slice(start, source.indexOf("/** Lista agențiilor pentru panourile de portaluri", start));
    // Portalul neactivat oprește numai publicarea.
    expect(core).toContain("if (wanted.enabled && allowedPortals !== null && !allowedPortals.has(definition.id)");
    expect(core).not.toMatch(/if \(allowedPortals !== null && !allowedPortals\.has\(definition\.id\)/);
    expect(core).not.toContain("if (!definition) continue;");
    // Acțiunea directă pe un anunț: numai publicarea și actualizarea cer portal activat.
    expect(source).toContain('if (data.action !== "withdraw" && !superadmin && !(await activatedPortalIds(organizationId)).has(data.portalId))');
    expect(readFileSync("src/lib/portals/bulk-start.server.ts", "utf8")).toContain("(item.enabled && !superadmin && !active.has(item.portalId))");
  });
});
