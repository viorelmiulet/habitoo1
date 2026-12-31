/**
 * MP2: „Publicat pe N portaluri” al unităților unui ansamblu. Aceeași regulă ca la anunțurile obișnuite
 * (`computeOrgPortalStates` → `portalStateBucket`), cu Storia după starea unității în investiție, la fel pe site
 * (`getDevelopmentUnitPortalCountsCore`) și pe telefon (`mobileDevelopmentUnits`). Date inventate, fără rețea.
 */
import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const catalog = vi.hoisted(() => ({ dynamic: [] as unknown[] }));
const state = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, org: "org-mea", longestIn: 0, responses: [] as { table: string; rows: number }[] }));

/** Un PostgREST mic: filtre, fereastră reală și cel mult 1.000 de rânduri pe răspuns, ca limita adevărată. */
function from(table: string, see: (row: Row) => boolean = () => true) {
  const filters: ((row: Row) => boolean)[] = [see];
  let window: [number, number] | null = null;
  let one = false;
  const run = () => {
    const all = (state.tables[table] ?? []).filter((row) => filters.every((filter) => filter(row))).sort((a, b) => String(a["id"] ?? "").localeCompare(String(b["id"] ?? "")));
    const page = (window ? all.slice(window[0], window[1] + 1) : all).slice(0, 1000);
    state.responses.push({ table, rows: page.length });
    return { data: one ? (page[0] ?? null) : page, error: null, count: all.length };
  };
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return query; },
    neq: (column: string, value: unknown) => { filters.push((row) => row[column] !== value); return query; },
    in: (column: string, values: unknown[]) => { state.longestIn = Math.max(state.longestIn, values.length); filters.push((row) => values.includes(row[column])); return query; },
    is: (column: string, value: unknown) => { filters.push((row) => (row[column] ?? null) === value); return query; },
    lte: () => query,
    order: () => query,
    range: (a: number, b: number) => { window = [a, b]; return query; },
    limit: (n: number) => { window = [0, n - 1]; return query; },
    single: () => { one = true; return query; },
    maybeSingle: () => { one = true; return query; },
    then: (resolve: (result: unknown) => unknown, reject?: (error: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
  };
  return query;
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (table: string) => from(table) } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
// Telefonul nu primește lista portalurilor adăugate din SuperAdmin de la `src/start.ts`: funcția comună o încarcă singură.
vi.mock("@/lib/dynamic-feed-portals.server", () => ({ dynamicRegistryDefinitions: async () => catalog.dynamic }));
vi.mock("@/lib/site-feed/mapper", () => ({ isPropertyFeedEligible: (row: Row) => row["status"] === "active" }));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: vi.fn() }));

import { withFeedDefinitions } from "@/lib/feed-registry-scope.server";
import { getDevelopmentUnitPortalCountsCore } from "@/lib/developments/portal-cores.server";
import { storiaUnitBucket, summarizeStoriaDevelopment } from "@/lib/developments/portal-status";
import { unitPublicationLabel } from "@/lib/developments/unit-operations";
import { unitPublishedPortals } from "@/lib/developments/unit-portals";
import { loadUnitPublishedPortals, UNIT_PORTALS_CHUNK } from "@/lib/developments/unit-portals.server";
import { mobileDevelopmentUnits } from "@/lib/mobile-developments.server";
import type { PortalDefinition } from "@/lib/portals/registry";

const ORG = "org-mea";
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DEV = uid(10);
const OTHER_DEV = uid(11);
const U = {
  direct: uid(101), feed: uid(102), api: uid(103), storia: uid(104), storiaError: uid(105), error: uid(106), off: uid(107),
  withdrawn: uid(108), parentOnly: uid(109), many: uid(110), agencyStoria: uid(111), nothing: uid(112),
};
const OUTSIDE = uid(200); // unitate a altui ansamblu
const FOREIGN = uid(300); // unitate a altei agenții

const DYNAMIC = [{
  id: "api-fictiv", dynamic_feed: true, integration_mode: "api", display_name: "Portal API Fictiv", description: "", logo: "X", status: "available",
  directions: ["habitoo_to_portal"], authentication: ["query_parameter"], capabilities: ["feed_pull"], configuration_schema: { fields: [] },
} as unknown as PortalDefinition];
catalog.dynamic = DYNAMIC;

