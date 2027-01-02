// MB3 — portalurile în aplicația de telefon: administrator și agent, portal ascuns, activare directă, cerere cu
// confirmare, portal cu cheie, programare, lucru în grup cu rezultate amestecate și contractul operațiilor (numai
// adăugiri). Doar date inventate; nucleele site-ului sunt simulate: nimic nu se activează, nu se publică și nu se retrage.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  active: vi.fn(async () => undefined),
  catalog: vi.fn(), orgAdmin: vi.fn(), request: vi.fn(), setActive: vi.fn(), setup: vi.fn(), dynamic: vi.fn(),
  panel: vi.fn(), stats: vi.fn(), cancelConfirmation: vi.fn(),
  resolveOrg: vi.fn(), access: vi.fn(), matrix: vi.fn(),
  schedule: vi.fn(), cancelSchedules: vi.fn(), enqueue: vi.fn(),
  overview: vi.fn(), activity: vi.fn(), selectionState: vi.fn(), startSelection: vi.fn(),
  preview: vi.fn(), startRepublish: vi.fn(), batch: vi.fn(), stop: vi.fn(),
  renewRead: vi.fn(), renewWrite: vi.fn(),
  defs: {} as Record<string, { dynamic_feed?: boolean; authentication: string[] }>,
  fields: {} as Record<string, unknown[]>,
}));
vi.mock("@/lib/mobile-api.server", () => ({
  assertMobileOrgActive: core.active,
  userMessage: (problem: unknown, fallback: string) => {
    if (problem instanceof Error && "status" in problem) throw problem;
    return problem instanceof Error && problem.message ? problem.message : fallback;
  },
}));
vi.mock("@/lib/portal-activation.functions", () => ({ agencyPortalCatalogForSession: core.catalog, requireOrgAdminOrg: core.orgAdmin, requestPortalActivationForSession: core.request }));
vi.mock("@/lib/agency-portal-setup.functions", () => ({ agencyEditableFields: (id: string) => core.fields[id] ?? [], loadAgencyPortalSetup: core.setup, setAgencyPortalActivation: core.setActive }));
vi.mock("@/lib/dynamic-feed-portals.server", () => ({ loadDynamicFeedPortals: core.dynamic }));
vi.mock("@/lib/portal-confirmation.server", () => ({ loadPortalConfirmationPanel: core.panel, loadPortalConfirmationStats: core.stats, cancelPortalConfirmation: core.cancelConfirmation }));
vi.mock("@/lib/portals.functions", () => ({ resolvePublishingOrg: core.resolveOrg, assertPortalPropertyAccess: core.access, loadPropertiesPortalMatrix: core.matrix, activatedPortalIds: async () => new Set<string>() }));
vi.mock("@/lib/portals/publish-schedule.server", () => ({ schedulePortalPublishCore: core.schedule, cancelActiveSchedules: core.cancelSchedules }));
vi.mock("@/lib/portals/publish-enqueue.server", () => ({ enqueuePublishJobsForOrg: core.enqueue }));
vi.mock("@/lib/portals/bulk-read.server", () => ({ loadPortalBulkOverview: core.overview, loadPortalBulkActivity: core.activity }));
vi.mock("@/lib/portals/bulk-start.server", () => ({ loadBulkSelectionState: core.selectionState, startPortalBulkSelectionCore: core.startSelection }));
vi.mock("@/lib/portals/republish-run.server", () => ({ republishPreviewCore: core.preview, startRepublishCore: core.startRepublish, republishBatchCore: core.batch, stopRepublishCore: core.stop }));
vi.mock("@/lib/portals/storia/auto-renew-property.server", () => ({ readPropertyStoriaAutoRenew: core.renewRead, writePropertyStoriaAutoRenew: core.renewWrite }));
vi.mock("@/lib/portals/paginated-read.server", () => ({ readPortalRows: async (run: () => unknown) => run() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { marker: "admin" } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/portals/registry", async (original) => ({
  ...(await original<typeof import("@/lib/portals/registry")>()),
  getPortalDefinition: (id: string) => core.defs[id] ?? null,
  portalLogoIds: (id: string) => [id],
  portalDisplayName: (id: string) => `Portal ${id}`,
}));
vi.mock("@/components/app/PortalLogo", () => ({ publicPortalLogoSrc: (id: string) => `/sigle/${id}.svg` }));

import { BulkActivity, BulkStart, BulkState, HubActOutput, HubPortalDetail, HubPortalList, Republish } from "@/lib/api-schemas/mobile-portal-hub";
import { PropertyPortals } from "@/lib/api-schemas/mobile";
import { contractBreaks, type ContractOp } from "@/lib/mobile-contract-compare";
import { BULK_TEXT, bulkListingRows, bulkRows, canSchedulePortal, hiddenDynamicPortals, HUB_TEXT, hubKind, hubList, REPUBLISH_TEXT, republishCountText, resendLabel, SCHEDULE_TEXT, scheduleForm, scheduleMoment, scheduleView, STORIA_RENEW_TEXT } from "@/lib/mobile-portal-hub";
import * as hub from "@/lib/mobile-portal-hub.server";
import { mobilePortalRows, mobilePortalRules } from "@/lib/mobile-portals";
import { CONFIRMATION_CONSENT_REQUIRED } from "@/lib/portals/portal-confirmation";
import { formatScheduleLabel } from "@/lib/portals/publish-schedule";

const ORG = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const AGENT = "33333333-3333-4333-8333-333333333333";
const PROPERTY = "44444444-4444-4444-8444-444444444444";
const OTHER = "55555555-5555-4555-8555-555555555555";
const ORIGIN = "https://crm.exemplu.invalid";
const caller = (userId = ADMIN) => ({ supabase: db, userId });

type Item = { id: string; displayName: string; description: string; availability: string; activated: boolean; activation: string; connectionStatus: string; request: { id: string; status: string; requestedAt: string; rejectionReason: string | null } | null; companyDataMissing: string[] };
const item = (id: string, over: Partial<Item> = {}): Item => ({ id, displayName: `Portal ${id}`, description: `Descrierea ${id}.`, availability: "available", activated: false, activation: "self_service", connectionStatus: "disconnected", request: null, companyDataMissing: [], ...over });
const setupOf = (id: string, over: Record<string, unknown> = {}) => ({
  id, displayName: `Portal ${id}`, description: "", accessSource: `Cum ajunge ${id} la anunțuri.`, website: null, docs: null, activation: "self_service", oauth: false, fields: core.fields[id] ?? [], usesHabitooKey: false,
  supportsConnectionTest: false, feedOnly: true, feedUrl: null, feedUrlCsv: null, feedKeyHint: null, instructions: null, keys: [],
  connection: { activated: false, status: "disconnected", hasPortalCredential: false, hasWebhookSecret: false, keyMode: null, externalAccountId: null, endpointUrl: null, lastSyncAt: null, lastSyncError: null },
  ...over,
});
const panelOf = (state: string, over: Record<string, unknown> = {}) => ({ portalId: "confirm-ro", name: "Confirm.ro", state, accountUrl: "https://confirm.exemplu.invalid/cont", rules: [{ label: "Limită", text: "Cel mult 50 de anunțuri." }], consentText: "Am cont de agenție pe Confirm.ro.", cui: "RO00000000", requestedAt: "1 ianuarie 2027, 15:20", rejectionReason: null, listingLimit: 50, portalStep: "Cere verificarea din contul tău.", ...over });

