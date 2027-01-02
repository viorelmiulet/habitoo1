// AP1 — activarea portalurilor fără aprobare suplimentară. Date inventate; nicio citire reală, niciun e-mail, niciun
// apel la vreun portal.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  const build = () => {
    const self: Record<string, unknown> = {};
    self["middleware"] = () => self;
    self["inputValidator"] = () => self;
    self["handler"] = (fn: unknown) => fn;
    return self;
  };
  return { createServerFn: () => build() };
});
vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const ROWS = vi.hoisted(() => ({ list: [] as Record<string, unknown>[] }));
vi.mock("@/lib/site-feed/complete-read.server", () => ({ readCompleteRows: async () => ROWS.list }));
const apply = vi.hoisted(() => vi.fn(async () => ({ ok: true, activated: true })));
vi.mock("@/lib/portals.functions", () => ({ applyPortalActivationForOrg: apply }));
const demo = vi.hoisted(() => ({ refuse: false }));
vi.mock("@/lib/review-demo.server", () => ({
  assertReviewDemoAllows: async () => { if (demo.refuse) throw new Error("Agenția demonstrativă nu activează portaluri."); },
}));
const selfEmail = vi.hoisted(() => vi.fn(async () => null));
const requestEmail = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/lib/portal-activation-email.server", () => ({ notifyPortalSelfActivation: selfEmail, notifyPortalActivationRequest: requestEmail }));
const noticeEmail = vi.hoisted(() => vi.fn(async () => ({ status: "sent" })));
vi.mock("@/lib/portals/activation-notice.server", () => ({ notifyActivationNotice: noticeEmail }));
const keyEmail = vi.hoisted(() => vi.fn(async () => ({ status: "sent" })));
vi.mock("@/lib/portals/imospot-key-request.server", () => ({ notifyKeyRequest: keyEmail, retryPendingKeyRequests: vi.fn(async () => {}) }));

const writes: { table: string; op: string; row: Record<string, unknown> }[] = [];
function chain(table: string) {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "order", "limit", "in", "is"]) q[k] = () => q;
  q["maybeSingle"] = async () => ({ data: table === "organizations" ? { name: "Agenția Exemplu" } : table === "profiles" ? { full_name: "Ana Exemplu" } : null, error: null });
  q["then"] = (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null });
  q["insert"] = (row: Record<string, unknown>) => {
    writes.push({ table, op: "insert", row });
    const done: Record<string, unknown> = {};
    done["select"] = () => ({ maybeSingle: async () => ({ data: { id: "cerere-1" }, error: null }) });
    done["then"] = (resolve: (value: unknown) => unknown) => resolve({ error: null });
    return done;
  };
  q["update"] = (row: Record<string, unknown>) => { writes.push({ table, op: "update", row }); return q; };
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (t: string) => chain(t) } }));

import { agencyVisiblePortals, dynamicActivationMode, dynamicPortalDefinition, type DynamicFeedPortal } from "@/lib/dynamic-feed-portals";
import { publicPortalDefinition } from "@/lib/public-feed-portals.server";
import { withFeedDefinitions } from "@/lib/feed-registry-scope.server";
import { portalActivationMode } from "@/lib/portals/registry";
import { agencyPortalCardState } from "@/lib/portals/grid-state";
import { integrationBadges } from "@/lib/portals/integration-overview";
import { INTEGRATION_PAGES, buildDynamicIntegrationPage } from "@/lib/portals/integration-pages";

const ORG = "11111111-1111-4111-8111-111111111111", OTHER = "33333333-3333-4333-8333-333333333333", ADMIN = "22222222-2222-4222-8222-222222222222";
const base = { key_prefix: "hbxx_", logo_path: null, xml_enabled: false, active: true, show_public: true, agency_visible: true };
/** Portal inventat, salvat ca azi: `approval`. */
const DIRECT: DynamicFeedPortal = { ...base, slug: "portal-exemplu", display_name: "Portal Exemplu", website: "https://portal-exemplu.example", integration_mode: "api", activation_mode: "approval", activation_config: {} };
const HIDDEN: DynamicFeedPortal = { ...DIRECT, slug: "portal-ascuns", display_name: "Portal Ascuns", agency_visible: false };
const OFF: DynamicFeedPortal = { ...DIRECT, slug: "portal-oprit", display_name: "Portal Oprit", active: false };
const CONFIRM: DynamicFeedPortal = { ...DIRECT, slug: "imox", display_name: "imox.ro", activation_mode: "portal_confirmation", activation_config: { activation_steps: ["Îți faci cont la portal."] } };
const BOOK: DynamicFeedPortal = { ...DIRECT, slug: "propertybook-ro", display_name: "PropertyBook.ro", integration_mode: "both" };