const unit = (id: string, over: Row = {}): Row => ({
  id, organization_id: ORG, development_id: DEV, title: `Unitate fictivă ${id.slice(-3)}`, reference: `HB-TEST-${id.slice(-3)}`, rooms: 2, usable_surface: 50, surface: 55, floor: "1",
  sale_price: 90000, rent_price: null, price: 90000, sale_currency: "EUR", rent_currency: null, currency: "EUR", status: "active", publish_status: "published",
  development_withdrawn_at: null, cloned_from_property_id: null, created_at: "2026-12-01T10:00:00+00:00", deleted_at: null, ...over,
});
let seq = 0;
const pub = (property_id: string, portal_key: string, enabled = true, status = "synced", organization_id = ORG): Row => ({ id: `pub-${String(++seq).padStart(6, "0")}`, property_id, organization_id, portal_key, enabled, status });
const listing = (property_id: string, portal: string, status: string): Row => ({ id: `list-${String(++seq).padStart(6, "0")}`, property_id, organization_id: ORG, portal, status });
const storiaUnit = (property_id: string, status: string, transaction_kind = "sale"): Row => ({ id: `su-${String(++seq).padStart(6, "0")}`, property_id, organization_id: ORG, development_id: DEV, transaction_kind, status });

beforeEach(() => {
  seq = 0;
  state.org = ORG;
  state.longestIn = 0;
  state.responses = [];
  state.tables = {
    developments: [{ id: DEV, organization_id: ORG, name: "Parcul Fictiv", deleted_at: null }, { id: OTHER_DEV, organization_id: ORG, name: "Lacul Fictiv", deleted_at: null }],
    properties: [
      ...Object.values(U).map((id) => unit(id, id === U.withdrawn ? { development_withdrawn_at: "2026-12-20T10:00:00+00:00" } : {})),
      unit(OUTSIDE, { development_id: OTHER_DEV }),
      unit(FOREIGN, { organization_id: "alta-agentie", development_id: uid(12) }),
    ],
    portal_connections: [
      ...["homedirect", "romimo", "storia", "housera", "zonata"].map((portal) => ({ organization_id: ORG, portal, status: "connected", activated: true })),
      ...["imove", "api-fictiv"].map((portal) => ({ organization_id: ORG, portal, status: "pending", activated: true })),
    ],
    portal_api_keys: ["imove", "api-fictiv"].map((portal) => ({ organization_id: ORG, portal, status: "active" })),
    portal_publications: [
      pub(U.direct, "homedirect"), // publicată direct
      pub(U.feed, "imove", true, "pending"), // preluată prin feed
      pub(U.api, "api-fictiv", true, "pending"), // Partner API, răspuns „published”
      pub(U.storia, "storia", true, "pending"), // Storia prin contul de dezvoltator
      pub(U.storiaError, "storia", true, "pending"),
      pub(U.error, "homedirect", true, "error"), // cu eroare
      pub(U.off, "homedirect", false, "disabled"), // debifată
      pub(U.withdrawn, "homedirect"), // retrasă din ansamblu, încă nescoasă de pe portal
      pub(U.many, "homedirect"), pub(U.many, "romimo"), pub(U.many, "imove", true, "pending"), pub(U.many, "storia", true, "pending"), pub(U.many, "zonata"),
      pub(U.agencyStoria, "storia"),
      pub(OUTSIDE, "homedirect"),
      pub(FOREIGN, "homedirect", true, "synced", "alta-agentie"),
    ],
    portal_listings: [
      listing(U.direct, "homedirect", "published"), listing(U.error, "homedirect", "error"), listing(U.off, "homedirect", "withdrawn"),
      listing(U.withdrawn, "homedirect", "published"),
      listing(U.many, "homedirect", "updated"), listing(U.many, "romimo", "published"), listing(U.many, "zonata", "expired"),
      // Rând vechi din contul de agenție: pentru o unitate nu el decide Storia, ci investiția.
      listing(U.agencyStoria, "storia", "published"),
      listing(OUTSIDE, "homedirect", "published"),
    ],
    partner_api_publications: [{ id: "f-1", property_id: U.api, organization_id: ORG, portal: "api-fictiv", status: "published" }],
    storia_development_units: [
      storiaUnit(U.storia, "published"),
      storiaUnit(U.storiaError, "published", "sale"), storiaUnit(U.storiaError, "error", "rent"),
      storiaUnit(U.many, "published", "sale"), storiaUnit(U.many, "pending", "rent"),
      storiaUnit(U.agencyStoria, "withdrawn"),
    ],
    // Ansamblul însuși este publicat pe Housera; unitatea nu are niciun anunț propriu acolo.
    development_portal_publications: [{ id: "dp-1", development_id: DEV, portal: "housera", status: "published" }],
    development_portal_selections: [{ development_id: DEV, portal_key: "housera", enabled: true }],
    property_images: [],
  };
});