let world: { role: "admin" | "agent"; items: Item[]; bulkItems: unknown[]; properties: unknown[] };
const db = {
  from: (table: string) => {
    const rows = () => (table === "portal_bulk_items" ? world.bulkItems : world.properties);
    const chain: Record<string, unknown> = { select: () => chain, in: () => chain, order: async () => ({ data: rows(), error: null }) };
    return chain;
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  world = {
    role: "admin",
    bulkItems: [],
    properties: [],
    items: [
      item("direct-ro"),
      item("ascuns-ro"),
      item("oprit-ro"),
      item("confirm-ro", { activation: "portal_confirmation" }),
      item("propertybook-ro", { activation: "approval" }),
      item("imospot", { activation: "approval" }),
      item("cont-ro", { activation: "oauth" }),
    ],
  };
  core.defs = { "direct-ro": { dynamic_feed: true, authentication: [] }, "ascuns-ro": { dynamic_feed: true, authentication: [] }, "oprit-ro": { dynamic_feed: true, authentication: [] }, "confirm-ro": { dynamic_feed: true, authentication: [] }, "propertybook-ro": { dynamic_feed: true, authentication: [] }, imospot: { authentication: ["api_key"] }, "cont-ro": { authentication: ["oauth"] } };
  core.fields = { imospot: [{ key: "api_key", label: "Cheie API Imospot", secret: true, target: "credentials" }] };
  core.catalog.mockImplementation(async () => {
    if (world.role !== "admin") throw new Error("Acces refuzat: doar administratorul agenției poate cere activarea unui portal.");
    return world.items;
  });
  core.orgAdmin.mockImplementation(async () => ORG);
  core.dynamic.mockImplementation(async () => [
    { slug: "direct-ro", active: true, agency_visible: true }, { slug: "ascuns-ro", active: true, agency_visible: false }, { slug: "oprit-ro", active: false, agency_visible: true },
    { slug: "confirm-ro", active: true, agency_visible: true }, { slug: "propertybook-ro", active: true },
  ]);
  core.setup.mockImplementation(async (_org: string, id: string) => setupOf(id, id === "cont-ro" ? { oauth: true } : {}));
  core.panel.mockImplementation(async () => panelOf("inactive"));
  core.stats.mockImplementation(async () => ({ published: 1234, limit: 2000, missingSector: { count: 2, items: [] } }));
  core.setActive.mockImplementation(async (_ctx: unknown, input: { activated: boolean }) => ({ ok: true, activated: input.activated }));
  core.request.mockImplementation(async () => ({ ok: true, alreadyPending: false, providerNotify: null }));
  core.resolveOrg.mockImplementation(async () => ({ organizationId: ORG, superadmin: false, agentOnly: world.role !== "admin" }));
  core.access.mockImplementation(async (input: { propertyId: string }) => {
    if (input.propertyId === OTHER) throw new Error("Proprietatea nu a fost găsită.");
  });
  core.matrix.mockImplementation(async () => ({ canManage: true, contactBlocks: {}, properties: { [PROPERTY]: [cell("zup"), cell("storia")] } }));
  core.cancelSchedules.mockImplementation(async () => 1);
  core.schedule.mockImplementation(async () => ({ ok: true, id: "programare" }));
});

const cell = (portalId: string, over: Record<string, unknown> = {}) => ({
  portalId, portalName: `Portal ${portalId}`, logo: "", availability: "available", selected: false, configured: true, listingStatus: "none", state: "not_selected", pushSupported: true,
  lastSyncAt: null, lastError: null, mediaWarning: null, externalId: null, publicUrl: null, publicWarning: null, offerLinks: [], olxLinks: [], promotionFlag: false, promoted: false, missingRequirements: [], unconfirmedUpdate: false, ...over,
});
const refusal = async (run: () => Promise<unknown>) => run().then(() => null, (error: { status?: number; message?: string }) => ({ status: error.status, message: error.message }));

describe("MB3 ecranul „Portaluri”: numai administratorul agenției", () => {
  it("agentul primește refuzul paginii de pe site și nimic despre portaluri", async () => {
    world.role = "agent";
    expect(await refusal(() => hub.mobileAgencyPortals(caller(AGENT), ORIGIN))).toEqual({ status: 403, message: HUB_TEXT.adminOnly });
    expect(await refusal(() => hub.mobileAgencyPortal(caller(AGENT), "direct-ro", ORIGIN))).toEqual({ status: 403, message: HUB_TEXT.adminOnly });
    expect(await refusal(() => hub.mobileAgencyPortalAct(caller(AGENT), { id: "direct-ro", action: "activate" }, ORIGIN))).toEqual({ status: 403, message: HUB_TEXT.adminOnly });
    expect(core.setActive).not.toHaveBeenCalled();
    expect(core.request).not.toHaveBeenCalled();
  });

  it("agenția suspendată este oprită înaintea oricărei citiri", async () => {
    core.active.mockRejectedValueOnce(Object.assign(new Error("Contul agenției nu are acces."), { status: 403 }));
    expect((await refusal(() => hub.mobileAgencyPortals(caller(), ORIGIN)))?.status).toBe(403);
    expect(core.catalog).not.toHaveBeenCalled();
  });

  it("administratorul vede lista site-ului, cu sigle, stare și felul activării; portalul ascuns și cel dezactivat lipsesc", async () => {
    const list = HubPortalList.parse(await hub.mobileAgencyPortals(caller(), ORIGIN));
    expect(list.portals.map((portal) => [portal.id, portal.kind])).toEqual([["direct-ro", "direct"], ["confirm-ro", "confirmation"], ["propertybook-ro", "notice"], ["imospot", "site"], ["cont-ro", "site"]]);
    expect(list.portals[0]).toMatchObject({ name: "Portal direct-ro", logos: [`${ORIGIN}/sigle/direct-ro.svg`], stateLabel: "Neactivat", stateTone: "quiet", hint: "Se activează pe loc" });
  });

  it("starea cardului urmează grila de pe site: activ, solicitat, eroare, refuzat", async () => {
    world.items = [
      item("direct-ro", { activated: true, connectionStatus: "connected" }),
      item("propertybook-ro", { activation: "approval", request: { id: "c1", status: "pending", requestedAt: "2027-01-01T10:00:00Z", rejectionReason: null } }),
      item("cont-ro", { activation: "oauth", activated: true, connectionStatus: "error" }),
      item("confirm-ro", { activation: "portal_confirmation", request: { id: "c2", status: "rejected", requestedAt: "2027-01-01T10:00:00Z", rejectionReason: "CUI diferit." } }),
    ];
    const list = await hub.mobileAgencyPortals(caller(), ORIGIN);
    expect(list.portals.map((portal) => [portal.stateLabel, portal.stateTone])).toEqual([["Activ", "good"], ["Solicitat", "waiting"], ["Eroare", "bad"], ["Refuzat", "bad"]]);
  });
});