const session = (admin: boolean) => ({
  userId: ADMIN,
  supabase: {
    rpc: async (fn: string) => ({ data: fn === "is_org_admin" ? admin : false, error: null }),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { organization_id: ORG } }) }) }) }),
  },
}) as never;
/** Lista pe care o primește o cerere a agenției: fără portalurile ascunse. */
const inAgency = <T,>(rows: DynamicFeedPortal[], work: () => T) => { ROWS.list = rows; return withFeedDefinitions(agencyVisiblePortals(rows).map(dynamicPortalDefinition), work); };
const load = () => import("@/lib/portal-activation.functions");
const requests = () => writes.filter((w) => w.table === "portal_activation_requests");

beforeEach(() => { writes.length = 0; apply.mockClear(); selfEmail.mockClear(); requestEmail.mockClear(); noticeEmail.mockClear(); keyEmail.mockClear(); demo.refuse = false; ROWS.list = []; });

describe("AP1 — cum se activează fiecare portal", () => {
  it("portalul adăugat din SuperAdmin, salvat „approval”, este direct; confirmarea și PropertyBook rămân", () => {
    expect(dynamicActivationMode(DIRECT)).toBe("self_service");
    expect(dynamicActivationMode({ slug: "alt-portal", activation_mode: null })).toBe("self_service");
    expect(dynamicActivationMode(CONFIRM)).toBe("portal_confirmation");
    expect(dynamicActivationMode(BOOK)).toBe("approval");
    expect(dynamicPortalDefinition(DIRECT).activation).toBe("self_service");
  });
  it("portalurile fixe: direct numai cele fără niciun pas al portalului sau al echipei", () => {
    for (const id of ["homedirect", "vumsi"]) expect(portalActivationMode(id)).toBe("self_service");
    for (const id of ["imospot", "vdi", "vrexa", "mvaimobiliare", "homezz", "ofera", "imopedia", "imo24", "zonata", "imove", "romimo", "primulanunt", "imobiliare_ro", "homepitch"]) {
      expect(portalActivationMode(id)).toBe("approval");
    }
    for (const id of ["storia", "zup", "housera", "olx_direct"]) expect(portalActivationMode(id)).toBe("oauth");
  });
});