/** Clientul apelantului: vede numai agenția lui, ca prin RLS. */
const caller = () => ({
  from: (table: string) => from(table, (row) => !("organization_id" in row) || row["organization_id"] === state.org),
  rpc: (name: string) => Promise.resolve({ data: name === "can_access_development" ? true : null, error: null }),
  storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
}) as never;
const run = <T,>(work: () => Promise<T>) => withFeedDefinitions(DYNAMIC, work);
const siteCounts = (unitIds: string[]) => run(() => getDevelopmentUnitPortalCountsCore({ supabase: caller(), userId: "agent" }, { id: DEV, unitIds })).then((result) => result.counts);

const EXPECTED: Record<string, number> = {
  [U.direct]: 1, [U.feed]: 1, [U.api]: 1, [U.storia]: 1, [U.storiaError]: 0, [U.error]: 0, [U.off]: 0,
  [U.withdrawn]: 1, [U.parentOnly]: 0, [U.many]: 4, [U.agencyStoria]: 0, [U.nothing]: 0,
};

describe("textul unității", () => {
  it("zero = „Nepublicat”, unu la singular, apoi plural cu „de” de la 20; retrasă rămâne „Retras de pe portaluri”", () => {
    expect(unitPublicationLabel(null, 0)).toBe("Nepublicat");
    expect(unitPublicationLabel(null, 1)).toBe("Publicat pe 1 portal");
    expect(unitPublicationLabel(null, 2)).toBe("Publicat pe 2 portaluri");
    expect(unitPublicationLabel(null, 19)).toBe("Publicat pe 19 portaluri");
    expect(unitPublicationLabel(null, 21)).toBe("Publicat pe 21 de portaluri");
    expect(unitPublicationLabel("2026-12-20T10:00:00+00:00", 0)).toBe("Retras de pe portaluri");
    expect(unitPublicationLabel("2026-12-20T10:00:00+00:00", 3)).toBe("Retras de pe portaluri");
  });
});

describe("regula unităților", () => {
  it("fiecare fel de unitate primește numărul regulii de pe site", async () => {
    expect(await siteCounts(Object.values(U))).toEqual(EXPECTED);
  });

  it("numele sunt cele de pe site, fără dubluri; Storia vine din investiție, nu din rândul contului de agenție", async () => {
    const names = await run(() => loadUnitPublishedPortals(caller(), ORG, [U.many, U.agencyStoria, U.storia, U.parentOnly]));
    expect(names.get(U.many)).toEqual(["HomeDirect.ro", "iMove.ro", "Publi24.ro + Romimo.ro", "Storia.ro + OLX.ro"]);
    expect(names.get(U.agencyStoria)).toEqual([]);
    expect(names.get(U.storia)).toEqual(["Storia.ro + OLX.ro"]);
    expect(names.get(U.parentOnly)).toEqual([]);
  });

  it("Storia la unitate urmează aceeași regulă ca rezumatul ansamblului: eroarea câștigă, apoi publicat", () => {
    expect(storiaUnitBucket(["published"])).toBe("published");
    expect(storiaUnitBucket(["published", "error"])).toBe("error");
    expect(storiaUnitBucket(["pending", "published"])).toBe("published");
    expect(storiaUnitBucket(["withdrawn"])).toBe("unpublished");
    expect(storiaUnitBucket([])).toBe("unpublished");
    const rows = (state.tables["storia_development_units"] ?? []) as { property_id: string; status: string }[];
    const ids = Object.values(U);
    const perUnit = unitPublishedPortals({ unitIds: ids, states: new Map(), storiaRows: rows });
    expect(summarizeStoriaDevelopment({ unitIds: ids, rows, developmentStatus: "published" }).published).toBe(ids.filter((id) => perUnit.get(id)?.length === 1).length);
  });

  it("publicarea ansamblului pe un portal doar de ansamblu nu se numără la unitate", async () => {
    expect((await siteCounts([U.parentOnly]))[U.parentOnly]).toBe(0);
    // Chiar dacă toate unitățile stau într-un ansamblu publicat pe Housera, niciuna nu primește Housera din acest motiv.
    const names = await run(() => loadUnitPublishedPortals(caller(), ORG, Object.values(U)));
    expect([...names.values()].flat().some((name) => name.includes("Housera"))).toBe(false);
  });

  it("numără numai unitățile acestui ansamblu pe care apelantul le vede", async () => {
    expect(await siteCounts([U.direct, OUTSIDE, FOREIGN])).toEqual({ [U.direct]: 1 });
    expect(await siteCounts([])).toEqual({});
    state.org = "alta-agentie";
    await expect(siteCounts([U.direct])).rejects.toThrow("Ansamblu inaccesibil.");
  });
});