describe("MB3 portal ascuns agențiilor sau dezactivat", () => {
  it("nu are pagină și nu poate fi activat nici cu identificatorul trimis direct", async () => {
    for (const id of ["ascuns-ro", "oprit-ro", "inventat-ro"]) {
      expect(await refusal(() => hub.mobileAgencyPortal(caller(), id, ORIGIN))).toEqual({ status: 404, message: HUB_TEXT.unknown });
      expect(await refusal(() => hub.mobileAgencyPortalAct(caller(), { id, action: "activate" }, ORIGIN))).toEqual({ status: 404, message: HUB_TEXT.unknown });
      expect(await refusal(() => hub.mobileAgencyPortalAct(caller(), { id, action: "request", consent: true }, ORIGIN))).toEqual({ status: 404, message: HUB_TEXT.unknown });
    }
    expect(core.setActive).not.toHaveBeenCalled();
    expect(core.request).not.toHaveBeenCalled();
  });

  it("regula pură: ascuns sau dezactivat, oricum ar veni din catalog", () => {
    const hidden = hiddenDynamicPortals([{ slug: "a", active: true, agency_visible: false }, { slug: "b", active: false }, { slug: "c", active: true }]);
    expect([...hidden]).toEqual(["a", "b"]);
    expect(hubList([{ id: "a", availability: "available" }, { id: "c", availability: "available" }, { id: "imobiliare_ro", availability: "available" }, { id: "d", availability: "coming_soon" }, { id: "e", availability: "available" }], hidden).map((row) => row.id)).toEqual(["c", "e", "imobiliare_ro"]);
  });
});

describe("MB3 activarea directă", () => {
  it("portalul care nu cere nimic se activează pe loc, prin funcția site-ului", async () => {
    const detail = HubPortalDetail.parse(await hub.mobileAgencyPortal(caller(), "direct-ro", ORIGIN));
    expect(detail.actions).toEqual([expect.objectContaining({ id: "activate", label: HUB_TEXT.activate, question: null, disabled: null })]);
    expect(detail.links).toEqual([]);
    world.items[0] = item("direct-ro", { activated: true, connectionStatus: "connected" });
    // Portalul deja activ nu mai are butonul „Activează”: cererea este refuzată, fără nicio scriere.
    expect((await refusal(() => hub.mobileAgencyPortalAct(caller(), { id: "direct-ro", action: "activate" }, ORIGIN)))?.status).toBe(409);
    expect(core.setActive).not.toHaveBeenCalled();
  });

  it("activează o singură dată și răspunde cu pagina recitită", async () => {
    core.setActive.mockImplementationOnce(async () => {
      world.items[0] = item("direct-ro", { activated: true, connectionStatus: "connected" });
      return { ok: true, activated: true };
    });
    const answer = HubActOutput.parse(await hub.mobileAgencyPortalAct(caller(), { id: "direct-ro", action: "activate" }, ORIGIN));
    expect(core.setActive).toHaveBeenCalledTimes(1);
    expect(core.setActive.mock.calls[0]?.[1]).toEqual({ portalId: "direct-ro", activated: true });
    expect(answer.message).toBe(HUB_TEXT.activated);
    expect(answer.portal.stateLabel).toBe("Activ");
    expect(answer.portal.actions.map((a) => a.id)).toEqual(["deactivate"]);
  });

  it("refuzul site-ului ajunge cu propoziția lui (agenția demonstrativă, portal necunoscut)", async () => {
    core.setActive.mockRejectedValueOnce(new Error("Agenția demonstrativă nu poate activa portaluri."));
    expect(await refusal(() => hub.mobileAgencyPortalAct(caller(), { id: "direct-ro", action: "activate" }, ORIGIN))).toEqual({ status: 400, message: "Agenția demonstrativă nu poate activa portaluri." });
  });

  it("dezactivarea cere confirmarea, cu întrebarea ferestrei de pe site", async () => {
    world.items[0] = item("direct-ro", { activated: true, connectionStatus: "connected" });
    const detail = await hub.mobileAgencyPortal(caller(), "direct-ro", ORIGIN);
    expect(detail.actions[0]).toMatchObject({ id: "deactivate", question: HUB_TEXT.deactivateQuestion, questionDetail: HUB_TEXT.deactivateDetail, style: "danger" });
    expect(await refusal(() => hub.mobileAgencyPortalAct(caller(), { id: "direct-ro", action: "deactivate" }, ORIGIN))).toEqual({ status: 400, message: HUB_TEXT.confirmFirst });
    expect(core.setActive).not.toHaveBeenCalled();
    await hub.mobileAgencyPortalAct(caller(), { id: "direct-ro", action: "deactivate", confirmed: true }, ORIGIN);
    expect(core.setActive.mock.calls[0]?.[1]).toEqual({ portalId: "direct-ro", activated: false });
  });
});

describe("MB3 portalul cu confirmare își păstrează pașii și textele", () => {
  it("neactivat: contul verificat, regulile, acordul de bifat și „Cere activarea”", async () => {
    const detail = HubPortalDetail.parse(await hub.mobileAgencyPortal(caller(), "confirm-ro", ORIGIN));
    expect(detail.kind).toBe("confirmation");
    expect(detail.blocks[0]?.title).toBe("Ai nevoie de un cont verificat pe Confirm.ro");
    expect(detail.blocks[0]?.text).toContain("Cere verificarea din contul tău.");
    expect(detail.blocks[0]?.text).toContain("CUI în Habitoo: RO00000000");
    expect(detail.rules).toEqual([{ label: "Limită", text: "Cel mult 50 de anunțuri." }]);
    expect(detail.consent).toBe("Am cont de agenție pe Confirm.ro.");
    expect(detail.actions).toEqual([expect.objectContaining({ id: "request", label: "Cere activarea", needsConsent: true, disabled: null })]);
    expect(detail.links).toEqual([{ label: "Creează cont pe Confirm.ro", url: "https://confirm.exemplu.invalid/cont" }]);
  });

  it("cererea pleacă prin funcția site-ului, cu bifa așa cum a fost trimisă; fără acord, refuzul site-ului", async () => {
    await hub.mobileAgencyPortalAct(caller(), { id: "confirm-ro", action: "request", consent: true }, ORIGIN).then((answer) => expect(answer.message).toBe(HUB_TEXT.sent));
    expect(core.request.mock.calls[0]?.[1]).toEqual({ portalId: "confirm-ro", consent: true });
    core.request.mockRejectedValueOnce(new Error(CONFIRMATION_CONSENT_REQUIRED));
    expect(await refusal(() => hub.mobileAgencyPortalAct(caller(), { id: "confirm-ro", action: "request" }, ORIGIN))).toEqual({ status: 400, message: CONFIRMATION_CONSENT_REQUIRED });
    expect(core.request.mock.calls[1]?.[1]).toEqual({ portalId: "confirm-ro", consent: false });
    expect(core.setActive).not.toHaveBeenCalled();
  });

  it("fără CUI, butonul spune de ce nu poate fi apăsat și serverul refuză", async () => {
    core.panel.mockImplementation(async () => panelOf("inactive", { cui: null }));
    const detail = await hub.mobileAgencyPortal(caller(), "confirm-ro", ORIGIN);
    expect(detail.actions[0]?.disabled).toBe(HUB_TEXT.noCui);
    expect(detail.links.map((link) => link.url)).toContain(`${ORIGIN}/app/settings?tab=agency`);
    expect(await refusal(() => hub.mobileAgencyPortalAct(caller(), { id: "confirm-ro", action: "request", consent: true }, ORIGIN))).toEqual({ status: 400, message: HUB_TEXT.noCui });
    expect(core.request).not.toHaveBeenCalled();
  });

  it("în așteptare: cei trei pași, momentul cererii și „Anulează cererea”", async () => {
    core.panel.mockImplementation(async () => panelOf("pending"));
    const detail = await hub.mobileAgencyPortal(caller(), "confirm-ro", ORIGIN);
    expect(detail.stateLabel).toBe("În așteptare");
    expect(detail.steps).toEqual([
      { title: "Cererea trimisă", detail: "1 ianuarie 2027, 15:20", done: true },
      { title: "Confirm.ro verifică firma", detail: "Confirmarea vine de la ei", done: false },
      { title: "Portalul devine activ", detail: "Apoi alegi ce anunțuri publici", done: false },
    ]);
    expect(detail.actions.map((a) => a.id)).toEqual(["cancel_request"]);
    await hub.mobileAgencyPortalAct(caller(), { id: "confirm-ro", action: "cancel_request" }, ORIGIN).then((answer) => expect(answer.message).toBe(HUB_TEXT.cancelled));
    expect(core.cancelConfirmation).toHaveBeenCalledWith({ organizationId: ORG, userId: ADMIN, portalId: "confirm-ro" });
    // O acțiune pe care pagina nu o arată în această stare este refuzată.
    expect((await refusal(() => hub.mobileAgencyPortalAct(caller(), { id: "confirm-ro", action: "activate" }, ORIGIN)))?.status).toBe(409);
  });

  it("refuzat: motivul respingerii se vede, apoi formularul cererii", async () => {
    core.panel.mockImplementation(async () => panelOf("rejected", { rejectionReason: "CUI-ul nu se potrivește." }));
    const detail = await hub.mobileAgencyPortal(caller(), "confirm-ro", ORIGIN);
    expect(detail.stateLabel).toBe("Refuzat");
    expect(detail.blocks[0]).toEqual({ title: "Confirm.ro nu a confirmat contul", text: "Motivul primit: CUI-ul nu se potrivește.", tone: "bad" });
    expect(detail.actions[0]).toMatchObject({ id: "request", label: "Cere din nou activarea", needsConsent: true });
  });

  it("activ: cifrele portalului și dezactivarea cu întrebarea ei", async () => {
    core.panel.mockImplementation(async () => panelOf("active"));
    const detail = await hub.mobileAgencyPortal(caller(), "confirm-ro", ORIGIN);
    expect(detail.figures).toBe("Publicate: 1.234 din 2.000");
    expect(detail.blocks.map((block) => block.text).join(" ")).toContain("2 anunțuri din București nu au sectorul completat");
    expect(detail.actions[0]).toMatchObject({ id: "deactivate", question: "Dezactivezi Confirm.ro și retragi anunțurile?" });
  });
});