describe("AP1 — activarea directă", () => {
  it("administratorul activează pe loc, cu jurnal și e-mail de înștiințare, fără cerere", async () => {
    const { selfActivatePortalForSession } = await load();
    const result = await inAgency([DIRECT], () => selfActivatePortalForSession(session(true), { portalId: DIRECT.slug }));
    expect(result).toEqual({ ok: true, alreadyActive: false, error: null });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({ organizationId: ORG, portalId: DIRECT.slug, activated: true, actorId: ADMIN, source: "self_service" });
    const audit = writes.filter((w) => w.table === "audit_logs");
    expect(audit).toHaveLength(1);
    expect(audit[0]?.row).toMatchObject({ organization_id: ORG, actor_id: ADMIN, action: "portal.self_activated", new_values: { portal: DIRECT.slug, success: true, source: "self_service" } });
    expect(selfEmail).toHaveBeenCalledWith({ organizationId: ORG, portalId: DIRECT.slug, portalName: DIRECT.display_name, actorId: ADMIN });
    expect(requests()).toHaveLength(0);
    expect(requestEmail).not.toHaveBeenCalled();
  });
  it("butonul „Activează portalul” din card merge pe același drum", async () => {
    const { setAgencyPortalActivation } = await import("@/lib/agency-portal-setup.functions");
    const result = await inAgency([DIRECT], () => setAgencyPortalActivation(session(true), { portalId: DIRECT.slug, activated: true }));
    expect(result).toEqual({ ok: true, activated: true });
    expect(apply).toHaveBeenCalledWith({ organizationId: ORG, portalId: DIRECT.slug, activated: true, actorId: ADMIN, source: "self_service" });
    expect(selfEmail).toHaveBeenCalledTimes(1);
    expect(requests()).toHaveLength(0);
  });
  it("agentul este refuzat, la fel și altă agenție", async () => {
    const { selfActivatePortalForSession, requestPortalActivationForSession, PortalAccessError } = await load();
    const { setAgencyPortalActivation } = await import("@/lib/agency-portal-setup.functions");
    await inAgency([DIRECT], async () => {
      await expect(selfActivatePortalForSession(session(false), { portalId: DIRECT.slug })).rejects.toBeInstanceOf(PortalAccessError);
      await expect(selfActivatePortalForSession(session(true), { portalId: DIRECT.slug, organizationId: OTHER })).rejects.toBeInstanceOf(PortalAccessError);
      await expect(setAgencyPortalActivation(session(false), { portalId: DIRECT.slug, activated: true })).rejects.toThrow(/doar administratorul agenției/);
      await expect(requestPortalActivationForSession(session(false), { portalId: DIRECT.slug })).rejects.toThrow(/doar administratorul agenției/);
    });
    expect(apply).not.toHaveBeenCalled();
    expect(writes).toHaveLength(0);
    expect(selfEmail).not.toHaveBeenCalled();
  });
  it("agenția demonstrativă rămâne oprită", async () => {
    const { selfActivatePortalForSession } = await load();
    demo.refuse = true;
    await inAgency([DIRECT], () => expect(selfActivatePortalForSession(session(true), { portalId: DIRECT.slug })).rejects.toThrow(/demonstrativă/));
    expect(apply).not.toHaveBeenCalled();
  });
});

describe("AP1 — portal ascuns sau dezactivat", () => {
  it("ascuns agențiilor: refuzat după identificator, pe orice drum", async () => {
    const { selfActivatePortalForSession, requestPortalActivationForSession } = await load();
    const { setAgencyPortalActivation } = await import("@/lib/agency-portal-setup.functions");
    await inAgency([DIRECT, HIDDEN], async () => {
      await expect(selfActivatePortalForSession(session(true), { portalId: HIDDEN.slug })).rejects.toThrow("Portal necunoscut.");
      await expect(requestPortalActivationForSession(session(true), { portalId: HIDDEN.slug })).rejects.toThrow("Portal necunoscut.");
      await expect(setAgencyPortalActivation(session(true), { portalId: HIDDEN.slug, activated: true })).rejects.toThrow("Portal necunoscut.");
    });
    expect(apply).not.toHaveBeenCalled();
  });
  it("chiar dacă lista cererii l-ar conține, serverul îl recitește din bază și refuză", async () => {
    const { selfActivatePortalForSession } = await load();
    ROWS.list = [HIDDEN];
    await withFeedDefinitions([dynamicPortalDefinition(HIDDEN)], () => expect(selfActivatePortalForSession(session(true), { portalId: HIDDEN.slug })).rejects.toThrow("Portal necunoscut."));
    // Ascuns între timp: lista cererii este veche, baza spune altceva.
    ROWS.list = [{ ...DIRECT, agency_visible: false }];
    await withFeedDefinitions([dynamicPortalDefinition(DIRECT)], () => expect(selfActivatePortalForSession(session(true), { portalId: DIRECT.slug })).rejects.toThrow("Portal necunoscut."));
    ROWS.list = [];
    await withFeedDefinitions([dynamicPortalDefinition(DIRECT)], () => expect(selfActivatePortalForSession(session(true), { portalId: DIRECT.slug })).rejects.toThrow("Portal necunoscut."));
    expect(apply).not.toHaveBeenCalled();
    expect(writes).toHaveLength(0);
  });
  it("dezactivat: refuzat", async () => {
    const { selfActivatePortalForSession, requestPortalActivationForSession } = await load();
    const { setAgencyPortalActivation } = await import("@/lib/agency-portal-setup.functions");
    await inAgency([OFF], async () => {
      await expect(selfActivatePortalForSession(session(true), { portalId: OFF.slug })).rejects.toThrow("Portal necunoscut.");
      await expect(requestPortalActivationForSession(session(true), { portalId: OFF.slug })).rejects.toThrow("Portal necunoscut.");
      await expect(setAgencyPortalActivation(session(true), { portalId: OFF.slug, activated: true })).rejects.toThrow("Portal necunoscut.");
    });
    expect(apply).not.toHaveBeenCalled();
  });
});