describe("site și telefon", () => {
  it("arată același text pentru fiecare unitate", async () => {
    const counts = await siteCounts(Object.values(U));
    // Site-ul rulează cu lista pusă dinainte, telefonul fără ea; unitatea publicată prin Partner API apare la amândouă.
    const phone = (await mobileDevelopmentUnits(caller(), "agent", DEV)) as { units: { id: string; publication: string }[] };
    expect(phone.units).toHaveLength(Object.values(U).length);
    const withdrawn = new Map((state.tables["properties"] ?? []).map((row) => [row["id"] as string, row["development_withdrawn_at"] as string | null]));
    for (const row of phone.units) expect([row.id, row.publication]).toEqual([row.id, unitPublicationLabel(withdrawn.get(row.id) ?? null, counts[row.id] ?? 0)]);
    const byId = Object.fromEntries(phone.units.map((row) => [row.id, row.publication]));
    expect(byId[U.direct]).toBe("Publicat pe 1 portal");
    expect(byId[U.api]).toBe("Publicat pe 1 portal");
    expect(byId[U.many]).toBe("Publicat pe 4 portaluri");
    expect(byId[U.error]).toBe("Nepublicat");
    expect(byId[U.off]).toBe("Nepublicat");
    expect(byId[U.withdrawn]).toBe("Retras de pe portaluri");
    expect(byId[U.parentOnly]).toBe("Nepublicat");
  });

  it("amândouă cheamă aceeași funcție și niciuna nu mai caută stări inexistente", () => {
    const table = readFileSync("src/components/app/developments/DevelopmentUnits.tsx", "utf8");
    const phone = readFileSync("src/lib/mobile-developments.server.ts", "utf8");
    const core = readFileSync("src/lib/developments/portal-cores.server.ts", "utf8");
    expect(table).toContain("getDevelopmentUnitPortalCounts");
    expect(table).not.toContain("'in_feed'");
    expect(table).not.toContain("from('portal_publications')");
    expect(core).toContain("loadUnitPublishedPortals(");
    expect(phone).toContain("loadUnitPublishedPortals(");
    expect(phone).not.toContain('from("portal_publications")');
    expect(readFileSync("src/lib/mobile-developments.ts", "utf8")).not.toContain("in_feed");
  });
});

describe("ansamblu mare", () => {
  it("250 de unități cu peste 1.000 de bife: toate numărate, în loturi de cel mult 100, cu paginare peste limită", async () => {
    const big = Array.from({ length: 250 }, (_, i) => uid(5000 + i));
    state.tables["properties"] = big.map((id) => unit(id));
    state.tables["portal_publications"] = big.flatMap((id) => [pub(id, "homedirect"), pub(id, "romimo"), pub(id, "imove", true, "pending"), pub(id, "zonata"), pub(id, "storia", true, "pending")]);
    state.tables["portal_listings"] = big.flatMap((id, i) => [listing(id, "homedirect", "published"), listing(id, "romimo", i % 2 ? "published" : "error")]);
    state.tables["storia_development_units"] = big.flatMap((id, i) => [storiaUnit(id, i % 5 === 0 ? "withdrawn" : "published", "sale"), storiaUnit(id, "pending", "rent")]);
    expect(state.tables["portal_publications"]).toHaveLength(1250);
    const counts = await siteCounts(big);
    expect(Object.keys(counts)).toHaveLength(250);
    big.forEach((id, i) => expect([id, counts[id]]).toEqual([id, 2 + (i % 2 ? 1 : 0) + (i % 5 === 0 ? 0 : 1)]));
    expect(state.longestIn).toBeLessThanOrEqual(UNIT_PORTALS_CHUNK);
    expect(Math.max(...state.responses.map((response) => response.rows))).toBeLessThanOrEqual(1000);
  });

  it("o singură pagină de unități cu mai mult de 1.000 de bife trece de limita unui răspuns", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => uid(7000 + i));
    state.tables["properties"] = ids.map((id) => unit(id));
    // 20 de rânduri pe unitate (portaluri neactivate incluse) = 1.200 de rânduri pentru un singur lot.
    state.tables["portal_publications"] = ids.flatMap((id) => [pub(id, "homedirect"), ...Array.from({ length: 19 }, (_, n) => pub(id, `portal-vechi-${n}`, false, "disabled"))]);
    state.tables["portal_listings"] = ids.map((id) => listing(id, "homedirect", "published"));
    state.tables["storia_development_units"] = [];
    const counts = await siteCounts(ids);
    expect(Object.values(counts)).toEqual(ids.map(() => 1));
    expect(state.responses.filter((response) => response.table === "portal_publications").map((response) => response.rows)).toEqual([1000, 200]);
  });
});