describe("MB3 portalul cu cheie, parolă sau cont de conectat", () => {
  it("arată ce lipsește și pagina de pe site; nu are buton de activare și nu cere nimic secret", async () => {
    const detail = HubPortalDetail.parse(await hub.mobileAgencyPortal(caller(), "imospot", ORIGIN));
    expect(detail.kind).toBe("site");
    expect(detail.missing).toEqual(["Cheia emisă de Imospot", "Cheie API Imospot"]);
    expect(detail.actions).toEqual([]);
    expect(detail.links).toEqual([{ label: HUB_TEXT.onSite, url: `${ORIGIN}/app/portaluri/imospot` }]);
    expect(JSON.stringify(detail)).not.toMatch(/password|secret|token/i);
    for (const action of ["activate", "request", "deactivate"] as const) {
      expect(await refusal(() => hub.mobileAgencyPortalAct(caller(), { id: "imospot", action, consent: true, confirmed: true }, ORIGIN))).toEqual({ status: 409, message: HUB_TEXT.siteOnly });
    }
    expect(core.setActive).not.toHaveBeenCalled();
    expect(core.request).not.toHaveBeenCalled();
  });

  it("contul de conectat se deschide tot pe site", async () => {
    const detail = await hub.mobileAgencyPortal(caller(), "cont-ro", ORIGIN);
    expect(detail.missing).toEqual(["Conectarea contului"]);
    expect(detail.links[0]?.url).toBe(`${ORIGIN}/app/portaluri/cont-ro`);
  });

  it("regula pură a felului de activare", () => {
    const facts = (over: Record<string, unknown>) => ({ id: "x", activation: "self_service" as const, fields: 0, oauth: false, ...over });
    expect(hubKind(facts({}))).toBe("direct");
    expect(hubKind(facts({ fields: 1 }))).toBe("site");
    expect(hubKind(facts({ oauth: true }))).toBe("site");
    expect(hubKind(facts({ activation: "approval" }))).toBe("site");
    expect(hubKind(facts({ id: "vdi", activation: "approval" }))).toBe("site");
    expect(hubKind(facts({ id: "lacheie" }))).toBe("site");
    expect(hubKind(facts({ id: "facebook_catalog" }))).toBe("site");
    expect(hubKind(facts({ activation: "portal_confirmation", fields: 2 }))).toBe("confirmation");
    expect(hubKind(facts({ id: "propertybook-ro", activation: "approval" }))).toBe("notice");
  });
});

describe("MB3 portalul cu cerere trimisă portalului", () => {
  it("păstrează textul și butonul paginii de pe site; cererea în așteptare nu se trimite a doua oară", async () => {
    const detail = await hub.mobileAgencyPortal(caller(), "propertybook-ro", ORIGIN);
    expect(detail.blocks.at(-1)?.text).toContain("trimitem datele agenției către PropertyBook");
    expect(detail.actions[0]).toMatchObject({ id: "request", label: "Solicită activarea", disabled: null });
    await hub.mobileAgencyPortalAct(caller(), { id: "propertybook-ro", action: "request" }, ORIGIN).then((answer) => expect(answer.message).toContain("Portalul se activează după aprobarea echipei Habitoo."));
    world.items[4] = item("propertybook-ro", { activation: "approval", request: { id: "c", status: "pending", requestedAt: "2027-01-01T10:00:00Z", rejectionReason: null } });
    expect((await hub.mobileAgencyPortal(caller(), "propertybook-ro", ORIGIN)).actions[0]).toMatchObject({ label: "Cerere trimisă", disabled: "Cerere trimisă" });
    expect((await refusal(() => hub.mobileAgencyPortalAct(caller(), { id: "propertybook-ro", action: "request" }, ORIGIN)))?.status).toBe(400);
    expect(core.request).toHaveBeenCalledTimes(1);
  });
});

