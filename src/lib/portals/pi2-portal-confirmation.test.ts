// PI2 — activarea cu confirmarea portalului: setări, stări, texte, regula de sector, ascunderea față de agenții și
// nucleele cererii. Date inventate; nicio citire reală, niciun e-mail.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ROWS = vi.hoisted(() => ({ list: [] as Record<string, unknown>[] }));
vi.mock("@/lib/site-feed/complete-read.server", () => ({ readCompleteRows: async () => ROWS.list }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
const applyActivation = vi.hoisted(() => vi.fn(async () => ({ ok: true, activated: true })));
vi.mock("@/lib/portals.functions", () => ({ applyPortalActivationForOrg: applyActivation }));
vi.mock("@/lib/review-demo.server", () => ({ assertReviewDemoAllows: async () => {} }));

import { agencyVisiblePortals, dynamicPortalDefinition, type DynamicFeedPortal } from "@/lib/dynamic-feed-portals";
import { withFeedDefinitions } from "@/lib/feed-registry-scope.server";
import { PORTALS, agencySettingsPortals, configurablePortals, getPortalDefinition, portalActivationMode } from "@/lib/portals/registry";
import { portalCatalogScope, portalCatalogShowsHidden } from "@/lib/portal-catalog-scope";
import { withCompletePortalCatalog, withHiddenPortalCatalog, withRequestPortalCatalog } from "@/lib/portal-catalog.server";
import { requirementBlockMessage, validatePortalRequirements, type PortalRequirementSubject } from "./requirements";
import { portalTickLock } from "./portal-tick";
import { resolvePortals } from "@/lib/ai/agents/portal/actions";
import { bucharestSector as sharedSector, missingBucharestSector } from "@/lib/bucharest-sector";
import { bucharestSector as partnerSector } from "@/lib/partner-api/schema";
import {
  CONFIRMATION_CONSENT_REQUIRED, CONFIRMATION_CUI_REQUIRED, CONFIRMATION_NEEDS_APPROVAL, CONFIRMATION_NOTHING_TO_CANCEL, CONFIRMATION_REASON_REQUIRED,
  CONFIRMATION_STATE_LABEL, SECTOR_REQUIRED_MESSAGE, confirmationConfig, confirmationConsentText, confirmationMoment, confirmationNotice, confirmationState,
  missingSectorText, portalConfirmationSettingsSchema, readConfirmationSettings,
} from "./portal-confirmation";
import {
  CONFIRMATION_ALREADY_ACTIVE, cancelPortalConfirmationCore, countPublishedOnPortal, missingSectorSummary, requestPortalConfirmationCore, type ConfirmationDeps,
} from "@/lib/portal-confirmation.server";
import { confirmationRejectProblem } from "@/lib/portal-activation-requests.server";

const CONFIG = {
  account_url: "https://imox.ro/autentificare?next=/cont/agentie&mesaj=agentie",
  rule_cost: "Publicarea este gratuită. Promovarea o plătești direct la imox.ro.",
  rule_limit: "60 de anunțuri active, împreună cu agenții tăi.",
  rule_photos: "Fără telefoane, adrese de site sau siglele altora. Pot apărea și pe paginile imox.ro de Facebook și Instagram.",
  rule_bucharest: "Sectorul este obligatoriu la fiecare anunț.",
  listing_limit: 60,
  sector_required: true,
};
const base = { key_prefix: "hbxx_", logo_path: null, xml_enabled: false, active: true };
const IMOX: DynamicFeedPortal = { ...base, slug: "imox", display_name: "imox.ro", website: "https://imox.ro", show_public: false, integration_mode: "api", activation_mode: "portal_confirmation", activation_config: CONFIG, agency_visible: false };
const IMOX_VISIBLE: DynamicFeedPortal = { ...IMOX, agency_visible: true };
/** Un portal existent, așa cum îl citește codul dinainte de PI2: fără câmpurile noi. */
const DEAL: DynamicFeedPortal = { ...base, slug: "dealalert", display_name: "DealAlert", website: "https://dealalert.ro", show_public: true, integration_mode: "api" };
const BOOK: DynamicFeedPortal = { ...base, slug: "propertybook-ro", display_name: "PropertyBook.ro", website: "https://propertybook.ro", show_public: true, integration_mode: "both", activation_mode: "approval", activation_config: {}, agency_visible: true };

const inAgency = <T,>(rows: DynamicFeedPortal[], work: () => T) => withFeedDefinitions(agencyVisiblePortals(rows).map(dynamicPortalDefinition), work);

describe("PI2 — setările portalului", () => {
  it("valorile inițiale ale imox sunt cele din model și din migrare", () => {
    const sql = readFileSync("drizzle/migrations/0492_pi2_portal_confirmation.sql", "utf8");
    for (const value of [CONFIG.account_url, CONFIG.rule_cost, CONFIG.rule_limit, CONFIG.rule_photos, CONFIG.rule_bucharest]) expect(sql).toContain(`'${value}'`);
    expect(sql).toMatch(/'listing_limit', 60/);
    expect(sql).toMatch(/'sector_required', true/);
    expect(sql.match(/WHERE slug = 'imox'/g)).toHaveLength(1);
    expect(confirmationConfig(CONFIG)).toEqual({
      accountUrl: CONFIG.account_url,
      rules: [
        { label: "Cost", text: CONFIG.rule_cost }, { label: "Limită", text: CONFIG.rule_limit },
        { label: "Poze", text: CONFIG.rule_photos }, { label: "București", text: CONFIG.rule_bucharest },
      ],
      listingLimit: 60,
      sectorRequired: true,
      steps: [], notes: [], panelStep: null,
    });
    expect(portalConfirmationSettingsSchema.parse(CONFIG)).toEqual({ ...CONFIG, activation_steps: [], activation_notes: [], panel_step: null });
  });
  it("setările greșite se citesc goale, iar linkul trebuie să fie HTTPS", () => {
    expect(readConfirmationSettings(null)).toEqual({ account_url: "", rule_cost: "", rule_limit: "", rule_photos: "", rule_bucharest: "", listing_limit: null, sector_required: false, activation_steps: [], activation_notes: [], panel_step: null });
    expect(confirmationConfig({ account_url: "http://imox.ro", listing_limit: "60", sector_required: "da", rule_cost: 5 })).toEqual({ accountUrl: null, rules: [], listingLimit: null, sectorRequired: false, steps: [], notes: [], panelStep: null });
    expect(portalConfirmationSettingsSchema.safeParse({ ...CONFIG, account_url: "http://imox.ro/cont" }).success).toBe(false);
    expect(portalConfirmationSettingsSchema.safeParse({ ...CONFIG, account_url: "" }).success).toBe(false);
    expect(portalConfirmationSettingsSchema.safeParse({ ...CONFIG, listing_limit: 0 }).success).toBe(false);
  });
  it("modul este al portalului, nu al unui nume: orice portal adăugat îl poate primi", () => {
    const other = dynamicPortalDefinition({ ...DEAL, slug: "alt-portal", display_name: "Alt Portal", activation_mode: "portal_confirmation", activation_config: { ...CONFIG, listing_limit: 10, sector_required: false } });
    expect(other.activation).toBe("portal_confirmation");
    expect(other.confirmation).toMatchObject({ listingLimit: 10, sectorRequired: false });
    expect(dynamicPortalDefinition(IMOX).activation).toBe("portal_confirmation");
    expect(dynamicPortalDefinition(IMOX).confirmation?.sectorRequired).toBe(true);
  });
  it("celelalte portaluri rămân cu aprobarea Habitoo, fără setări noi", () => {
    for (const row of [DEAL, BOOK]) {
      const definition = dynamicPortalDefinition(row);
      expect(definition.activation).toBe("approval");
      expect(definition).not.toHaveProperty("confirmation");
    }
    expect(dynamicPortalDefinition(BOOK)).toEqual(dynamicPortalDefinition({ ...base, slug: BOOK.slug, display_name: BOOK.display_name, website: BOOK.website, show_public: true, integration_mode: "both" }));
    inAgency([DEAL, BOOK, IMOX_VISIBLE], () => {
      expect(portalActivationMode("dealalert")).toBe("approval");
      expect(portalActivationMode("propertybook-ro")).toBe("approval");
      expect(portalActivationMode("storia")).toBe("oauth");
      expect(portalActivationMode("imox")).toBe("portal_confirmation");
    });
  });
});

describe("PI2 — imox ascuns agențiilor", () => {
  beforeEach(() => { ROWS.list = [DEAL, IMOX, BOOK]; });
  const ids = () => PORTALS.map((portal) => portal.id as string);

  it("lista agenției nu îl conține: setări, fișă, telefon și Habi citesc aceeași listă", () => {
    expect(agencyVisiblePortals([DEAL, IMOX, BOOK]).map((row) => row.slug)).toEqual(["dealalert", "propertybook-ro"]);
    inAgency([DEAL, IMOX, BOOK], () => {
      expect(ids()).not.toContain("imox");
      expect(ids()).toEqual(expect.arrayContaining(["dealalert", "propertybook-ro", "storia"]));
      expect(getPortalDefinition("imox")).toBeNull();
      expect(agencySettingsPortals().some((portal) => portal.id === "imox")).toBe(false);
      expect(configurablePortals().some((portal) => portal.id === "imox")).toBe(false);
      // Habi: un nume care nu este în lista agenției primește mesajul obișnuit, fără numele portalului ascuns.
      const agency = PORTALS.filter((portal) => portal.dynamic_feed).map((portal) => ({ id: portal.id as string, name: portal.display_name }));
      const answer = resolvePortals(["imox"], agency);
      expect(answer.ok).toBe(false);
      expect(JSON.stringify(answer)).not.toContain("imox.ro");
    });
  });
  it("funcțiile site-ului, telefonul și Habi primesc lista fără el; lucrătorii de publicare, cu el", async () => {
    for (const path of ["/_serverFn/abc", "/api/public/mobile/properties", "/api/public/habi/stream"]) {
      expect(portalCatalogScope(path)).toBe("complete");
      expect(portalCatalogShowsHidden(path)).toBe(false);
      expect(await withRequestPortalCatalog(path, () => ids())).not.toContain("imox");
      expect(await withRequestPortalCatalog(path, () => ids())).toContain("dealalert");
    }
    expect(portalCatalogShowsHidden("/api/public/cron/portal-publish")).toBe(true);
    expect(await withRequestPortalCatalog("/api/public/cron/portal-publish", () => ids())).toContain("imox");
    expect(await withCompletePortalCatalog(async () => ids())).not.toContain("imox");
    // Ecranele SuperAdmin care lucrează cu cererile îl cer explicit.
    expect(await withRequestPortalCatalog("/_serverFn/abc", () => withHiddenPortalCatalog(async () => ids()))).toContain("imox");
  });
  it("după ce SuperAdmin îl face vizibil, apare ca orice portal", async () => {
    ROWS.list = [DEAL, IMOX_VISIBLE];
    expect(await withRequestPortalCatalog("/_serverFn/abc", () => agencySettingsPortals().map((portal) => portal.id as string))).toContain("imox");
  });
  it("nu este numit în paginile publice, în blog, în noutăți sau în documentație", () => {
    const { execSync } = require("node:child_process") as typeof import("node:child_process");
    const found = execSync("rg -il 'imox\\.ro|\\bimox\\b' src/lib/marketing src/routes public docs src/lib/ai/assistant src/lib/page-guides.ts 2>/dev/null || true", { encoding: "utf8" }).trim();
    expect(found).toBe("");
  });
});

const subject = (over: Partial<PortalRequirementSubject>): PortalRequirementSubject => ({
  title: "Apartament cu 2 camere, decomandat, zona Tineretului", description: "Apartament luminos, la etajul 3 din 8, aproape de parc și de metrou. ".repeat(4), propertyType: "apartment",
  forSale: true, forRent: false, price: 98000, currency: "EUR", city: "București", county: "București", address: null, lat: 44.41, lng: 26.1, imageCount: 6,
  rooms: 2, bedrooms: 1, bathrooms: 1, buildYear: 1985, usableSurface: 52, landSurface: null, builtSurface: 60, layout: "Decomandat", heatingSystems: null,
  floor: 3, floorLabel: null, agentName: "Ana Pop", agentEmail: "ana@example.org", contactPhone: "0722000111", ...over,
});
const sectorItems = (portal: string, s: PortalRequirementSubject) => validatePortalRequirements(portal, s).missing.filter((m) => m.key === "sector");

describe("PI2 — sectorul la anunțurile din București", () => {
  it("regula este cea din PI1, dintr-un singur loc", () => {
    expect(partnerSector).toBe(sharedSector);
    expect(missingBucharestSector({ county: "București", city: "București" })).toBe(true);
    expect(missingBucharestSector({ county: "Bucuresti", city: "Bucuresti", locality_siruta_code: null })).toBe(true);
    expect(missingBucharestSector({ county: "București", city: "București Sectorul 3" })).toBe(false);
    expect(missingBucharestSector({ county: "București", city: "București", locality_siruta_code: 179169 })).toBe(false);
    expect(missingBucharestSector({ county: "Ilfov", city: "Voluntari" })).toBe(false);
    expect(missingBucharestSector({ county: null, city: "București" })).toBe(false);
  });
  it("un anunț din București fără sector nu poate fi bifat, cu explicația „Completează sectorul.”", () => {
    inAgency([DEAL, IMOX_VISIBLE], () => {
      const without = subject({});
      expect(sectorItems("imox", without)).toEqual([{ key: "sector", label: "Completează sectorul.", requirement: "" }]);
      const report = validatePortalRequirements("imox", without);
      expect(report.ok).toBe(false);
      // Fișa și telefonul: bifa este blocată cu motivul „lipsă”.
      const lock = portalTickLock({ portalId: "imox", availability: "available", configured: true, selected: false, value: false, editing: true, canManage: true, slot: null, busy: false, missing: report.missing.length, scheduled: false, contactBlocked: false });
      expect(lock).toBe("missing");
      // Publicarea (și cea din coadă, în grup sau aprobată prin Habi) este refuzată cu același text.
      expect(requirementBlockMessage("imox.ro", { ...report, missing: sectorItems("imox", without) })).toBe("imox.ro: publicarea este blocată. Completează sectorul.");
      expect(SECTOR_REQUIRED_MESSAGE).toBe("Completează sectorul.");
    });
  });
  it("cu sector, în afara Bucureștiului sau la alt portal, regula nu se aplică", () => {
    inAgency([DEAL, IMOX_VISIBLE, BOOK], () => {
      expect(sectorItems("imox", subject({ city: "București Sector 6" }))).toEqual([]);
      expect(sectorItems("imox", subject({ localitySirutaCode: 179141 }))).toEqual([]);
      expect(sectorItems("imox", subject({ county: "Cluj", city: "Cluj-Napoca" }))).toEqual([]);
      expect(validatePortalRequirements("imox", subject({ city: "București Sector 6" })).ok).toBe(true);
      for (const portal of ["dealalert", "propertybook-ro", "storia", "imobiliare_ro"]) expect(sectorItems(portal, subject({}))).toEqual([]);
      expect(validatePortalRequirements("dealalert", subject({})).ok).toBe(true);
    });
    // Un portal cu confirmare care nu cere sectorul.
    inAgency([{ ...IMOX_VISIBLE, activation_config: { ...CONFIG, sector_required: false } }], () => expect(sectorItems("imox", subject({}))).toEqual([]));
  });
  it("numărătoarea din panou: publicate din starea publicării și anunțurile fără sector", () => {
    const states = [
      [{ portalId: "imox", state: "published" as const }, { portalId: "dealalert", state: "published" as const }],
      [{ portalId: "imox", state: "in_feed" as const }],
      [{ portalId: "imox", state: "error" as const }],
      [{ portalId: "dealalert", state: "published" as const }],
    ];
    expect(countPublishedOnPortal(states, "imox")).toBe(2);
    const row = (n: number, over: Record<string, unknown> = {}) => ({ id: `p${n}`, reference: `HB-${n}`, title: `Anunț ${n}`, county: "București", city: "București", locality_siruta_code: null, ...over });
    const summary = missingSectorSummary([row(1), row(2, { city: "București Sector 2" }), row(3, { title: " " }), row(4, { county: "Ilfov" })]);
    expect(summary).toEqual({ count: 2, items: [{ id: "p1", label: "HB-1 · Anunț 1" }, { id: "p3", label: "HB-3 · Anunț fără titlu" }] });
    expect(missingSectorSummary(Array.from({ length: 70 }, (_, n) => row(n))).items).toHaveLength(50);
  });
});

describe("PI2 — stările și textele panoului", () => {
  it("starea: activ numai cu portalul activat, altfel după ultima cerere", () => {
    expect(confirmationState(false, null)).toBe("inactive");
    expect(confirmationState(false, { status: "pending" })).toBe("pending");
    expect(confirmationState(false, { status: "rejected" })).toBe("rejected");
    expect(confirmationState(false, { status: "approved" })).toBe("inactive");
    expect(confirmationState(false, { status: "cancelled" })).toBe("inactive");
    expect(confirmationState(true, { status: "pending" })).toBe("active");
    expect(CONFIRMATION_STATE_LABEL).toEqual({ inactive: "Neactivat", pending: "În așteptare", active: "Activ", rejected: "Refuzat" });
  });
  it("textele exacte", () => {
    expect(confirmationConsentText("imox.ro")).toBe("Am cont de agenție pe imox.ro, am cerut verificarea firmei și sunt de acord ca Habitoo să trimită acolo anunțurile pe care le aleg.");
    expect(missingSectorText(3)).toBe("3 anunțuri din București nu au sectorul completat și nu pot fi publicate.");
    expect(missingSectorText(1)).toBe("1 anunț din București nu are sectorul completat și nu poate fi publicat.");
    expect(missingSectorText(24)).toBe("24 de anunțuri din București nu au sectorul completat și nu pot fi publicate.");
    expect(confirmationMoment("2027-01-01T13:20:00Z")).toBe("1 ianuarie 2027, 15:20");
    expect(confirmationMoment("2027-07-09T06:05:00Z")).toBe("9 iulie 2027, 09:05");
    expect(confirmationNotice("imox.ro", "approved", null)).toEqual({ type: "portal_activation_approved", title: "imox.ro este activ", body: "Contul a fost confirmat. Alege anunțurile pe care le publici pe imox.ro." });
    expect(confirmationNotice("imox.ro", "rejected", " CUI diferit. ")).toEqual({ type: "portal_activation_rejected", title: "imox.ro nu a confirmat contul", body: "Motivul primit: CUI diferit." });
  });
});

const ORG = "11111111-1111-4111-8111-111111111111", ADMIN = "22222222-2222-4222-8222-222222222222";
function world(over: { cui?: string | null; activated?: boolean } = {}) {
  const requests: { id: string; status: string; consentText: string; acceptedAt: string; requestedBy: string }[] = [];
  const audits: { action: string; values: Record<string, unknown> }[] = [];
  const announced: string[] = [];
  let raceDuplicate = false;
  const deps: ConfirmationDeps = {
    now: () => "2027-01-01T13:20:00.000Z",
    org: async () => ({ name: "Agenția Exemplu", cui: over.cui === undefined ? "12345678" : over.cui }),
    activated: async () => over.activated === true,
    pendingRequestId: async () => (raceDuplicate ? null : requests.find((r) => r.status === "pending")?.id ?? null),
    insertRequest: async (row) => {
      if (requests.some((r) => r.status === "pending")) return { duplicate: true };
      const id = `r${requests.length + 1}`;
      requests.push({ id, status: "pending", consentText: row.consentText, acceptedAt: row.acceptedAt, requestedBy: row.requestedBy });
      return { id };
    },
    cancelPending: async () => { const hit = requests.find((r) => r.status === "pending"); if (hit) hit.status = "cancelled"; return hit?.id ?? null; },
    announce: async ({ requestId }) => { announced.push(requestId); },
    audit: async ({ action, values }) => { audits.push({ action, values }); },
  };
  return { deps, requests, audits, announced, race: () => { raceDuplicate = true; } };
}
const ask = (w: ReturnType<typeof world>, consent = true) => requestPortalConfirmationCore(w.deps, { organizationId: ORG, userId: ADMIN, portalId: "imox", portalName: "imox.ro", consent });

describe("PI2 — cererea agenției", () => {
  it("fără bifă este refuzată, înainte de orice scriere", async () => {
    const w = world();
    await expect(ask(w, false)).rejects.toThrow(CONFIRMATION_CONSENT_REQUIRED);
    expect([w.requests, w.audits, w.announced]).toEqual([[], [], []]);
  });
  it("fără CUI este refuzată", async () => {
    for (const cui of [null, "", "   "]) {
      const w = world({ cui });
      await expect(ask(w)).rejects.toThrow(CONFIRMATION_CUI_REQUIRED);
      expect(w.requests).toEqual([]);
    }
  });
  it("cu acord: salvează cine, când și textul acceptat; anunță SuperAdmin o singură dată", async () => {
    const w = world();
    expect(await ask(w)).toEqual({ ok: true, alreadyPending: false, providerNotify: null });
    expect(w.requests).toEqual([{ id: "r1", status: "pending", requestedBy: ADMIN, acceptedAt: "2027-01-01T13:20:00.000Z", consentText: confirmationConsentText("imox.ro") }]);
    expect(w.audits).toEqual([{ action: "portal.activation_requested", values: { portal: "imox", status: "pending", consent_text: confirmationConsentText("imox.ro"), consent_accepted_at: "2027-01-01T13:20:00.000Z", consent_accepted_by: ADMIN } }]);
    expect(w.announced).toEqual(["r1"]);
  });
  it("a doua apăsare sau două apăsări deodată nu dublează cererea", async () => {
    const w = world();
    await ask(w);
    expect(await ask(w)).toMatchObject({ alreadyPending: true });
    w.race();
    expect(await ask(w)).toMatchObject({ alreadyPending: true });
    expect(w.requests).toHaveLength(1);
    expect(w.announced).toEqual(["r1"]);
  });
  it("portal deja activ: nu se cere din nou", async () => {
    const w = world({ activated: true });
    await expect(ask(w)).rejects.toThrow(CONFIRMATION_ALREADY_ACTIVE);
  });
  it("anulare, apoi cerere din nou: o singură cerere în așteptare", async () => {
    const w = world();
    await ask(w);
    expect(await cancelPortalConfirmationCore(w.deps, { organizationId: ORG, userId: ADMIN, portalId: "imox" })).toEqual({ ok: true });
    expect(w.requests.map((r) => r.status)).toEqual(["cancelled"]);
    expect(w.audits.at(-1)).toEqual({ action: "portal.activation_request_cancelled", values: { portal: "imox", status: "cancelled" } });
    await expect(cancelPortalConfirmationCore(w.deps, { organizationId: ORG, userId: ADMIN, portalId: "imox" })).rejects.toThrow(CONFIRMATION_NOTHING_TO_CANCEL);
    expect(await ask(w)).toMatchObject({ alreadyPending: false });
    expect(w.requests.map((r) => r.status)).toEqual(["cancelled", "pending"]);
  });
  it("respingerea cere motiv numai la acest mod", () => {
    expect(confirmationRejectProblem(true, "rejected", "")).toBe(CONFIRMATION_REASON_REQUIRED);
    expect(confirmationRejectProblem(true, "rejected", "   ")).toBe(CONFIRMATION_REASON_REQUIRED);
    expect(confirmationRejectProblem(true, "rejected", undefined)).toBe(CONFIRMATION_REASON_REQUIRED);
    expect(confirmationRejectProblem(true, "rejected", "CUI diferit")).toBeNull();
    expect(confirmationRejectProblem(true, "approved", undefined)).toBeNull();
    expect(confirmationRejectProblem(false, "rejected", undefined)).toBeNull();
  });
});

const session = (admin: boolean) => ({
  userId: ADMIN,
  supabase: {
    rpc: async (fn: string) => ({ data: fn === "is_org_admin" ? admin : false, error: null }),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { organization_id: ORG } }) }) }) }),
  },
});

