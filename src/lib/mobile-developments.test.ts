// MB7 — operațiile „Ansambluri” ale aplicației de telefon. Ansambluri, unități și agenți fictivi, bază de date
// simulată în memorie; regulile portalurilor, resincronizarea și Storia sunt nucleele site-ului, aici simulate, ca să se
// vadă că telefonul le cheamă pe ele (o singură dată) și nu rescrie nimic. Fără rețea, portaluri, AI sau emailuri.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  active: vi.fn(), tables: {} as Record<string, Record<string, unknown>[]>, rpc: vi.fn(),
  selections: vi.fn(), states: vi.fn(), setSelections: vi.fn(), resume: vi.fn(), resync: vi.fn(), storia: vi.fn(), actor: vi.fn(), unitPortals: vi.fn(),
}));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("@/lib/developments/portal-cores.server", () => ({
  getDevelopmentPortalSelectionsCore: mocks.selections, getDevelopmentPortalStatesCore: mocks.states,
  setDevelopmentPortalSelectionsCore: mocks.setSelections, resumeDevelopmentPortalUnitsCore: mocks.resume,
}));
vi.mock("@/lib/developments/resync.server", () => ({ resyncDevelopmentsCore: mocks.resync }));
// MP2: numărul de portaluri al unităților vine din funcția comună cu site-ul; regula ei are testul ei (`developments/unit-portals.test.ts`).
vi.mock("@/lib/developments/unit-portals.server", () => ({ loadUnitPublishedPortals: mocks.unitPortals }));
vi.mock("@/lib/portals/storia/development-publishing.server", () => ({ getDevelopmentPublishingCore: mocks.storia }));
vi.mock("@/lib/developments/development-permissions.server", () => ({ readActorDevelopmentPermissions: mocks.actor }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = { mine: id(900), other: id(901) };
const U = { admin: id(1), agent: id(2), colleague: id(3), stranger: id(4) };
const D = { park: id(10), lake: id(11), draft: id(12), foreign: id(13), deleted: id(14) };

/** Un mic PostgREST în memorie: filtre, ordine, fereastră, numărătoare, scriere. `see` ține locul RLS. */
function client(userId: string, see: (table: string, row: Row) => boolean) {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    const sorts: [string, boolean][] = [];
    let window: [number, number] | null = null;
    let one = false;
    let patch: Row | null = null;
    const run = () => {
      const all = (mocks.tables[table] ?? []).filter((r) => see(table, r) && filters.every((f) => f(r)));
      if (patch) {
        const mine = all.filter((r) => table !== "developments" || canEdit(userId, r));
        for (const r of mine) Object.assign(r, patch);
        return { data: one ? (mine[0] ?? null) : mine, error: null, count: mine.length };
      }
      for (const [column, asc] of [...sorts].reverse()) all.sort((a, b) => (a[column]! < b[column]! ? -1 : a[column]! > b[column]! ? 1 : 0) * (asc ? 1 : -1));
      const page = window ? all.slice(window[0], window[1] + 1) : all;
      return { data: one ? (page[0] ?? null) : page, error: null, count: all.length };
    };
    const like = (text: string) => { const [column = "", , ...rest] = text.split("."); const value = rest.join(".").replaceAll("%", "").toLowerCase(); return (r: Row) => String(r[column] ?? "").toLowerCase().includes(value); };
    const chain: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
      select: () => chain,
      order: (column: string, o?: { ascending?: boolean }) => { sorts.push([column, o?.ascending !== false]); return chain; },
      limit: (n: number) => { window = [0, n - 1]; return chain; },
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return chain; },
      neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return chain; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return chain; },
      is: (c: string, v: null) => { filters.push((r) => (r[c] ?? null) === v); return chain; },
      lte: (c: string, v: number) => { filters.push((r) => Number(r[c]) <= v); return chain; },
      or: (text: string) => { const any = text.split(",").map(like); filters.push((r) => any.some((f) => f(r))); return chain; },
      maybeSingle: () => { one = true; return chain; },
      update: (value: Row) => { patch = value; return chain; },
    };
    return chain;
  };
  return {
    from,
    rpc: (name: string, args: Record<string, unknown>) => {
      if (name === "current_org") return Promise.resolve({ data: orgOf[userId] ?? null, error: null });
      if (name === "can_access_development") {
        const row = (mocks.tables["developments"] ?? []).find((r) => r["id"] === args["_id"]);
        return Promise.resolve({ data: Boolean(row && see("developments", row) && canEdit(userId, row)), error: null });
      }
      if (name === "development_summaries") return Promise.resolve({ data: Object.fromEntries((args["_ids"] as string[]).map((d) => [d, summaryOf(d)])), error: null });
      if (name === "development_unit_summary") return Promise.resolve({ data: summaryOf(String(args["_id"])), error: null });
      return Promise.resolve(mocks.rpc(name, args));
    },
    storage: { from: () => ({ createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://fisiere.test/${path}?semnat` })) }) }) },
  };
}
const orgOf: Record<string, string> = { [U.admin]: ORG.mine, [U.agent]: ORG.mine, [U.colleague]: ORG.mine, [U.stranger]: ORG.other };
const canEdit = (userId: string, row: Row) => row["organization_id"] === orgOf[userId] && (userId === U.admin || row["assigned_to"] === userId);
/** Fiecare vede doar rândurile agenției lui. */
const as = (userId: string) => client(userId, (_table, row) => !("organization_id" in row) || row["organization_id"] === orgOf[userId]) as never;
const summaryOf = (d: string) => {
  const units = (mocks.tables["properties"] ?? []).filter((p) => p["development_id"] === d && !p["deleted_at"]);
  return { active: units.filter((p) => p["status"] === "active").length, total: units.length, price_from: units.length ? 80000 : null, price_to: units.length ? 150000 : null, currency: units.length ? "EUR" : null };
};

import { developmentStatusLabels } from "./developments";
import { cloneConfirmText } from "./developments/clone";
import { CLONE_STARTED_TEXT } from "./developments/clone-jobs";
import { DEVELOPMENT_PORTAL_NOTHING_TO_RESUME } from "./developments/portal-selections";
import { RESYNC_STARTED, RESYNC_UP_TO_DATE } from "./developments/resync-view";
import { UNIT_OPERATION_STARTED } from "./developments/unit-operations";
import { DevelopmentCandidates, DevelopmentDetail, DevelopmentPage, DevelopmentPortals, DevelopmentPortalsSaved, DevelopmentResync, DevelopmentStarted, DevelopmentUnits } from "./api-schemas/mobile";
import {
  MOBILE_DEVELOPMENT_ALLOCATE_FAILED, MOBILE_DEVELOPMENT_GONE, MOBILE_DEVELOPMENT_NO_EDIT, MOBILE_DEVELOPMENT_NOTHING_TO_SAVE, MOBILE_DEVELOPMENT_READ_ONLY,
  MOBILE_DEVELOPMENT_STATUSES, MOBILE_DEVELOPMENT_UNCONFIRMED, developmentSentence,
} from "./mobile-developments";
import {
  mobileDevelopment, mobileDevelopmentAllocate, mobileDevelopmentCandidates, mobileDevelopmentPortals, mobileDevelopmentPortalsSave, mobileDevelopmentResume,
  mobileDevelopmentSave, mobileDevelopmentStoria, mobileDevelopmentUnits, mobileDevelopments, mobileDevelopmentsResync,
} from "./mobile-developments.server";

const development = (did: string, name: string, over: Row = {}): Row => ({
  id: did, organization_id: ORG.mine, name, developer_name: "Dezvoltator Fictiv SRL", developer_website: null, developer_phone: null, developer_email: null,
  description: "Descriere fictivă a ansamblului.", district: "Zona Unu", city: "Orașul Fictiv", county: "Județul Fictiv", construction_stage: "În construcție",
  delivery_date: "2027-06-30", buildings_count: 2, floors_count: 8, total_units: 40, price_from: null, price_to: null, currency: "EUR", status: "active",
  assigned_to: U.agent, deleted_at: null, ...over,
});
const unit = (n: number, did: string, over: Row = {}): Row => ({
  id: id(1000 + n), organization_id: ORG.mine, development_id: did, title: `Unitate fictivă ${n}`, reference: `HB-${1000 + n}`, rooms: 2, usable_surface: 50, surface: 55,
  floor: 3, sale_price: 90000, rent_price: null, price: 90000, sale_currency: "EUR", rent_currency: null, currency: "EUR", status: "active",
  development_withdrawn_at: null, cloned_from_property_id: n % 2 ? id(3000 + n) : null, created_at: new Date(Date.UTC(2026, 10, 1, 10, n)).toISOString(), deleted_at: null, ...over,
});
const PORTALS = [{ id: "imobiliare", name: "Imobiliare.ro", parentOnly: false }, { id: "homezz", name: "HomeZZ", parentOnly: false }, { id: "housera", name: "Housera", parentOnly: true }];
const selections = (over: Row = {}) => ({ portals: PORTALS, selections: [{ portal_key: "imobiliare", enabled: true }], activeJobs: [], job: null, allowedPortals: null, ...over });
const status = (portalId: string, over: Row = {}) => ({ portalId, total: 10, published: 7, errors: 1, unpublished: 2, covered: true, selected: 0, ...over });
const failure = async (run: () => Promise<unknown>) => run().then(() => null, (e: { status?: number; message?: string }) => ({ status: e.status, message: e.message }));

beforeEach(() => {
  for (const mock of Object.values(mocks)) if (typeof mock === "function") (mock as ReturnType<typeof vi.fn>).mockReset();
  mocks.active.mockResolvedValue(undefined);
  mocks.rpc.mockReturnValue({ data: null, error: null });
  mocks.unitPortals.mockImplementation(async () => new Map([[id(1001), ["Portal Unu Fictiv", "Portal Doi Fictiv"]]]));
  mocks.actor.mockImplementation(async (_db: unknown, userId: string) => ({ unrestricted: userId === U.admin, canCreate: userId === U.admin, allowedPortals: userId === U.admin ? null : [] }));
  mocks.selections.mockResolvedValue(selections());
  mocks.states.mockResolvedValue({ portals: [status("imobiliare")] });
  mocks.storia.mockResolvedValue({ connected: false, publication: null, units: [], missingFields: [], contactAgent: { name: "Agent Fictiv", phone: "0700 000 001" } });
  mocks.tables = {
    developments: [
      development(D.park, "Parcul Fictiv"), development(D.lake, "Lacul Fictiv", { assigned_to: U.colleague, city: "Alt Oraș", price_from: 70000, price_to: 200000 }),
      development(D.draft, "Ciorna Fictivă", { status: "draft", assigned_to: U.colleague }), development(D.foreign, "Ansamblul altei agenții", { organization_id: ORG.other, assigned_to: U.stranger }),
      development(D.deleted, "Ansamblu șters", { deleted_at: "2026-12-01T10:00:00+00:00" }),
    ],
    properties: [
      ...Array.from({ length: 30 }, (_, i) => unit(i + 1, D.park, i === 4 ? { status: "reserved" } : i === 5 ? { development_withdrawn_at: "2026-12-10T10:00:00+00:00" } : {})),
      unit(90, D.park, { deleted_at: "2026-12-01T10:00:00+00:00" }),
      { id: id(2000), organization_id: ORG.mine, development_id: null, title: "Apartament liber fictiv", reference: "HB-2000", deleted_at: null },
      { id: id(2001), organization_id: ORG.mine, development_id: null, title: "Garsonieră liberă", reference: "HB-2001", deleted_at: null },
      { id: id(2002), organization_id: ORG.other, development_id: null, title: "Apartament al altei agenții", reference: "HB-2002", deleted_at: null },
    ],
    development_images: [
      { id: id(500), development_id: D.park, storage_path: "ansambluri/parc-2.jpg", is_primary: false, position: 2 },
      { id: id(501), development_id: D.park, storage_path: "ansambluri/parc-1.jpg", is_primary: true, position: 1 },
    ],
    property_images: [{ property_id: id(1001), storage_path: "unitati/u1.jpg", url: null, is_primary: true, is_floor_plan: false, position: 1 }],
    profiles: [{ id: U.agent, full_name: "Agent Fictiv" }, { id: U.colleague, full_name: "Coleg Fictiv" }],
    development_clone_jobs: [],
  };
});

describe("lista ansamblurilor", () => {
  it("arată ansamblurile agenției cu poza, localizarea și numerele de pe site", async () => {
    const page = DevelopmentPage.parse(await mobileDevelopments(as(U.agent), U.agent, {}));
    expect(page.developments.map((d) => d.name)).toEqual(["Ciorna Fictivă", "Lacul Fictiv", "Parcul Fictiv"]);
    expect(page).toMatchObject({ total: 3, nextOffset: null, canResync: true });
    expect(page.developments[2]).toEqual({
      id: D.park, name: "Parcul Fictiv", developer: "Dezvoltator Fictiv SRL", place: "Zona Unu, Orașul Fictiv", stage: "În construcție", delivery: "2027-06-30",
      activeUnits: 29, totalUnits: 30, price: "80.000 – 150.000 EUR", agent: "Agent Fictiv", status: "active", statusLabel: "Activ", photoUrl: "https://fisiere.test/ansambluri/parc-1.jpg?semnat",
    });
    // Suprascrierea ansamblului are prioritate față de intervalul calculat din unități, ca pe site.
    expect(page.developments[1]).toMatchObject({ price: "70.000 – 200.000 EUR", activeUnits: 0, totalUnits: 0, photoUrl: null, agent: "Coleg Fictiv" });
  });

  it("caută după nume, dezvoltator și oraș și filtrează după status", async () => {
    expect((await mobileDevelopments(as(U.agent), U.agent, { q: "lacul" })).developments.map((d) => d.name)).toEqual(["Lacul Fictiv"]);
    expect((await mobileDevelopments(as(U.agent), U.agent, { q: "alt oraș" })).developments.map((d) => d.name)).toEqual(["Lacul Fictiv"]);
    expect((await mobileDevelopments(as(U.agent), U.agent, { status: "draft" })).developments.map((d) => d.name)).toEqual(["Ciorna Fictivă"]);
    expect((await mobileDevelopments(as(U.agent), U.agent, { q: "nimic%(" })).developments).toEqual([]);
  });

  it("dă pagini de câte 24", async () => {
    for (let i = 0; i < 27; i++) mocks.tables["developments"]!.push(development(id(100 + i), `Ansamblu ${String(i).padStart(2, "0")}`));
    const first = await mobileDevelopments(as(U.admin), U.admin, {});
    expect(first).toMatchObject({ total: 30, nextOffset: 24 });
    expect(first.developments).toHaveLength(24);
    const second = await mobileDevelopments(as(U.admin), U.admin, { offset: 24 });
    expect(second.developments).toHaveLength(6);
    expect(second.nextOffset).toBeNull();
  });

  it("altă agenție nu vede nimic din ansamblurile acestea, iar etichetele de status sunt cele de pe site", async () => {
    const page = await mobileDevelopments(as(U.stranger), U.stranger, {});
    expect(page.developments.map((d) => d.name)).toEqual(["Ansamblul altei agenții"]);
    expect(MOBILE_DEVELOPMENT_STATUSES).toEqual(developmentStatusLabels);
  });

  it("„Resincronizează toate” apare doar administratorului sau agentului unui ansamblu", async () => {
    mocks.tables["developments"] = mocks.tables["developments"]!.filter((d) => d["assigned_to"] !== U.agent);
    expect((await mobileDevelopments(as(U.agent), U.agent, {})).canResync).toBe(false);
    expect((await mobileDevelopments(as(U.admin), U.admin, {})).canResync).toBe(true);
  });
});

describe("fișa și unitățile", () => {
  it("arată pozele în ordine, datele completate, descrierea și formularul celui care poate edita", async () => {
    const d = DevelopmentDetail.parse(await mobileDevelopment(as(U.agent), U.agent, D.park));
    expect(d.photos.map((p) => p.url)).toEqual(["https://fisiere.test/ansambluri/parc-1.jpg?semnat", "https://fisiere.test/ansambluri/parc-2.jpg?semnat"]);
    expect(d.rows).toContainEqual({ label: "Unități active / total", value: "29 / 30" });
    expect(d.rows).toContainEqual({ label: "Localizare", value: "Zona Unu, Orașul Fictiv, Județul Fictiv" });
    expect(d.rows.map((r) => r.label)).not.toContain("Telefon dezvoltator");
    expect(d).toMatchObject({ description: "Descriere fictivă a ansamblului.", canEdit: true, allocation: null, unitOperation: null });
    expect(d.form).toMatchObject({ name: "Parcul Fictiv", totalUnits: "40", priceFrom: "", currency: "EUR", deliveryDate: "2027-06-30" });
    expect(d.webNote).toContain("pe site");
  });

  it("colegul fără drept de editare vede fișa, dar nu primește formularul și nu poate salva", async () => {
    const d = await mobileDevelopment(as(U.colleague), U.colleague, D.park);
    expect(d).toMatchObject({ canEdit: false, form: null });
    expect(await failure(() => mobileDevelopmentSave(as(U.colleague), U.colleague, D.park, { name: "Alt nume" }))).toEqual({ status: 403, message: MOBILE_DEVELOPMENT_NO_EDIT });
    expect(mocks.tables["developments"]!.find((r) => r["id"] === D.park)!["name"]).toBe("Parcul Fictiv");
  });

  it("altă agenție, un ansamblu șters sau unul inexistent primesc „nu mai există”", async () => {
    for (const [user, target] of [[U.stranger, D.park], [U.agent, D.deleted], [U.agent, id(777)]] as const) {
      expect(await failure(() => mobileDevelopment(as(user), user, target))).toEqual({ status: 404, message: MOBILE_DEVELOPMENT_GONE });
      expect(await failure(() => mobileDevelopmentUnits(as(user), user, target))).toEqual({ status: 404, message: MOBILE_DEVELOPMENT_GONE });
      expect(await failure(() => mobileDevelopmentPortals(as(user), user, target, "https://site.test"))).toEqual({ status: 404, message: MOBILE_DEVELOPMENT_GONE });
    }
    expect(mocks.selections).not.toHaveBeenCalled();
  });

  it("unitățile vin câte 24, fără cele șterse, cu publicarea numărată ca pe site", async () => {
    const first = DevelopmentUnits.parse(await mobileDevelopmentUnits(as(U.agent), U.agent, D.park));
    expect(first).toMatchObject({ total: 30, nextOffset: 24 });
    expect(first.units).toHaveLength(24);
    expect(first.units[0]).toEqual({
      id: id(1001), title: "Unitate fictivă 1", reference: "HB-1001", facts: "2 camere · 50 m² · Etaj 3", price: "90.000 EUR", statusLabel: "Activ",
      publication: "Publicat pe 2 portaluri", copy: true, photoUrl: "https://fisiere.test/unitati/u1.jpg?semnat",
    });
    expect(first.units[1]).toMatchObject({ publication: "Nepublicat", copy: false, photoUrl: null });
    expect(first.units[4]!.statusLabel).toBe("Rezervat");
    expect(first.units[5]!.publication).toBe("Retras de pe portaluri");
    expect(mocks.unitPortals).toHaveBeenCalledTimes(1);
    expect(mocks.unitPortals.mock.calls[0]!.slice(1)).toEqual([ORG.mine, first.units.map((unit) => unit.id)]);
    // O citire eșuată nu arată „Nepublicat”: textul este „–”, iar unitatea retrasă își păstrează textul.
    mocks.unitPortals.mockRejectedValueOnce(new Error("citire eșuată"));
    const unread = await mobileDevelopmentUnits(as(U.agent), U.agent, D.park);
    expect(unread.units[0]!.publication).toBe("–");
    expect(unread.units[5]!.publication).toBe("Retras de pe portaluri");
    const second = await mobileDevelopmentUnits(as(U.agent), U.agent, D.park, 24);
    expect(second.units.map((u) => u.reference)).toEqual(["HB-1025", "HB-1026", "HB-1027", "HB-1028", "HB-1029", "HB-1030"]);
    expect(second.nextOffset).toBeNull();
  });
});

describe("editarea datelor principale", () => {
  it("salvează doar câmpurile trimise, cu aceleași verificări ca pe site", async () => {
    const saved = await mobileDevelopmentSave(as(U.agent), U.agent, D.park, { name: "Parcul Fictiv Nou", totalUnits: "44", priceFrom: "85000,5", developerPhone: "0722 123 456", deliveryDate: "" });
    const row = mocks.tables["developments"]!.find((r) => r["id"] === D.park)!;
    expect(row).toMatchObject({ name: "Parcul Fictiv Nou", total_units: 44, price_from: 85000.5, delivery_date: null, description: "Descriere fictivă a ansamblului.", status: "active" });
    expect(String(row["developer_phone"])).toMatch(/722123456$/);
    expect(saved.name).toBe("Parcul Fictiv Nou");
  });

  it("refuză valorile greșite cu propoziția potrivită și nu scrie nimic", async () => {
    const cases: [Row, string][] = [
      [{ name: "  " }, "Completează numele ansamblului."],
      [{ developerWebsite: "site-fara-https.test" }, "Site-ul dezvoltatorului trebuie să fie o adresă completă care începe cu https://."],
      [{ developerPhone: "123" }, "Telefonul dezvoltatorului trebuie să fie un număr românesc valid (ex. 0722 123 456)."],
      [{ developerEmail: "fara-arond" }, "Emailul dezvoltatorului trebuie să fie o adresă de email validă."],
      [{ totalUnits: "-3" }, "Numărul total de unități trebuie să fie un număr întreg, fără minus."],
      [{ priceTo: "mult" }, "Prețul maxim trebuie să fie un număr, fără minus."],
      [{ deliveryDate: "30.06.2027" }, "Data livrării trebuie scrisă ca AAAA-LL-ZZ (de exemplu 2027-06-30)."],
      [{ status: "sold" }, "Alege un status din listă."],
      [{ currency: "GBP" }, "Alege moneda din listă."],
    ];
    for (const [form, message] of cases) expect(await failure(() => mobileDevelopmentSave(as(U.agent), U.agent, D.park, form as never))).toEqual({ status: 422, message });
    expect(mocks.tables["developments"]!.find((r) => r["id"] === D.park)).toMatchObject({ name: "Parcul Fictiv", total_units: 40, status: "active" });
  });
});

describe("portalurile ansamblului", () => {
  it("arată bifele, numerele și starea Storia cu rândurile site-ului", async () => {
    mocks.states.mockResolvedValue({ portals: [status("imobiliare", { remaining: 3 })] });
    const view = DevelopmentPortals.parse(await mobileDevelopmentPortals(as(U.agent), U.agent, D.park, "https://site.test"));
    expect(mocks.selections).toHaveBeenCalledWith(expect.objectContaining({ userId: U.agent }), { id: D.park });
    expect(view.cards.map((c) => [c.id, c.checked, c.locked])).toEqual([["imobiliare", true, null], ["homezz", false, null], ["housera", false, null]]);
    expect(view.cards[0]).toMatchObject({ lines: ["7 din 10 unități publicate · 1 cu erori"], resume: { label: "Reia unitățile rămase (3)", count: 3 } });
    expect(view.cards[0]!.resume!.question).toContain("cele 3 unități rămase");
    expect(view.cards[2]!.lines).toContain("Se publică doar ansamblul; unitățile nu sunt bifate automat.");
    expect(view.contact).toBe("Contact pe portaluri: Agent Fictiv, 0700 000 001");
    expect(view.storia).toMatchObject({ status: "Nepublicat", canPublish: false, canWithdraw: false });
    expect(view.storia!.gate).toContain("Conectează contul dezvoltator Storia");
  });

  it("portalul aflat în lucru este blocat, celelalte rămân libere", async () => {
    mocks.selections.mockResolvedValue(selections({ activeJobs: [{ id: id(600), status: "running", total: 10, processed: 4, result: {}, last_error: null, changes: [{ portal_key: "imobiliare", enabled: true }] }] }));
    const view = await mobileDevelopmentPortals(as(U.agent), U.agent, D.park, "https://site.test");
    expect(view.cards[0]).toMatchObject({ locked: "Se publică: 4 din 10 unități", working: "Se publică: 4 din 10 unități", resume: null });
    expect(view.cards[1]).toMatchObject({ locked: null, working: null });
    expect(view.running).toEqual([{ id: id(600), line: "Publicare: Imobiliare.ro — 4 din 10 unități", processed: 4, total: 10 }]);
    // O bifă schimbată pe portalul ocupat nu pleacă; cea de pe portalul liber pleacă.
    mocks.setSelections.mockResolvedValue({ ok: true, jobId: id(601), changes: [{ portal_key: "homezz", enabled: true }] });
    const saved = await mobileDevelopmentPortalsSave(as(U.agent), U.agent, D.park, [{ portalKey: "imobiliare", enabled: false }, { portalKey: "homezz", enabled: true }], true);
    expect(mocks.setSelections).toHaveBeenCalledWith(expect.anything(), { id: D.park, changes: [{ portalKey: "homezz", enabled: true }] });
    expect(saved.message).toBe(`${UNIT_OPERATION_STARTED} 1 modificare așteaptă terminarea operației de pe portalul ei.`);
  });

  it("ultima operație reușită și cea eșuată se văd cu numerele și motivele lor", async () => {
    const job = (over: Row) => ({ id: id(610), status: "done", total: 10, processed: 10, last_error: null, changes: [{ portal_key: "imobiliare", enabled: true }], result: { succeeded: [{}, {}, { skip: true }], failed: [] }, ...over });
    mocks.selections.mockResolvedValue(selections({ job: job({}) }));
    expect((await mobileDevelopmentPortals(as(U.agent), U.agent, D.park, "https://site.test")).last).toEqual({ id: id(610), title: "Ultima operație — Imobiliare.ro", line: "2 unități procesate, 1 sărite, 0 eșuate.", errors: [] });
    mocks.selections.mockResolvedValue(selections({ job: job({ status: "error", processed: 6, last_error: "Portalul nu a răspuns.", result: { succeeded: [{}], failed: [{ propertyId: id(1003), reference: "HB-1003", reason: "Lipsește prețul." }] } }) }));
    expect((await mobileDevelopmentPortals(as(U.agent), U.agent, D.park, "https://site.test")).last).toMatchObject({ line: "1 unități procesate, 0 sărite, 5 eșuate.", errors: ["Portalul nu a răspuns.", "HB-1003: Lipsește prețul."] });
  });

  it("pornirea pe un portal trimite doar ce diferă, prin nucleul site-ului, o singură dată", async () => {
    mocks.setSelections.mockResolvedValue({ ok: true, jobId: id(620), changes: [{ portal_key: "homezz", enabled: true }] });
    const saved = DevelopmentPortalsSaved.parse(await mobileDevelopmentPortalsSave(as(U.agent), U.agent, D.park, [{ portalKey: "imobiliare", enabled: true }, { portalKey: "homezz", enabled: true }], false));
    expect(saved).toEqual({ saved: true, message: UNIT_OPERATION_STARTED, question: null });
    expect(mocks.setSelections).toHaveBeenCalledTimes(1);
    expect(mocks.setSelections).toHaveBeenCalledWith({ supabase: expect.anything(), userId: U.agent }, { id: D.park, changes: [{ portalKey: "homezz", enabled: true }] });
    // Aceleași bife ca cele salvate: nimic de trimis.
    mocks.setSelections.mockClear();
    expect(await mobileDevelopmentPortalsSave(as(U.agent), U.agent, D.park, [{ portalKey: "imobiliare", enabled: true }], false)).toEqual({ saved: false, message: MOBILE_DEVELOPMENT_NOTHING_TO_SAVE, question: null });
    expect(mocks.setSelections).not.toHaveBeenCalled();
  });

  it("o debifare cere întâi confirmarea, cu întrebarea de pe site", async () => {
    const off = [{ portalKey: "imobiliare", enabled: false }];
    expect(await mobileDevelopmentPortalsSave(as(U.agent), U.agent, D.park, off, false)).toEqual({ saved: false, message: null, question: "Retragi unitățile ansamblului de pe: Imobiliare.ro?" });
    expect(mocks.setSelections).not.toHaveBeenCalled();
    mocks.setSelections.mockResolvedValue({ ok: true, jobId: id(621), changes: [{ portal_key: "imobiliare", enabled: false }] });
    expect((await mobileDevelopmentPortalsSave(as(U.agent), U.agent, D.park, off, true)).saved).toBe(true);
    expect(mocks.setSelections).toHaveBeenCalledTimes(1);
  });

  it("cererea repetată, refuzată de regulile portalului, ajunge la agent cu propoziția ei; un text tehnic, niciodată", async () => {
    mocks.setSelections.mockRejectedValue(new Error("HomeZZ: O operație este deja în curs pe acest portal."));
    expect(await failure(() => mobileDevelopmentPortalsSave(as(U.agent), U.agent, D.park, [{ portalKey: "homezz", enabled: true }], false))).toEqual({ status: 409, message: "HomeZZ: O operație este deja în curs pe acest portal." });
    mocks.setSelections.mockRejectedValue(Object.assign(new Error('duplicate key value violates unique constraint "development_portal_jobs_open_uidx"'), { code: "23505" }));
    expect(await failure(() => mobileDevelopmentPortalsSave(as(U.agent), U.agent, D.park, [{ portalKey: "homezz", enabled: true }], false))).toEqual({ status: 409, message: "Selecțiile nu au putut fi salvate." });
    expect(developmentSentence({ message: "canceling statement due to statement timeout" }, "x")).toBe("x");
  });

  it("cine nu poate edita vede portalurile blocate și nu poate salva, relua sau cere Storia", async () => {
    const view = await mobileDevelopmentPortals(as(U.colleague), U.colleague, D.park, "https://site.test");
    expect(view.canEdit).toBe(false);
    expect(view.cards.every((c) => c.locked === MOBILE_DEVELOPMENT_READ_ONLY && c.resume === null)).toBe(true);
    expect(await failure(() => mobileDevelopmentPortalsSave(as(U.colleague), U.colleague, D.park, [{ portalKey: "homezz", enabled: true }], true))).toEqual({ status: 403, message: MOBILE_DEVELOPMENT_NO_EDIT });
    expect(await failure(() => mobileDevelopmentStoria(as(U.colleague), U.colleague, D.park, false, false))).toEqual({ status: 403, message: MOBILE_DEVELOPMENT_NO_EDIT });
    mocks.resume.mockRejectedValue(new Error("Nu ai drepturi să editezi acest ansamblu."));
    expect(await failure(() => mobileDevelopmentResume(as(U.colleague), U.colleague, D.park, "imobiliare", true))).toEqual({ status: 403, message: MOBILE_DEVELOPMENT_NO_EDIT });
    expect(mocks.setSelections).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("„Reia unitățile rămase” cere confirmare, pornește o dată și spune când nu mai e nimic de reluat", async () => {
    expect(await failure(() => mobileDevelopmentResume(as(U.agent), U.agent, D.park, "imobiliare", false))).toEqual({ status: 400, message: MOBILE_DEVELOPMENT_UNCONFIRMED });
    expect(mocks.resume).not.toHaveBeenCalled();
    mocks.resume.mockResolvedValue({ ok: true, jobId: id(630), total: 3, message: null });
    expect(DevelopmentStarted.parse(await mobileDevelopmentResume(as(U.agent), U.agent, D.park, "imobiliare", true))).toEqual({ started: true, message: UNIT_OPERATION_STARTED });
    expect(mocks.resume).toHaveBeenCalledTimes(1);
    expect(mocks.resume).toHaveBeenCalledWith({ supabase: expect.anything(), userId: U.agent }, { id: D.park, portalKey: "imobiliare" });
    mocks.resume.mockResolvedValue({ ok: true, jobId: null, total: 0, message: DEVELOPMENT_PORTAL_NOTHING_TO_RESUME });
    expect(await mobileDevelopmentResume(as(U.agent), U.agent, D.park, "imobiliare", true)).toEqual({ started: false, message: DEVELOPMENT_PORTAL_NOTHING_TO_RESUME });
  });

  it("Storia: publicarea și retragerea trec prin aceeași cerere ca pe site; retragerea cere confirmare", async () => {
    mocks.storia.mockResolvedValue({ connected: true, publication: { status: "published", last_error: null, external_uuid: "uuid-fictiv" }, units: [{ id: id(700), transaction_kind: "sale", status: "expired", last_error: null }], missingFields: ["Descriere"], contactAgent: null });
    const view = await mobileDevelopmentPortals(as(U.agent), U.agent, D.park, "https://site.test");
    expect(view.storia).toMatchObject({ status: "Publicat", gate: null, canPublish: true, canWithdraw: true, alerts: ["Storia va refuza ansamblul până completezi: Descriere."], units: [{ id: id(700), kind: "Vânzare", status: "Expirat pe Storia", error: null }] });
    expect(await failure(() => mobileDevelopmentStoria(as(U.agent), U.agent, D.park, true, false))).toEqual({ status: 400, message: MOBILE_DEVELOPMENT_UNCONFIRMED });
    await mobileDevelopmentStoria(as(U.agent), U.agent, D.park, true, true);
    await mobileDevelopmentStoria(as(U.agent), U.agent, D.park, false, false);
    expect(mocks.rpc.mock.calls).toEqual([["request_storia_development", { _id: D.park, _withdraw: true }], ["request_storia_development", { _id: D.park, _withdraw: false }]]);
    mocks.rpc.mockReturnValue({ data: null, error: { code: "P0001", message: "Ansamblul este deja în curs de trimitere către Storia." } });
    expect(await failure(() => mobileDevelopmentStoria(as(U.agent), U.agent, D.park, false, false))).toEqual({ status: 409, message: "Ansamblul este deja în curs de trimitere către Storia." });
  });
});

describe("alocarea", () => {
  it("propune doar anunțurile agenției care nu sunt în niciun ansamblu", async () => {
    const list = DevelopmentCandidates.parse(await mobileDevelopmentCandidates(as(U.agent), U.agent, D.park, undefined));
    expect(list.candidates.map((c) => c.reference)).toEqual(["HB-2000", "HB-2001"]);
    expect((await mobileDevelopmentCandidates(as(U.agent), U.agent, D.park, "garson")).candidates.map((c) => c.title)).toEqual(["Garsonieră liberă"]);
    expect(await failure(() => mobileDevelopmentCandidates(as(U.colleague), U.colleague, D.park, undefined))).toEqual({ status: 403, message: MOBILE_DEVELOPMENT_NO_EDIT });
  });

  it("cere confirmare, pornește lucrul site-ului o singură dată și nu trimite dubluri", async () => {
    expect(await mobileDevelopmentAllocate(as(U.agent), U.agent, D.park, [id(2000), id(2001)], false)).toEqual({ started: false, message: cloneConfirmText(2) });
    expect(await failure(() => mobileDevelopmentAllocate(as(U.colleague), U.colleague, D.park, [id(2000)], true))).toEqual({ status: 403, message: MOBILE_DEVELOPMENT_NO_EDIT });
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockReturnValue({ data: id(800), error: null });
    expect(await mobileDevelopmentAllocate(as(U.agent), U.agent, D.park, [id(2000), id(2001), id(2000)], true)).toEqual({ started: true, message: CLONE_STARTED_TEXT });
    expect(mocks.rpc.mock.calls).toEqual([["start_development_clone_job", { _development_id: D.park, _property_ids: [id(2000), id(2001)] }]]);
  });

  it("refuzul bazei de date (alocare deja în curs, fără drept) ajunge ca propoziție; restul, ca text general", async () => {
    mocks.rpc.mockReturnValue({ data: null, error: { code: "P0001", message: "O alocare este deja în curs pentru acest ansamblu." } });
    expect(await failure(() => mobileDevelopmentAllocate(as(U.agent), U.agent, D.park, [id(2000)], true))).toEqual({ status: 409, message: "O alocare este deja în curs pentru acest ansamblu." });
    mocks.rpc.mockReturnValue({ data: null, error: { code: "XX000", message: "deadlock detected" } });
    expect(await failure(() => mobileDevelopmentAllocate(as(U.agent), U.agent, D.park, [id(2000)], true))).toEqual({ status: 409, message: MOBILE_DEVELOPMENT_ALLOCATE_FAILED });
  });

  it("progresul se citește de pe server: în curs, terminat și eșuat, și după redeschiderea aplicației", async () => {
    const job = (over: Row) => ({ id: id(810), development_id: D.park, operation: "clone", status: "running", total: 10, processed: 3, result: {}, last_error: null, created_at: "2026-12-28T10:00:00+00:00", ...over });
    mocks.tables["development_clone_jobs"] = [job({})];
    expect((await mobileDevelopment(as(U.agent), U.agent, D.park)).allocation).toMatchObject({ title: "Ultima alocare", running: true, processed: 3, total: 10, line: "În curs: 3 din 10 anunțuri procesate.", details: [] });
    mocks.tables["development_clone_jobs"] = [job({ status: "done", processed: 10, result: { copies: [{ original_id: id(2000), original_reference: "HB-2000", copy_id: id(1100), copy_reference: "HB-2100" }], skipped: [{ original_id: id(2001), original_reference: "HB-2001", reason: "Anunțul este deja alocat." }], portalSkipped: [], photoErrors: 2 } })];
    expect((await mobileDevelopment(as(U.agent), U.agent, D.park)).allocation).toMatchObject({ running: false, failed: false, line: "Finalizată: 10 din 10 anunțuri procesate. Erori la 2 poze.", details: ["HB-2000 → HB-2100", "Sărite", "HB-2001: Anunțul este deja alocat."] });
    mocks.tables["development_clone_jobs"] = [job({ status: "error", processed: 4, last_error: "Spațiul de fișiere nu a răspuns." }), job({ id: id(811), operation: "withdraw", status: "done", total: 2, processed: 2, result: { succeeded: [{}, {}], failed: [] } })];
    const d = await mobileDevelopment(as(U.agent), U.agent, D.park);
    expect(d.allocation).toMatchObject({ failed: true, line: "Eșuată: Spațiul de fișiere nu a răspuns. (4 din 10)." });
    expect(d.unitOperation).toMatchObject({ title: "Ultima operație", line: "Retragere · 2 unități procesate, 0 eșuate." });
  });
});

describe("resincronizarea", () => {
  const item = (over: Row = {}) => ({ id: D.park, name: "Parcul Fictiv", align: { copies: 2, content: 1, texts: 1, images: 0 }, remove: 1, publish: [{ portalKey: "imobiliare", portalName: "Imobiliare.ro", units: 3 }], storiaRetried: 0, skipped: [], ...over });
  const result = (mode: "check" | "start", developments: Row[]) => ({ mode, developments, totals: { developments: developments.length, align: 2, remove: developments.length ? 1 : 0, publish: 3, storiaRetried: 0, skipped: 0 } });

  it("verificarea doar numără și arată ce este de făcut, cu avertismentul la ștergeri", async () => {
    mocks.resync.mockResolvedValue(result("check", [item()]));
    const view = DevelopmentResync.parse(await mobileDevelopmentsResync(as(U.agent), U.agent, "check", false));
    expect(mocks.resync).toHaveBeenCalledWith({ supabase: expect.anything(), userId: U.agent }, "check");
    expect(view).toMatchObject({ started: false, canStart: true, message: null, warning: "1 copie va fi ștearsă, fiindcă originalul ei a fost șters, și va fi retrasă de pe portaluri." });
    expect(view.rows).toEqual([{ id: D.park, name: "Parcul Fictiv", lines: [{ label: "Copii de aliniat", value: "2" }, { label: "Copii de șters", value: "1" }, { label: "Unități de publicat", value: "Imobiliare.ro: 3" }] }]);
    mocks.resync.mockResolvedValue(result("check", []));
    expect(await mobileDevelopmentsResync(as(U.agent), U.agent, "check", false)).toMatchObject({ canStart: false, message: RESYNC_UP_TO_DATE, rows: [], warning: null });
  });

  it("pornirea cere confirmare și cheamă nucleul site-ului o singură dată", async () => {
    expect(await failure(() => mobileDevelopmentsResync(as(U.agent), U.agent, "start", false))).toEqual({ status: 400, message: MOBILE_DEVELOPMENT_UNCONFIRMED });
    expect(mocks.resync).not.toHaveBeenCalled();
    mocks.resync.mockResolvedValue(result("start", [item()]));
    expect(await mobileDevelopmentsResync(as(U.agent), U.agent, "start", true)).toMatchObject({ started: true, message: RESYNC_STARTED, canStart: false, warning: null });
    expect(mocks.resync.mock.calls).toEqual([[expect.anything(), "start"]]);
    mocks.resync.mockRejectedValue(new Error("Resincronizarea ansamblurilor nu a putut fi pornită."));
    expect(await failure(() => mobileDevelopmentsResync(as(U.agent), U.agent, "start", true))).toEqual({ status: 409, message: "Resincronizarea ansamblurilor nu a putut fi pornită." });
  });
});

describe("agenție inactivă", () => {
  it("nicio operație nu citește și nu pornește nimic", async () => {
    mocks.active.mockRejectedValue(new Error("ORG_INACTIVE:suspended: Contul agenției este suspendat."));
    const db = as(U.agent);
    const calls: (() => Promise<unknown>)[] = [
      () => mobileDevelopments(db, U.agent, {}), () => mobileDevelopment(db, U.agent, D.park), () => mobileDevelopmentUnits(db, U.agent, D.park),
      () => mobileDevelopmentSave(db, U.agent, D.park, { name: "X" }), () => mobileDevelopmentPortals(db, U.agent, D.park, "https://site.test"),
      () => mobileDevelopmentPortalsSave(db, U.agent, D.park, [{ portalKey: "homezz", enabled: true }], true), () => mobileDevelopmentResume(db, U.agent, D.park, "imobiliare", true),
      () => mobileDevelopmentStoria(db, U.agent, D.park, false, false), () => mobileDevelopmentCandidates(db, U.agent, D.park, undefined),
      () => mobileDevelopmentAllocate(db, U.agent, D.park, [id(2000)], true), () => mobileDevelopmentsResync(db, U.agent, "start", true),
    ];
    for (const call of calls) expect(await failure(call)).toEqual({ status: 403, message: "Contul agenției este suspendat." });
    for (const mock of [mocks.selections, mocks.setSelections, mocks.resume, mocks.resync, mocks.storia, mocks.rpc]) expect(mock).not.toHaveBeenCalled();
    expect(mocks.tables["developments"]!.find((r) => r["id"] === D.park)!["name"]).toBe("Parcul Fictiv");
  });
});