describe("MB3 programarea publicării", () => {
  const now = Date.parse("2027-01-02T10:00:00Z");

  it("fereastra propune mâine la 08:00, ora României, între marginile site-ului", () => {
    expect(scheduleForm(now)).toEqual({ note: SCHEDULE_TEXT.note, date: "2027-01-03", time: "08:00", minDate: "2027-01-02", maxDate: "2027-04-02" });
    expect(scheduleMoment("2027-01-03", "08:00", now)).toEqual({ iso: "2027-01-03T06:00:00.000Z" });
    expect(scheduleMoment("2027-01-02", "12:02", now)).toEqual({ problem: "Alege o oră cu cel puțin 5 minute în viitor." });
    expect(scheduleMoment("2027-06-01", "08:00", now)).toEqual({ problem: "Publicarea se poate programa cu cel mult 90 de zile înainte." });
    expect(scheduleMoment("mâine", "08:00", now)).toEqual({ problem: SCHEDULE_TEXT.pick });
    expect(scheduleView("2027-07-01T05:30:00.000Z")).toEqual({ at: "2027-07-01T05:30:00.000Z", label: "Programat: 01.07.2027, 08:30", date: "2027-07-01", time: "08:30" });
  });

  it("butonul apare cu condițiile cardului de pe site", () => {
    const ok = { canManage: true, canPublish: true, configured: true, selected: false, scheduled: false, lock: null } as const;
    expect(canSchedulePortal(ok)).toBe(true);
    expect(canSchedulePortal({ ...ok, lock: "missing" })).toBe(true);
    for (const over of [{ canManage: false }, { canPublish: false }, { configured: false }, { selected: true }, { scheduled: true }, { lock: "busy" as const }, { lock: "no_slots" as const }, { lock: "contact" as const }]) {
      expect(canSchedulePortal({ ...ok, ...over })).toBe(false);
    }
  });

  it("cardul trimite programarea cu data ei, iar textul „pe site” a dispărut", () => {
    const rules = mobilePortalRules({ scheduled: new Set(["zup"]), scheduledAt: new Map([["zup", "2027-01-03T06:00:00.000Z"]]) });
    const rows = mobilePortalRows([cell("zup"), cell("storia")] as never, rules, ORIGIN);
    const zup = rows.find((row) => row.id === "zup");
    expect(zup).toMatchObject({ scheduled: true, lock: "Publicare programată: 03.01.2027, 08:00.", canSchedule: false, canManageSchedule: true, schedule: { label: "Programat: 03.01.2027, 08:00", date: "2027-01-03", time: "08:00" } });
    expect(rows.find((row) => row.id === "storia")).toMatchObject({ schedule: null, canManageSchedule: false });
    expect(JSON.stringify(rows)).not.toContain("programată pe site");
    expect(PropertyPortals.shape.portals.element.parse(zup)).toBeTruthy();
    // Fără drept de modificare, nici programarea nu se poate schimba.
    expect(mobilePortalRows([cell("zup")] as never, mobilePortalRules({ ...rules, canManage: false }), ORIGIN)[0]).toMatchObject({ canSchedule: false, canManageSchedule: false });
  });

  it("„Retrimite” și „Reîncearcă” apar ca pe cardul de pe site", () => {
    const base = { portalId: "zup", canManage: true, configured: true, available: true, busy: false, error: true, unconfirmed: false, lastSyncAt: null };
    expect(resendLabel(base)).toBe("Reîncearcă");
    expect(resendLabel({ ...base, lastSyncAt: "2027-01-01T00:00:00Z" })).toBe("Retrimite");
    expect(resendLabel({ ...base, error: false, unconfirmed: true })).toBe("Retrimite");
    for (const over of [{ portalId: "ofera" }, { canManage: false }, { configured: false }, { busy: true }, { error: false }]) expect(resendLabel({ ...base, ...over })).toBeNull();
  });

  it("creează programarea prin nucleul site-ului și mută una existentă la ora nouă", async () => {
    const date = new Date(Date.now() + 2 * 24 * 3_600_000).toISOString().slice(0, 10);
    const answer = await hub.mobileSchedulePortal(caller(), { id: PROPERTY, portalId: "zup", date, time: "09:15" });
    expect(core.cancelSchedules).toHaveBeenCalledWith({ marker: "admin" }, expect.objectContaining({ organizationId: ORG, propertyId: PROPERTY, portalKeys: ["zup"], actorId: ADMIN }));
    const sent = core.schedule.mock.calls[0]?.[1] as { scheduledAt: string; portalId: string; actorId: string; superadmin: boolean };
    expect(sent).toMatchObject({ organizationId: ORG, propertyId: PROPERTY, portalId: "zup", actorId: ADMIN, superadmin: false });
    expect(answer).toEqual({ done: true, message: `Portal zup: programat pentru ${formatScheduleLabel(sent.scheduledAt)}.` });
  });

  it("ora nepermisă, anunțul altei agenții și refuzul nucleului nu programează nimic", async () => {
    expect(await refusal(() => hub.mobileSchedulePortal(caller(), { id: PROPERTY, portalId: "zup", date: "2020-01-01", time: "08:00" }))).toEqual({ status: 400, message: "Alege o oră cu cel puțin 5 minute în viitor." });
    expect((await refusal(() => hub.mobileSchedulePortal(caller(), { id: OTHER, portalId: "zup", date: "2027-06-01", time: "08:00" })))?.status).toBe(403);
    expect((await refusal(() => hub.mobileSchedulePortal(caller(), { id: PROPERTY, portalId: "necunoscut", date: "2027-06-01", time: "08:00" })))?.status).toBe(404);
    core.matrix.mockResolvedValueOnce({ canManage: false, contactBlocks: {}, properties: { [PROPERTY]: [cell("zup")] } });
    expect((await refusal(() => hub.mobileCancelSchedule(caller(AGENT), { id: PROPERTY, portalId: "zup" })))?.status).toBe(403);
    expect(core.schedule).not.toHaveBeenCalled();
    expect(core.cancelSchedules).not.toHaveBeenCalled();
    const date = new Date(Date.now() + 2 * 24 * 3_600_000).toISOString().slice(0, 10);
    core.schedule.mockRejectedValueOnce(new Error("Portal zup nu este activat pentru agenția ta."));
    expect(await refusal(() => hub.mobileSchedulePortal(caller(), { id: PROPERTY, portalId: "zup", date, time: "08:00" }))).toEqual({ status: 400, message: "Portal zup nu este activat pentru agenția ta." });
  });

  it("anularea spune ce a făcut; fără programare, nimic de anulat", async () => {
    expect(await hub.mobileCancelSchedule(caller(), { id: PROPERTY, portalId: "zup" })).toEqual({ done: true, message: "Portal zup: programarea a fost anulată." });
    core.cancelSchedules.mockResolvedValueOnce(0);
    expect(await hub.mobileCancelSchedule(caller(), { id: PROPERTY, portalId: "zup" })).toEqual({ done: false, message: SCHEDULE_TEXT.nothing });
  });

  it("„Publică acum” și „Retrimite” trimit un singur portal în coada site-ului; contactul lipsă oprește trimiterea", async () => {
    core.enqueue.mockResolvedValueOnce({ results: [{ portalId: "zup", portalName: "Portal zup", queued: true, message: null }] });
    expect(await hub.mobilePortalSend(caller(), { id: PROPERTY, portalId: "zup", action: "publish_now" })).toEqual({ done: true, message: "Portal zup: anunțul pleacă acum, în fundal." });
    expect(core.enqueue.mock.calls[0]?.[0]).toMatchObject({ organizationId: ORG, actorId: ADMIN, data: { propertyId: PROPERTY, selections: [{ portalId: "zup", enabled: true }], syncExisting: true } });
    core.enqueue.mockResolvedValueOnce({ results: [{ portalId: "zup", portalName: "Portal zup", queued: false, message: "Portalul are o operațiune în curs." }] });
    expect(await hub.mobilePortalSend(caller(), { id: PROPERTY, portalId: "zup", action: "resend" })).toEqual({ done: false, message: "Portalul are o operațiune în curs." });
    core.matrix.mockResolvedValueOnce({ canManage: true, contactBlocks: { [PROPERTY]: "Agentul responsabil nu are telefon." }, properties: { [PROPERTY]: [cell("zup")] } });
    expect(await refusal(() => hub.mobilePortalSend(caller(), { id: PROPERTY, portalId: "zup", action: "resend" }))).toEqual({ status: 400, message: "Agentul responsabil nu are telefon." });
    expect(core.enqueue).toHaveBeenCalledTimes(2);
  });

  it("prelungirea automată Storia se salvează prin nucleul site-ului, cu mesajele lui", async () => {
    core.renewWrite.mockResolvedValueOnce({ ok: true, queued: false });
    core.renewRead.mockResolvedValueOnce({ override: true, agencyDefault: false, effective: true });
    expect(await hub.mobileStoriaRenew(caller(), { id: PROPERTY, override: true })).toEqual({ message: STORIA_RENEW_TEXT.later, storiaRenew: { label: "Prelungire automată", value: true, note: "Implicit: setarea agenției (dezactivată)", reset: "Revino la setarea agenției" } });
    expect(core.renewWrite).toHaveBeenCalledWith({ organizationId: ORG, propertyId: PROPERTY, override: true, actorId: ADMIN, superadmin: false });
  });
});

