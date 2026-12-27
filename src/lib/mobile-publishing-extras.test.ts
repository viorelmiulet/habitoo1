import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { PropertyPortals, PublishingExtra } from "@/lib/api-schemas/mobile";
import { COLLABORATION_IMPORT_LOCKED_TEXT } from "@/lib/collaboration-import";
import { applyMobileExtras, COLLABORATION_COMMISSION_ON_SITE, FACEBOOK_CATALOG_MANAGER_ONLY_TEXT, type MobileExtraSavers, type MobileExtrasState, mobileExtraRows } from "@/lib/mobile-publishing-extras";

const ORIGIN = "https://exemplu.test";

/** Baza de date de probă: un anunț, agenția lui și ce scrie salvarea colaborării. */
const db = vi.hoisted(() => ({
  organization: { collaboration_enabled: true as boolean, collab_default_commission_percent: null as number | null, facebook_catalog_agents_enabled: false },
  property: { id: "p1", organization_id: "org", assigned_to: "u1", status: "active", deleted_at: null, collaboration: true, collab_commission_percent: 1.5 as number | null, collab_terms: "Doar clienți verificați" as string | null },
  updates: [] as Record<string, unknown>[],
  facebookWrites: [] as unknown[],
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const chain = (result: unknown) => {
    const step: Record<string, unknown> = {};
    for (const name of ["select", "eq", "is", "limit"]) step[name] = () => step;
    step["maybeSingle"] = async () => ({ data: result, error: null });
    step["then"] = (resolve: (value: unknown) => unknown) => resolve({ data: result, error: null });
    return step;
  };
  return {
    supabaseAdmin: {
      from: (table: string) => ({
        ...chain(table === "profiles" ? { organization_id: "org" } : table === "organizations" ? db.organization : table === "properties" ? db.property : null),
        update: (payload: Record<string, unknown>) => {
          db.updates.push(payload);
          return chain(null);
        },
      }),
    },
  };
});

vi.mock("@/lib/site-feed/facebook-catalog-optin.server", () => ({
  facebookEligibility: async () => new Map(),
  setFacebookCatalogEnabled: async (_admin: unknown, input: unknown) => {
    db.facebookWrites.push(input);
    return 1;
  },
}));

const state = (over: Partial<MobileExtrasState> = {}): MobileExtrasState => ({
  facebook: { enabled: false, reason: null, canEdit: true },
  site: { available: true, displayName: "Casa Nova", enabled: true },
  collaboration: { participating: true, enabled: true, commissionPercent: 1.5, defaultCommissionPercent: null, terms: "Doar clienți verificați", offerable: true, imported: false },
  canManage: true,
  ...over,
});

const savers = () => {
  const calls: [string, boolean][] = [];
  const all: MobileExtraSavers = {
    facebook_catalog: async (enabled) => void calls.push(["facebook_catalog", enabled]),
    agency_site: async (enabled) => void calls.push(["agency_site", enabled]),
    habitoo_collaboration: async (enabled) => void calls.push(["habitoo_collaboration", enabled]),
  };
  return { calls, all };
};

beforeEach(() => {
  db.updates.length = 0;
  db.facebookWrites.length = 0;
  db.organization.collab_default_commission_percent = null;
  db.organization.facebook_catalog_agents_enabled = false;
  db.organization.collaboration_enabled = true;
  db.property.collaboration = true;
  db.property.collab_commission_percent = 1.5;
  db.property.collab_terms = "Doar clienți verificați";
});

describe("PT3 — Catalog Facebook, site-ul agenției și Colaborare Habitoo pe telefon", () => {
  it("cele trei carduri apar în ordinea de pe site, cu logo, stare și bifă, și trec de schema răspunsului", () => {
    const rows = mobileExtraRows(state(), ORIGIN);
    expect(rows.map((row) => row.id)).toEqual(["facebook_catalog", "agency_site", "habitoo_collaboration"]);
    expect(rows.map((row) => row.name)).toEqual(["Catalog Facebook", "Site-ul agenției — Casa Nova", "Colaborare Habitoo"]);
    expect(rows.map((row) => [row.selected, row.stateLabel, row.stateTone])).toEqual([
      [false, "Dezactivat", "inactive"],
      [true, "Publicat pe site", "published"],
      [true, "Activ", "published"],
    ]);
    expect(rows[0]?.logos[0]).toMatch(/^(https:\/\/exemplu\.test\/|data:image\/)/);
    expect(rows[0]?.initials).toBe("FB");
    expect(rows[1]?.initials).toBe("WEB");
    expect(rows[2]?.logos).toEqual(["https://exemplu.test/favicon.png"]);
    expect(rows[2]?.note).toBe("Vizibilă altor agenții Habitoo, fără datele proprietarului. Comision 1,5% + condiții.");
    for (const row of rows) expect(PublishingExtra.parse(row).id).toBe(row.id);
    expect(PropertyPortals.parse({ extras: rows, portals: [], blocked: null, missing: null }).extras).toHaveLength(3);
    // Aceleași stări ca pe site pentru Catalog Facebook.
    const excluded = mobileExtraRows(state({ facebook: { enabled: true, reason: "no_images", canEdit: true } }), ORIGIN)[0];
    expect(excluded).toMatchObject({ stateLabel: "Activat, dar exclus: Fără poze", stateTone: "pending", warning: "Adaugă cel puțin o poză publicabilă." });
  });

  it("agent fără drept: Catalog Facebook apare, dar nu se poate bifa, nici trimis direct la server", async () => {
    const rows = mobileExtraRows(state({ facebook: { enabled: false, reason: null, canEdit: false } }), ORIGIN);
    expect(rows[0]?.lock).toBe(FACEBOOK_CATALOG_MANAGER_ONLY_TEXT);
    const { calls, all } = savers();
    const out = await applyMobileExtras(rows, [{ id: "facebook_catalog", enabled: true }], all);
    expect(out).toEqual([{ id: "facebook_catalog", name: "Catalog Facebook", saved: false, message: `Catalog Facebook: ${FACEBOOK_CATALOG_MANAGER_ONLY_TEXT}` }]);
    expect(calls).toEqual([]);

    // Și scrierea însăși verifică dreptul, ca pe site: agentul este refuzat înainte de orice scriere.
    const { mobileExtraSavers } = await import("@/lib/mobile-portals.server");
    const agent = mobileExtraSavers({ supabase: {}, userId: "u1", organizationId: "org", agentOnly: true, propertyId: "p1" });
    await expect(agent.facebook_catalog(true)).rejects.toThrow(FACEBOOK_CATALOG_MANAGER_ONLY_TEXT);
    expect(db.facebookWrites).toEqual([]);
    const manager = mobileExtraSavers({ supabase: {}, userId: "u2", organizationId: "org", agentOnly: false, propertyId: "p1" });
    await manager.facebook_catalog(true);
    expect(db.facebookWrites).toEqual([{ organizationId: "org", propertyIds: ["p1"], enabled: true, actorId: "u2", source: "property_publishing" }]);
  });

  it("site indisponibil sau agenție neparticipantă: cardul nu apare și nu se poate bifa pe server", async () => {
    const rows = mobileExtraRows(state({ site: { available: false, displayName: "", enabled: false }, collaboration: { ...state().collaboration!, participating: false } }), ORIGIN);
    expect(rows.map((row) => row.id)).toEqual(["facebook_catalog"]);
    expect(mobileExtraRows(state({ site: null, collaboration: null, facebook: null }), ORIGIN)).toEqual([]);
    const { calls, all } = savers();
    const out = await applyMobileExtras(rows, [{ id: "agency_site", enabled: true }, { id: "habitoo_collaboration", enabled: true }, { id: "altceva", enabled: true }], all);
    expect(out.map((item) => [item.id, item.saved])).toEqual([["agency_site", false], ["habitoo_collaboration", false]]);
    expect(out[0]?.message).toBe("Site-ul agenției: nu este disponibil pentru acest anunț.");
    expect(calls).toEqual([]);
  });

  it("colaborarea: anunț importat sau comision lipsă — bifa blocată, cu explicația", async () => {
    const imported = mobileExtraRows(state({ collaboration: { ...state().collaboration!, imported: true } }), ORIGIN)[2];
    expect(imported).toMatchObject({ selected: false, stateLabel: "Inactiv", lock: COLLABORATION_IMPORT_LOCKED_TEXT });
    const noCommission = mobileExtraRows(state({ collaboration: { ...state().collaboration!, enabled: false, commissionPercent: null, terms: null } }), ORIGIN)[2];
    expect(noCommission?.lock).toBe(COLLABORATION_COMMISSION_ON_SITE);
    expect(noCommission?.lock).toContain("pe site");
    const standard = mobileExtraRows(state({ collaboration: { ...state().collaboration!, enabled: false, commissionPercent: null, defaultCommissionPercent: 2, terms: null } }), ORIGIN)[2];
    expect(standard?.lock).toBeNull();
    const { calls, all } = savers();
    expect((await applyMobileExtras([noCommission!], [{ id: "habitoo_collaboration", enabled: true }], all))[0]?.saved).toBe(false);
    expect(calls).toEqual([]);
  });

  it("comisionul și condițiile rămân neschimbate după publicare", async () => {
    const { calls, all } = savers();
    // Bifa neschimbată: nu se scrie nimic.
    expect(await applyMobileExtras(mobileExtraRows(state(), ORIGIN), [{ id: "habitoo_collaboration", enabled: true }, { id: "agency_site", enabled: true }, { id: "facebook_catalog", enabled: false }], all)).toEqual([]);
    expect(calls).toEqual([]);

    const { writePropertyCollaboration } = await import("@/lib/collaboration.functions");
    const caller = { supabase: {}, userId: "u1" };
    // Debifată de pe telefon: comisionul și condițiile salvate nu sunt atinse.
    await writePropertyCollaboration(caller, { propertyId: "p1", enabled: false, keepDetails: true });
    expect(db.updates.at(-1)).toEqual({ collaboration: false, collaboration_opted_out: true, updated_by: "u1" });
    // Bifată de pe telefon: același comision, condițiile neatinse.
    db.property.collaboration = false;
    await writePropertyCollaboration(caller, { propertyId: "p1", enabled: true, keepDetails: true });
    expect(db.updates.at(-1)).toEqual({ collaboration: true, collaboration_opted_out: false, collab_commission_percent: 1.5, updated_by: "u1" });
    // Fără comision pe anunț și fără standardul agenției: refuz, fără scriere.
    db.property.collab_commission_percent = null;
    const before = db.updates.length;
    await expect(writePropertyCollaboration(caller, { propertyId: "p1", enabled: true, keepDetails: true })).rejects.toThrow("Completează comisionul oferit pentru colaborare.");
    expect(db.updates).toHaveLength(before);
    // Agenție neparticipantă: refuz pe server.
    db.organization.collaboration_enabled = false;
    await expect(writePropertyCollaboration(caller, { propertyId: "p1", enabled: true, keepDetails: true })).rejects.toThrow("nu participă la Colaborare Habitoo");

    // Telefonul cere mereu păstrarea detaliilor.
    const { mobileExtraSavers } = await import("@/lib/mobile-portals.server");
    db.organization.collaboration_enabled = true;
    db.property.collab_commission_percent = 1.5;
    await mobileExtraSavers({ supabase: {}, userId: "u1", organizationId: "org", agentOnly: true, propertyId: "p1" }).habitoo_collaboration(false);
    expect(db.updates.at(-1)).toEqual({ collaboration: false, collaboration_opted_out: true, updated_by: "u1" });
  });

  it("site-ul rămâne cum era: salvarea de pe site scrie și șterge comisionul și condițiile ca înainte", async () => {
    const { writePropertyCollaboration } = await import("@/lib/collaboration.functions");
    await writePropertyCollaboration({ supabase: {}, userId: "u1" }, { propertyId: "p1", enabled: true, commissionPercent: 2, terms: "Exclusiv" });
    expect(db.updates.at(-1)).toEqual({ collaboration: true, collaboration_opted_out: false, collab_commission_percent: 2, collab_terms: "Exclusiv", updated_by: "u1" });
    await writePropertyCollaboration({ supabase: {}, userId: "u1" }, { propertyId: "p1", enabled: false, commissionPercent: null, terms: null });
    expect(db.updates.at(-1)).toEqual({ collaboration: false, collaboration_opted_out: true, collab_commission_percent: null, collab_terms: null, updated_by: "u1" });
  });

  it("o cerere de la aplicația veche nu schimbă cele trei bife", async () => {
    const { calls, all } = savers();
    expect(await applyMobileExtras(mobileExtraRows(state(), ORIGIN), undefined, all)).toEqual([]);
    expect(await applyMobileExtras(mobileExtraRows(state(), ORIGIN), [], all)).toEqual([]);
    expect(calls).toEqual([]);
    const route = readFileSync("src/routes/api/public/mobile/properties.$id.portals.ts", "utf8");
    // Câmpul e opțional, iar fără el cardurile nici nu se citesc la publicare.
    expect(route).toContain("extras: z.array(z.object({ id: z.string().min(1).max(40), enabled: z.boolean() })).max(10).optional(),");
    expect(route).toContain("const extras = input.extras?.length");
  });

  it("eșecul unui card nu le oprește pe celelalte și nici portalurile", async () => {
    const { calls, all } = savers();
    all.agency_site = async () => {
      throw new Error("Site-ul agenției nu este activ.");
    };
    const out = await applyMobileExtras(mobileExtraRows(state(), ORIGIN), [{ id: "agency_site", enabled: false }, { id: "facebook_catalog", enabled: true }, { id: "habitoo_collaboration", enabled: false }], all);
    expect(out).toEqual([
      { id: "agency_site", name: "Site-ul agenției — Casa Nova", saved: false, message: "Site-ul agenției — Casa Nova: Site-ul agenției nu este activ." },
      { id: "facebook_catalog", name: "Catalog Facebook", saved: true, message: "Catalog Facebook: activat" },
      { id: "habitoo_collaboration", name: "Colaborare Habitoo", saved: true, message: "Colaborare Habitoo: ofertă retrasă" },
    ]);
    expect(calls).toEqual([["facebook_catalog", true], ["habitoo_collaboration", false]]);
    // În operația de publicare, cardurile se aplică înaintea cozii, iar rezultatul lor pleacă împreună cu al portalurilor.
    const route = readFileSync("src/routes/api/public/mobile/properties.$id.portals.ts", "utf8");
    expect(route.indexOf("applyMobileExtras(")).toBeGreaterThan(route.indexOf('name: "publishMobileProperty"'));
    expect(route.indexOf("applyMobileExtras(")).toBeLessThan(route.indexOf("enqueuePublishJobsForOrg({"));
    expect(route).toContain("message: row.message })), extras };");
  });
});