describe("AP1 — unde cererea rămâne", () => {
  it("portalul cu confirmare nu se activează direct", async () => {
    const { selfActivatePortalForSession } = await load();
    const { setAgencyPortalActivation } = await import("@/lib/agency-portal-setup.functions");
    const { CONFIRMATION_NEEDS_APPROVAL } = await import("@/lib/portals/portal-confirmation");
    await inAgency([CONFIRM], async () => {
      expect(portalActivationMode("imox")).toBe("portal_confirmation");
      await expect(selfActivatePortalForSession(session(true), { portalId: "imox" })).rejects.toThrow(/doar cu aprobarea echipei Habitoo/);
      await expect(setAgencyPortalActivation(session(true), { portalId: "imox", activated: true })).rejects.toThrow(CONFIRMATION_NEEDS_APPROVAL);
    });
    expect(apply).not.toHaveBeenCalled();
  });
  it("PropertyBook: cererea pleacă la portal și rămâne în așteptare", async () => {
    const { selfActivatePortalForSession, requestPortalActivationForSession } = await load();
    const { setAgencyPortalActivation, ACTIVATION_NEEDS_APPROVAL } = await import("@/lib/agency-portal-setup.functions");
    await inAgency([BOOK], async () => {
      await expect(selfActivatePortalForSession(session(true), { portalId: BOOK.slug })).rejects.toThrow(/doar cu aprobarea echipei Habitoo/);
      await expect(setAgencyPortalActivation(session(true), { portalId: BOOK.slug, activated: true })).rejects.toThrow(ACTIVATION_NEEDS_APPROVAL);
      const out = await requestPortalActivationForSession(session(true), { portalId: BOOK.slug });
      expect(out).toMatchObject({ ok: true, alreadyPending: false });
      expect(out).not.toHaveProperty("activated");
    });
    expect(requests()).toHaveLength(1);
    expect(requests()[0]?.row).toMatchObject({ portal: BOOK.slug, status: "pending", provider_notify_required: true });
    expect(noticeEmail).toHaveBeenCalledTimes(1);
    expect(apply).not.toHaveBeenCalled();
  });
  it("portalul cu cerere de cheie (VDI.ro): cererea de cheie, nu activare", async () => {
    const { selfActivatePortalForSession, requestPortalActivationForSession } = await load();
    await inAgency([DIRECT], async () => {
      await expect(selfActivatePortalForSession(session(true), { portalId: "vdi" })).rejects.toThrow(/doar cu aprobarea echipei Habitoo/);
      const out = await requestPortalActivationForSession(session(true), { portalId: "vdi" });
      expect(out).toMatchObject({ ok: true, alreadyPending: false });
      expect(out).not.toHaveProperty("activated");
    });
    expect(requests()).toHaveLength(1);
    expect(requests()[0]?.row).toMatchObject({ portal: "vdi", status: "approved", provider_notify_required: true });
    expect(keyEmail).toHaveBeenCalledTimes(1);
    expect(apply).not.toHaveBeenCalled();
  });
});

describe("AP1 — cererea trimisă de o pagină sau o aplicație deschisă dinainte", () => {
  it("la un portal devenit direct, serverul îl activează și răspunde în forma cererii", async () => {
    const { requestPortalActivationForSession } = await load();
    const out = await inAgency([DIRECT], () => requestPortalActivationForSession(session(true), { portalId: DIRECT.slug, note: "te rog" }));
    expect(out).toEqual({ ok: true, alreadyPending: false, providerNotify: null, activated: true });
    expect(apply).toHaveBeenCalledWith({ organizationId: ORG, portalId: DIRECT.slug, activated: true, actorId: ADMIN, source: "self_service" });
    expect(requests()).toHaveLength(0);
    expect(requestEmail).not.toHaveBeenCalled();
    expect(selfEmail).toHaveBeenCalledTimes(1);
  });
  it("la fel la portalurile fixe trecute pe activare directă", async () => {
    const { requestPortalActivationForSession } = await load();
    for (const id of ["vumsi", "homedirect"]) {
      const out = await inAgency([], () => requestPortalActivationForSession(session(true), { portalId: id }));
      expect(out).toMatchObject({ ok: true, alreadyPending: false, activated: true });
    }
    expect(apply).toHaveBeenCalledTimes(2);
    expect(requests()).toHaveLength(0);
  });
});