describe("MB3 publicare și retragere în grup", () => {
  const overview = [
    { portalId: "zup", name: "ZUP", configured: true, feedOnly: false, promotionFlag: true, used: 8, limit: 10 },
    { portalId: "imobli", name: "Imobli", configured: true, feedOnly: true, promotionFlag: false, used: 3, limit: null },
    { portalId: "vechi", name: "Vechi", configured: false, feedOnly: true, promotionFlag: false, used: 0, limit: null },
    { portalId: "nou", name: "Nou", configured: true, feedOnly: true, promotionFlag: false, used: 0, limit: null },
  ];
  const state = { total: 5, blocked: { count: 1, messages: ["Agentul responsabil nu are telefon."] }, portals: { zup: { change: 3, already: 1, pending: 1, ineligible: { total: 0, text: "" } }, imobli: { change: 2, already: 0, pending: 0, ineligible: { total: 2, text: "fără poze" } } } };
  const ids = [PROPERTY, OTHER];

  it("numerele vin de la server; portalul neconfigurat sau fără stare nu se poate bifa", async () => {
    core.overview.mockResolvedValueOnce(overview);
    core.selectionState.mockResolvedValueOnce(state);
    const view = BulkState.parse(await hub.mobileBulkState(caller(), { propertyIds: ids, enabled: true }, ORIGIN));
    expect(view.title).toBe("Publică pe portaluri");
    expect(view.description).toBe("Alege portalurile pentru cele 5 anunțuri selectate.");
    expect(view.portals.map((p) => [p.id, p.selectable, p.change, p.line])).toEqual([
      ["zup", true, 3, "3 se publică · 1 sunt deja publicate · 1 sunt deja în lucru"],
      ["imobli", true, 2, "2 se publică"],
      ["vechi", false, 0, "Neconfigurat"],
      ["nou", false, 0, "Stare necunoscută"],
    ]);
    expect(view.portals[0]).toMatchObject({ slots: "Locuri: 8 → 11 din 10", exceeded: "Depășești limita de locuri pe ZUP.", promotion: true });
    expect(view.portals[1]?.ineligible).toBe("2 nu sunt eligibile și se omit: fără poze");
    expect(view.blocked).toEqual({ title: "1 anunțuri nu pot fi publicate:", messages: ["Agentul responsabil nu are telefon."] });
    expect(view.warning).toBeNull();
    expect(core.selectionState).toHaveBeenCalledWith({ organizationId: ORG, agentOnly: false, userId: ADMIN, propertyIds: [...ids].sort(), enabled: true });
  });

  it("la retragere, numerele și avertismentul ferestrei de pe site", () => {
    const rows = bulkRows(overview, state, false, () => []);
    expect(rows[0]).toMatchObject({ line: "3 se retrag · 1 sunt deja retrase · 1 sunt deja în lucru", slots: "Locuri: 8 → 5 din 10", exceeded: null, promotion: false });
    expect(BULK_TEXT.withdrawWarning).toContain("Retragerea scoate anunțul de pe portal.");
  });

  it("agentul primește numai starea anunțurilor lui, cerută cu dreptul lui", async () => {
    world.role = "agent";
    core.overview.mockResolvedValueOnce([]);
    core.selectionState.mockResolvedValueOnce({ total: 1, blocked: { count: 0, messages: [] }, portals: {} });
    await hub.mobileBulkState(caller(AGENT), { propertyIds: [PROPERTY], enabled: false }, ORIGIN);
    expect(core.overview).toHaveBeenCalledWith({ organizationId: ORG, agentOnly: true });
    expect(core.selectionState).toHaveBeenCalledWith(expect.objectContaining({ agentOnly: true, userId: AGENT }));
  });

  it("o citire eșuată rămâne eroare, fără numere", async () => {
    core.overview.mockResolvedValueOnce(overview);
    core.selectionState.mockRejectedValueOnce(new Error("timeout"));
    expect(await refusal(() => hub.mobileBulkState(caller(), { propertyIds: ids, enabled: false }, ORIGIN))).toEqual({ status: 503, message: BULK_TEXT.stateFailed });
  });

  it("nimic nu pornește fără confirmare; cu ea, pornește coada site-ului", async () => {
    const ask = { propertyIds: ids, portals: [{ portalId: "zup", promoted: true }, { portalId: "imobli" }], enabled: true };
    expect(await refusal(() => hub.mobileBulkStart(caller(), ask))).toEqual({ status: 400, message: BULK_TEXT.confirmFirst });
    expect(core.startSelection).not.toHaveBeenCalled();
    core.startSelection.mockResolvedValueOnce({ jobIds: ["lot-1", "lot-2"], queued: 5, skipped: 1, already: 1, pending: 0 });
    expect(BulkStart.parse(await hub.mobileBulkStart(caller(), { ...ask, confirmed: true }))).toEqual({ started: true, message: "Publicarea a pornit în fundal.", jobIds: ["lot-1", "lot-2"] });
    expect(core.startSelection).toHaveBeenCalledWith({ organizationId: ORG, superadmin: false, agentOnly: false, userId: ADMIN, propertyIds: [...ids].sort(), portals: [{ portalId: "zup", promoted: true }, { portalId: "imobli", promoted: false }], enabled: true });
  });

  it("la retragere nu pleacă nicio promovare, iar „nimic de schimbat” se spune", async () => {
    core.startSelection.mockResolvedValueOnce({ jobIds: [], queued: 0, skipped: 0, already: 4, pending: 0 });
    expect(await hub.mobileBulkStart(caller(), { propertyIds: ids, portals: [{ portalId: "zup", promoted: true }], enabled: false, confirmed: true })).toEqual({ started: false, message: BULK_TEXT.alreadyWithdrawn, jobIds: [] });
    expect(core.startSelection.mock.calls[0]?.[0].portals).toEqual([{ portalId: "zup", promoted: false }]);
    core.startSelection.mockResolvedValueOnce({ jobIds: [], queued: 0, skipped: 0, already: 0, pending: 3 });
    expect((await hub.mobileBulkStart(caller(), { propertyIds: ids, portals: [{ portalId: "zup" }], enabled: true, confirmed: true }))?.message).toBe(BULK_TEXT.alreadyWorking);
  });

  it("progres și rezultat pe fiecare anunț, cu rezultate amestecate", async () => {
    core.activity.mockResolvedValueOnce({
      latest: "2027-01-02T10:05:00Z",
      actions: [{ enabled: false, total: 3, finished: 2, started: true, active: true, portals: [
        { portalId: "imobli", name: "Imobli", ok: 1, failed: 1, skipped: 0, pending: 1, reasons: [{ kind: "failed", message: "Portalul nu a răspuns.", count: 1 }] },
        { portalId: "zup", name: "ZUP", ok: 1, failed: 0, skipped: 1, pending: 0, reasons: [{ kind: "skipped", message: "Era deja retras.", count: 1 }] },
      ] }],
    });
    world.bulkItems = [
      { property_id: PROPERTY, portal_key: "imobli", enabled: false, status: "ok", message: "Retras." },
      { property_id: PROPERTY, portal_key: "zup", enabled: false, status: "skipped", message: "Era deja retras." },
      { property_id: OTHER, portal_key: "imobli", enabled: false, status: "failed", message: "Portalul nu a răspuns." },
      { property_id: ORG, portal_key: "imobli", enabled: false, status: "queued", message: null },
    ];
    world.properties = [{ id: PROPERTY, reference: "HB-1001", title: "Apartament inventat" }, { id: OTHER, reference: "HB-1002", title: null }];
    const view = BulkActivity.parse(await hub.mobileBulkActivity(caller(), { jobIds: ["66666666-6666-4666-8666-666666666666"] }));
    expect(view.active).toBe(true);
    expect(view.note).toBe(BULK_TEXT.background);
    expect(view.actions[0]).toMatchObject({ title: "Retragere de pe portaluri", line: "2 din 3 retrase", failed: 1 });
    expect(view.actions[0]?.portals).toEqual([
      { id: "imobli", line: "Imobli: 1 retras, 1 în așteptare, 1 eșuat", bad: true, reasons: ["1 eșuat: Portalul nu a răspuns."] },
      { id: "zup", line: "ZUP: 1 retras, 1 sărit", bad: false, reasons: ["1 sărit: Era deja retras."] },
    ]);
    // Anunțul eșuat primul, apoi cel cu un portal sărit, apoi cel în așteptare.
    expect(view.listings).toEqual([
      { id: OTHER, title: "HB-1002", lines: [{ portal: "Portal imobli", text: "Portal imobli: eșuat – Portalul nu a răspuns.", tone: "bad" }] },
      { id: PROPERTY, title: "HB-1001 · Apartament inventat", lines: [{ portal: "Portal imobli", text: "Portal imobli: retras", tone: "good" }, { portal: "Portal zup", text: "Portal zup: sărit – Era deja retras.", tone: "quiet" }] },
      { id: ORG, title: "Anunț", lines: [{ portal: "Portal imobli", text: "Portal imobli: în așteptare", tone: "waiting" }] },
    ]);
  });

  it("fără loturi cerute nu se citește niciun anunț; la publicare cuvântul este „publicat”", async () => {
    core.activity.mockResolvedValueOnce({ latest: null, actions: [] });
    expect(await hub.mobileBulkActivity(caller(), {})).toEqual({ latest: null, active: false, note: BULK_TEXT.none, actions: [], listings: [] });
    expect(bulkListingRows([{ property_id: "a", portal_key: "p", enabled: true, status: "ok", message: "Publicat." }], () => "A", () => "P")[0]?.lines[0]?.text).toBe("P: publicat");
  });
});