describe("PI2 — cine poate cere și activa", () => {
  beforeEach(() => applyActivation.mockClear());
  it("agentul este refuzat la cerere", async () => {
    const { requestPortalActivationForSession } = await import("@/lib/portal-activation.functions");
    await inAgency([IMOX_VISIBLE], () => expect(requestPortalActivationForSession(session(false) as never, { portalId: "imox", consent: true })).rejects.toThrow(/doar administratorul agenției/));
  });
  it("cât este ascuns, nici administratorul nu îl poate cere", async () => {
    const { requestPortalActivationForSession } = await import("@/lib/portal-activation.functions");
    await inAgency([DEAL, IMOX], () => expect(requestPortalActivationForSession(session(true) as never, { portalId: "imox", consent: true })).rejects.toThrow("Portal necunoscut."));
  });
  it("activarea directă de către agenție este refuzată; la celelalte portaluri rămâne cum era", async () => {
    const { setAgencyPortalActivation, AgencyPortalAccessError } = await import("@/lib/agency-portal-setup.functions");
    const { selfActivatePortalForSession } = await import("@/lib/portal-activation.functions");
    await inAgency([DEAL, IMOX_VISIBLE], async () => {
      const refused = setAgencyPortalActivation(session(true) as never, { portalId: "imox", activated: true });
      await expect(refused).rejects.toThrow(CONFIRMATION_NEEDS_APPROVAL);
      await expect(refused).rejects.toBeInstanceOf(AgencyPortalAccessError);
      await expect(selfActivatePortalForSession(session(true) as never, { portalId: "imox" })).rejects.toThrow(/doar cu aprobarea echipei Habitoo/);
      await expect(setAgencyPortalActivation(session(false) as never, { portalId: "imox", activated: true })).rejects.toThrow(/doar administratorul agenției/);
      expect(applyActivation).not.toHaveBeenCalled();
      // Dezactivarea rămâne a agenției, iar un portal cu aprobarea Habitoo se activează ca înainte.
      await setAgencyPortalActivation(session(true) as never, { portalId: "imox", activated: false });
      expect(applyActivation).toHaveBeenLastCalledWith({ organizationId: ORG, portalId: "imox", activated: false, actorId: ADMIN, source: "agency" });
      await setAgencyPortalActivation(session(true) as never, { portalId: "dealalert", activated: true });
      expect(applyActivation).toHaveBeenLastCalledWith({ organizationId: ORG, portalId: "dealalert", activated: true, actorId: ADMIN, source: "agency" });
    });
  });
});