describe("AP1 — textele", () => {
  it("cardul: „Activează”, nu „Solicită activarea”, iar descrierea nu mai pomenește aprobarea", () => {
    const definition = dynamicPortalDefinition(DIRECT);
    expect(agencyPortalCardState({ activated: false, activation: definition.activation, request: null })).toMatchObject({ key: "activate", buttonLabel: "Activează" });
    expect(definition.description).toBe("Portal Exemplu primește anunțurile numai de la agențiile care îl activează. Administratorul agenției îl activează singur, pe loc.");
    expect(definition.description).not.toMatch(/aprob/i);
    const page = readFileSync("src/components/app/AgencyPortalSetupPage.tsx", "utf8");
    expect(page).toContain("Activează portalul");
  });
  it("paginile publice: „Activezi singur” la portalurile directe, nu și la cel cu confirmare sau cu cerere", () => {
    expect(integrationBadges(dynamicPortalDefinition(DIRECT))).toContain("Activezi singur");
    expect(integrationBadges(publicPortalDefinition(CONFIRM))).not.toContain("Activezi singur");
    expect(integrationBadges(dynamicPortalDefinition(BOOK))).not.toContain("Activezi singur");
    const page = buildDynamicIntegrationPage(dynamicPortalDefinition(DIRECT));
    expect(page.activationText).toBe("Administratorul agenției activează Portal Exemplu din Setări → Portaluri.");
    expect(page.notes[0]).toBe("Agenția decide activarea; fără activare, portalul nu preia anunțuri.");
    for (const slug of ["vumsi", "homedirect"]) {
      const fixed = INTEGRATION_PAGES.find((p) => p.slug === slug)!;
      expect(integrationBadges(fixed.definition)).toContain("Activezi singur");
      const text = [fixed.description, ...fixed.intro, fixed.activationText, ...fixed.faq.map((f) => f.a)].join(" ");
      expect(text).toMatch(/activează singur/);
      expect(text).not.toMatch(/echipa Habitoo (o )?aprobă|cere activarea|solicită activarea|După aprobare/);
    }
  });
  it("„Portaluri API”: prima opțiune este „Direct de agenție, fără aprobare” și este cea implicită", () => {
    const dialog = readFileSync("src/components/superadmin/PartnerPortalDialog.tsx", "utf8");
    const direct = dialog.indexOf('<SelectItem value="approval">Direct de agenție, fără aprobare</SelectItem>');
    const confirmation = dialog.indexOf('<SelectItem value="portal_confirmation">Cu confirmarea portalului</SelectItem>');
    expect(direct).toBeGreaterThan(-1);
    expect(confirmation).toBeGreaterThan(direct);
    expect(dialog).not.toContain("Cu aprobarea Habitoo");
    expect(dialog).toMatch(/initial\?\?\{[^}]*activation_mode:"approval"/);
    const admin = readFileSync("src/lib/partner-api/admin.functions.ts", "utf8");
    expect(admin).toContain('activation_mode:z.enum(PORTAL_ACTIVATION_MODES).default("approval")');
  });
});

describe("AP1 — data paginilor publice schimbate", () => {
  it("numai paginile Vumsi.com și HomeDirect.ro primesc data nouă", async () => {
    const { contentModified } = await import("@/lib/marketing/content-revisions");
    expect(contentModified("/integrari/vumsi")).toBe("2027-01-02");
    expect(contentModified("/integrari/homedirect")).toBe("2027-01-02");
    expect(contentModified("/integrari/storia")).toBe("2026-12-29");
    // IN1 (aceeași zi): lista /integrari și paginile cu activarea corectată au primit și ele data nouă.
    expect(contentModified("/integrari/imobiliare-ro")).toBe("2027-01-02");
    expect(contentModified("/integrari")).toBe("2027-01-02");
    expect(contentModified("/integrari/dealalert")).toBe("2026-11-17");
  });
});