describe("MB3 republicarea", () => {
  const preview = { canChooseScope: true, scope: "mine" as const, activeBatchId: null, listings: 22, portals: 2, developments: 0, perPortal: [{ portalId: "zup", name: "ZUP", queued: 21, retry: 0, autoPull: 0, developments: 0 }, { portalId: "storia", name: "Storia", queued: 1, retry: 25, autoPull: 0, developments: 0 }, { portalId: "gol", name: "Gol", queued: 0, retry: 0, autoPull: 0, developments: 0 }] };

  it("previzualizarea are numerele și cuvintele ferestrei de pe site", async () => {
    core.preview.mockResolvedValueOnce(preview);
    const view = Republish.parse(await hub.mobileRepublish(caller(), {}));
    expect(view).toMatchObject({ title: "Republică anunțurile", summary: "22 anunțuri pe 2 portaluri vor fi republicate", canStart: true, blocked: null, batch: null });
    expect(view.lines).toEqual([{ id: "zup", name: "ZUP", value: "21 de anunțuri" }, { id: "storia", name: "Storia", value: "1 anunț + 25 de reîncercat" }]);
    expect(view.scopes.map((scope) => scope.label)).toEqual(["Anunțurile mele", "Toate anunțurile agenției"]);
    expect(core.preview).toHaveBeenCalledWith(expect.objectContaining({ organizationId: ORG, agentOnly: false }), ADMIN, { scope: "mine", portalKeys: null });
    expect(republishCountText(2, 0)).toBe("2 anunțuri");
  });

  it("agentul nu poate alege toată agenția: serverul hotărăște, iar telefonul nu primește alegerea", async () => {
    world.role = "agent";
    core.preview.mockResolvedValueOnce({ ...preview, canChooseScope: false });
    expect((await hub.mobileRepublish(caller(AGENT), { scope: "all" })).scopes).toEqual([]);
    expect(core.preview.mock.calls[0]?.[0]).toMatchObject({ agentOnly: true });
  });

  it("pornește numai după confirmare; una care rulează deja este spusă, nu pornită a doua oară", async () => {
    expect(await refusal(() => hub.mobileRepublishStart(caller(), {}))).toEqual({ status: 400, message: REPUBLISH_TEXT.confirmFirst });
    expect(core.startRepublish).not.toHaveBeenCalled();
    core.startRepublish.mockResolvedValueOnce({ batchId: "77777777-7777-4777-8777-777777777777", listings: 22, developments: 0 });
    expect(await hub.mobileRepublishStart(caller(), { confirmed: true })).toEqual({ batchId: "77777777-7777-4777-8777-777777777777", message: REPUBLISH_TEXT.started });
    core.startRepublish.mockRejectedValueOnce(new Error("O republicare rulează deja pentru agenție. Așteaptă să se termine."));
    expect(await refusal(() => hub.mobileRepublishStart(caller(), { confirmed: true }))).toEqual({ status: 409, message: REPUBLISH_TEXT.busy });
    core.startRepublish.mockRejectedValueOnce(new Error("fetch failed: status 500"));
    expect((await refusal(() => hub.mobileRepublishStart(caller(), { confirmed: true })))?.message).toBe(REPUBLISH_TEXT.startFailed);
  });

  it("progresul unei republicări: erori și sărite, pe anunț și portal", async () => {
    core.preview.mockResolvedValueOnce({ ...preview, activeBatchId: "88888888-8888-4888-8888-888888888888" });
    core.batch.mockResolvedValueOnce({
      id: "88888888-8888-4888-8888-888888888888", stalled: true, status: "running", total: 5, succeeded: 2, failed: 1, skipped: 2, pending: 1, listingsQueued: 5,
      developments: { total: 0, succeeded: 0, failed: 0, pending: 0, errors: [] },
      errors: [{ listing: "HB-1001", portal: "ZUP", message: "Preț lipsă." }],
      skippedItems: [{ listing: "HB-1002", portal: "ZUP", message: "Se sincronizează deja; sărit." }, { listing: "HB-1003", portal: "Storia", message: "Anunț arhivat." }],
    });
    const view = await hub.mobileRepublish(caller(), {});
    expect(view.blocked).toBe(REPUBLISH_TEXT.running);
    expect(view.canStart).toBe(false);
    expect(view.batch).toMatchObject({ done: false, title: "Republicare în curs…", stalled: "Republicarea pare blocată", canStop: "Oprește restul", summary: "2 reușite · 1 erori · 1 deja în curs · 1 sărite · 1 în așteptare (din 5)" });
    expect(view.batch?.sections).toEqual([
      { title: "Erori", bad: true, lines: ["HB-1001 · ZUP: Preț lipsă."] },
      { title: "Deja în curs de sincronizare", bad: false, lines: ["HB-1002 · ZUP: Se sincronizează deja; sărit."] },
      { title: "Sărite", bad: false, lines: ["HB-1003 · Storia: Anunț arhivat."] },
    ]);
  });
});

describe("MB3 textele sunt cele ale site-ului", () => {
  const source = (path: string) => readFileSync(path, "utf8");

  it("panoul cu confirmare, pagina portalului, programarea, fereastra de grup și republicarea", () => {
    const panel = source("src/components/app/PortalConfirmationPanel.tsx");
    for (const text of [HUB_TEXT.needAccountText, HUB_TEXT.waitingText, HUB_TEXT.canPublishText, HUB_TEXT.refusedText, HUB_TEXT.stepSent, HUB_TEXT.stepChecksDetail, HUB_TEXT.stepActive, HUB_TEXT.stepActiveDetail, HUB_TEXT.beforeRequest, HUB_TEXT.ask, HUB_TEXT.cancelRequest, HUB_TEXT.askAgain, HUB_TEXT.deactivateWithdraw, HUB_TEXT.sent, HUB_TEXT.cancelled, HUB_TEXT.deactivatedWithdrawn, HUB_TEXT.statsFailed]) {
      expect([text, panel.includes(text)]).toEqual([text, true]);
    }
    const page = source("src/components/app/AgencyPortalSetupPage.tsx");
    for (const text of [HUB_TEXT.adminOnly, HUB_TEXT.activated, HUB_TEXT.deactivated, HUB_TEXT.deactivateQuestion, HUB_TEXT.deactivateDetail, HUB_TEXT.activate, HUB_TEXT.request, HUB_TEXT.requestSent, HUB_TEXT.requestAgain, "Portalul se activează după aprobarea echipei Habitoo.", "care te contactează pentru condițiile comerciale"]) {
      expect([text, page.includes(text)]).toEqual([text, true]);
    }
    const schedule = source("src/components/app/PortalScheduleControl.tsx");
    for (const text of [SCHEDULE_TEXT.button, SCHEDULE_TEXT.note, SCHEDULE_TEXT.save, SCHEDULE_TEXT.publishNow, SCHEDULE_TEXT.cancel, SCHEDULE_TEXT.pick, "programarea a fost anulată.", "programat pentru"]) {
      expect([text, schedule.includes(text)]).toEqual([text, true]);
    }
    const bulk = source("src/components/app/PortalBulkSelectionDialog.tsx");
    for (const text of [BULK_TEXT.publishTitle, BULK_TEXT.withdrawTitle, BULK_TEXT.stateFailed, BULK_TEXT.notConfigured, BULK_TEXT.unknown, BULK_TEXT.withdrawWarning, BULK_TEXT.alreadyWorking, BULK_TEXT.alreadyPublished, BULK_TEXT.alreadyWithdrawn, BULK_TEXT.promote, "sunt deja în lucru", "Depășești limita de locuri pe"]) {
      expect([text, bulk.includes(text)]).toEqual([text, true]);
    }
    expect(source("src/components/app/PortalBulkProgress.tsx")).toContain(BULK_TEXT.background);
    const republish = source("src/components/app/PortalRepublishDialog.tsx");
    for (const text of [REPUBLISH_TEXT.title, REPUBLISH_TEXT.description, REPUBLISH_TEXT.feeds, REPUBLISH_TEXT.running, REPUBLISH_TEXT.started, REPUBLISH_TEXT.done, REPUBLISH_TEXT.working, REPUBLISH_TEXT.stalled, REPUBLISH_TEXT.stop, REPUBLISH_TEXT.again, REPUBLISH_TEXT.startFailed, REPUBLISH_TEXT.busy, "Anunțurile mele", "Toate anunțurile agenției"]) {
      expect([text, republish.includes(text)]).toEqual([text, true]);
    }
    const card = source("src/components/app/PropertyPortalsCard.tsx");
    for (const text of [STORIA_RENEW_TEXT.label, STORIA_RENEW_TEXT.reset, STORIA_RENEW_TEXT.saved, STORIA_RENEW_TEXT.later, "Retrimite", "Reîncearcă"]) expect([text, card.includes(text)]).toEqual([text, true]);
  });

  it("site-ul cheamă aceleași nuclee: nicio logică scrisă a doua oară", () => {
    expect(source("src/lib/portals/bulk.functions.ts")).toContain("loadPortalBulkOverview({ organizationId, agentOnly })");
    expect(source("src/lib/portals/bulk.functions.ts")).toContain("loadPortalBulkActivity(");
    expect(source("src/lib/portals/republish.functions.ts")).toContain("republishPreviewCore(org, context.userId, data)");
    expect(source("src/lib/portals.functions.ts")).toContain("writePropertyStoriaAutoRenew(");
    expect(source("src/lib/portal-activation.functions.ts")).toContain("agencyPortalCatalogForSession(context as unknown as AuthContext)");
    const server = source("src/lib/mobile-portal-hub.server.ts");
    for (const used of ["agencyPortalCatalogForSession", "setAgencyPortalActivation", "requestPortalActivationForSession", "cancelPortalConfirmation", "schedulePortalPublishCore", "cancelActiveSchedules", "enqueuePublishJobsForOrg", "startPortalBulkSelectionCore", "loadBulkSelectionState", "startRepublishCore"]) expect([used, server.includes(used)]).toEqual([used, true]);
    // Telefonul nu citește conexiunile portalurilor și nu salvează chei.
    expect(server).not.toMatch(/portal_connections|savePortalConnection|saveAgencyPortal\b|issueAgencyPortalKey/);
  });
});

describe("MB3 contractul operațiilor pentru telefon: numai adăugiri", () => {
  const NEW = ["listMobileAgencyPortals", "getMobileAgencyPortal", "setMobileAgencyPortal", "getMobilePortalBulkActivity", "startMobilePortalBulk", "getMobilePortalBulkState", "getMobileRepublish", "startMobileRepublish", "stopMobileRepublish", "scheduleMobilePortalPublish", "cancelMobilePortalSchedule", "sendMobilePropertyPortal", "setMobileStoriaAutoRenew"];
  const read = (ref: string) => JSON.parse(execSync(`git show ${ref}:expo/lib/api-contract.json`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })) as { apiVersion: unknown; operations: ContractOp[] };
  const now = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { apiVersion: unknown; operations: ContractOp[] };

  it("față de MB2 (42e1ea3e) nu dispare și nu se schimbă incompatibil nimic", () => {
    const before = read("42e1ea3e");
    expect(contractBreaks(before, now)).toEqual([]);
    expect(now.apiVersion).toEqual(before.apiVersion);
    const known = new Set(before.operations.map((op) => op.name));
    expect(now.operations.filter((op) => !known.has(op.name)).map((op) => op.name).sort()).toEqual([...NEW].sort());
    expect(now.operations.length).toBe(before.operations.length + NEW.length);
  });

  it("operațiile vechi au rămas cuvânt cu cuvânt, cu excepția câmpurilor opționale adăugate la portalurile anunțului", () => {
    const before = read("42e1ea3e");
    const changed = before.operations.filter((op) => JSON.stringify(op) !== JSON.stringify(now.operations.find((item) => item.name === op.name))).map((op) => op.name);
    expect(changed).toEqual(["getMobilePropertyPortals"]);
    const portals = now.operations.find((op) => op.name === "getMobilePropertyPortals") as { output: { required: string[]; properties: { portals: { items: { required: string[] } } } } };
    for (const added of ["scheduling", "storiaRenew"]) expect(portals.output.required).not.toContain(added);
    for (const added of ["schedule", "canSchedule", "canManageSchedule", "resend"]) expect(portals.output.properties.portals.items.required).not.toContain(added);
  });

  it("nicio operație nouă nu cere sau nu întoarce o cheie, o parolă ori un token", () => {
    for (const op of now.operations.filter((item) => NEW.includes(item.name))) expect([op.name, /password|parol|secret|token|apiKey|credential/i.test(JSON.stringify(op))]).toEqual([op.name, false]);
  });
});
