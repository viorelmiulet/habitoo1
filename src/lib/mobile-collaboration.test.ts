// MB6 — operațiile „Colaborare” ale aplicației de telefon. Agenții, anunțuri și clienți fictivi, bază de date
// simulată în memorie (filtrele primite chiar se evaluează), fără rețea, AI, portaluri sau emailuri.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({ active: vi.fn(), tables: {} as Record<string, Record<string, unknown>[]>, rpc: vi.fn(), seq: { n: 0 } }));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
// IP3: raportarea deschide un tichet; în teste tichetul este simulat, deci nu pleacă nimic către echipa Habitoo.
const ip3 = vi.hoisted(() => ({ ticket: vi.fn() }));
vi.mock("@/lib/support.server", () => ({ createTicketCore: ip3.ticket }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = { mine: id(900), partner: id(901), third: id(902), out: id(903), suspended: id(904) };
const U = { me: id(1), colleague: id(2), partnerAgent: id(3), partnerAdmin: id(4), thirdAgent: id(5), outAgent: id(6) };
const P = { flat: id(50), house: id(51), rent: id(52), copy: id(53), draft: id(54), deleted: id(55), mine: id(56), outFlat: id(57), suspendedFlat: id(58), thirdFlat: id(59), unticked: id(60) };
const CONTACT = { mine: id(200), partner: id(201) };
const LEAD = { open: id(210), won: id(211), partner: id(212) };

/** Un mic PostgREST în memorie: evaluează filtrele, ordinea, fereastra și numărătoarea. `see` ține locul RLS. */
function client(see: (table: string, row: Row) => boolean = () => true) {
  const cond = (text: string) => {
    const [column = "", op, ...rest] = text.split(".");
    const value = rest.join(".");
    if (op === "is" && value === "null") return (r: Row) => (r[column] ?? null) === null;
    if (op === "eq") return (r: Row) => String(r[column]) === value;
    if (op === "ilike") return (r: Row) => String(r[column] ?? "").toLowerCase().includes(value.replaceAll("%", "").toLowerCase());
    throw new Error(`filtru necunoscut în test: ${text}`);
  };
  const from = (table: string, extra: ((r: Row) => boolean)[] = []) => {
    const filters = [...extra];
    const sorts: [string, boolean][] = [];
    let window: [number, number] | null = null;
    let one = false;
    let written: Row[] | null = null;
    let patch: Row | null = null;
    const run = () => {
      const visible = (mocks.tables[table] ?? []).filter((r) => see(table, r));
      if (written) return { data: one ? written[0] : written, error: null, count: written.length };
      const all = visible.filter((r) => filters.every((f) => f(r)));
      if (patch) { for (const r of all) Object.assign(r, patch); return { data: null, error: null, count: all.length }; }
      for (const [column, asc] of [...sorts].reverse()) all.sort((a, b) => (a[column]! < b[column]! ? -1 : a[column]! > b[column]! ? 1 : 0) * (asc ? 1 : -1));
      const page = (window ? all.slice(window[0], window[1] + 1) : all).map((r) => {
        if (table !== "collaboration_imports") return r;
        const property = (mocks.tables["properties"] ?? []).find((p) => p["id"] === r["property_id"]);
        return { ...r, property: property && see("properties", property) ? property : null };
      }).filter((r) => table !== "collaboration_imports" || !inner || r["property"]);
      return { data: one ? (page[0] ?? null) : page, error: null, count: all.length };
    };
    let inner = false;
    const chain: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
      select: (columns?: string) => { if (columns?.includes("!inner")) inner = true; return chain; },
      order: (column: string, o?: { ascending?: boolean }) => { sorts.push([column, o?.ascending !== false]); return chain; },
      limit: (n: number) => { window = [0, n - 1]; return chain; },
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return chain; },
      neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return chain; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return chain; },
      is: (c: string, v: null) => { filters.push((r) => (r[c] ?? null) === v); return chain; },
      gte: (c: string, v: number) => { filters.push((r) => Number(r[c]) >= v); return chain; },
      lte: (c: string, v: number) => { filters.push((r) => Number(r[c]) <= v); return chain; },
      ilike: (c: string, v: string) => { filters.push(cond(`${c}.ilike.${v}`)); return chain; },
      not: (c: string, _op: string, v: string) => { const list = v.replace(/[()]/g, "").split(","); filters.push((r) => !list.includes(String(r[c]))); return chain; },
      or: (text: string) => { const any = text.split(",").map(cond); filters.push((r) => any.some((f) => f(r))); return chain; },
      maybeSingle: () => { one = true; return chain; },
      single: () => { one = true; return chain; },
      insert: (value: Row | Row[]) => {
        written = (Array.isArray(value) ? value : [value]).map((row) => ({ id: id(5000 + ++mocks.seq.n), status: "pending", created_at: new Date(Date.UTC(2026, 11, 28, 10, 0, mocks.seq.n)).toISOString(), updated_at: new Date(Date.UTC(2026, 11, 28, 10, 0, mocks.seq.n)).toISOString(), ...row }));
        (mocks.tables[table] ??= []).push(...written);
        return chain;
      },
      update: (value: Row) => { patch = value; return chain; },
    };
    return chain;
  };
  return {
    from: (table: string) => from(table),
    // Filtrul pe locuri al site-ului: aici, doar după localitate.
    rpc: (name: string, args: Record<string, unknown>) => {
      if (name === "search_properties_places") {
        const cities = (args["_choices"] as { city: string }[]).map((c) => c.city);
        return from("properties", [(r) => cities.includes(geographyKey(String(r["city"] ?? "")))]);
      }
      return mocks.rpc(name, args);
    },
    storage: { from: () => ({ createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://fisiere.test/${path}?semnat` })) }) }) },
  };
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: client() }));

import { CollaborationImportResult, CollaborationOfferDetail, CollaborationOfferPage, CollaborationOverview, CollaborationProposalDetail, CollaborationProposals, CollaborationStatus, Notification } from "./api-schemas/mobile";
import { COLLAB_BLOCKED, COLLAB_BLOCK_ADMIN_ONLY, COLLAB_CONTACT_FOREIGN, COLLAB_NOT_PARTICIPATING, COLLAB_OFFER_UNAVAILABLE, COLLAB_PROPOSAL_MISSING, COLLAB_REPORT_REASONS, COLLAB_REPORT_SENT } from "./collaboration";
import { COLLABORATION_IMPORT_FAILED_TEXT } from "./collaboration-import";
import { MOBILE_COLLAB_CLIENT_MISSING, MOBILE_COLLAB_IMPORT_UNCONFIRMED, MOBILE_COLLAB_OFFER_GONE } from "./mobile-collaboration";
import { mobileCollabBlock, mobileCollabReport, mobileCollabClients, mobileCollabImport, mobileCollabMessage, mobileCollabOffer, mobileCollabOffers, mobileCollabPropose, mobileCollabProposals, mobileCollabStatus, mobileCollabThread, mobileCollaboration } from "./mobile-collaboration.server";
import { geographyKey } from "./private-listing-geography";
import { notificationCollaboration, notificationOpens, notificationWebUrl } from "./mobile-inbox";

const orgOf: Record<string, string> = { [U.me]: ORG.mine, [U.colleague]: ORG.mine, [U.partnerAgent]: ORG.partner, [U.partnerAdmin]: ORG.partner, [U.thirdAgent]: ORG.third, [U.outAgent]: ORG.out };
/** Clientul agentului: vede doar rândurile agenției lui; un anunț, doar dacă îi este alocat. */
const as = (userId: string) => client((table, row) => {
  if (table === "contacts" || table === "leads" || table === "collaboration_imports") return row["organization_id"] === orgOf[userId];
  if (table === "properties") return row["organization_id"] === orgOf[userId] && row["assigned_to"] === userId;
  return true;
}) as never;

const property = (pid: string, org: string, over: Row = {}): Row => ({
  id: pid, organization_id: org, reference: `HB-${pid.slice(-2)}`, title: "Apartament fictiv", description: "Descriere fictivă.", property_type: "apartment",
  transaction_kind: "sale", status: "active", price: 100000, currency: "EUR", for_sale: true, for_rent: false, sale_price: 100000, rent_price: null, rooms: 2,
  bathrooms: 1, surface: 55, usable_surface: 50, land_surface: null, floor: 3, build_year: 2010, city: "Orașul Fictiv", county: "Județul Fictiv", district: "Zona Unu",
  features: [], utilities: [], collaboration: true, collaboration_visible: true, collab_commission_percent: 1.5, collab_terms: "Condiții fictive", created_at: "2026-12-01T10:00:00+00:00",
  updated_at: "2026-12-20T10:00:00.123456+00:00", deleted_at: null, development_id: null, cloned_from_property_id: null, assigned_to: U.partnerAgent,
  // Ce nu are voie să ajungă la altă agenție:
  owner_name: "Proprietar Fictiv", owner_phone: "0700 000 999", internal_notes: "Notă internă fictivă", address: "Strada Fictivă 7", ...over,
});

function seed() {
  mocks.seq.n = 0;
  for (const key of Object.keys(mocks.tables)) delete mocks.tables[key];
  Object.assign(mocks.tables, {
    profiles: Object.entries(orgOf).map(([uid, organization_id], i) => ({ id: uid, organization_id, full_name: `Agent Fictiv ${i + 1}` })),
    organizations: [
      { id: ORG.mine, name: "Agenția Mea", city: "Orașul Fictiv", status: "active", archived_at: null, collaboration_enabled: true, collab_default_commission_percent: null, logo_path: null },
      { id: ORG.partner, name: "Agenția Parteneră", city: "Orașul Fictiv", status: "active", archived_at: null, collaboration_enabled: true, collab_default_commission_percent: null, logo_path: "sigle/partener.png" },
      { id: ORG.third, name: "A Treia Agenție", city: null, status: "trial", archived_at: null, collaboration_enabled: true, collab_default_commission_percent: null, logo_path: null },
      { id: ORG.out, name: "Agenția Retrasă", city: null, status: "active", archived_at: null, collaboration_enabled: false, collab_default_commission_percent: null, logo_path: null },
      { id: ORG.suspended, name: "Agenția Suspendată", city: null, status: "suspended", archived_at: null, collaboration_enabled: true, collab_default_commission_percent: null, logo_path: null },
    ],
    user_roles: [{ user_id: U.partnerAdmin, organization_id: ORG.partner, role: "agency_admin" }],
    properties: [
      property(P.flat, ORG.partner, { title: "Apartament 2 camere fictiv", created_at: "2026-12-05T10:00:00+00:00" }),
      property(P.house, ORG.partner, { title: "Casă fictivă", property_type: "house", price: 250000, rooms: 5, surface: 180, city: "Alt Oraș", district: null, collab_commission_percent: 2, created_at: "2026-12-04T10:00:00+00:00" }),
      property(P.rent, ORG.third, { title: "Garsonieră de închiriat", property_type: "studio", transaction_kind: "rent", for_sale: false, for_rent: true, price: 300, rooms: 1, surface: 30, collab_commission_percent: null, assigned_to: U.thirdAgent, created_at: "2026-12-03T10:00:00+00:00" }),
      property(P.copy, ORG.partner, { title: "Copie din ansamblu", development_id: id(700), cloned_from_property_id: P.flat }),
      property(P.draft, ORG.partner, { title: "Ciornă", status: "draft" }),
      property(P.deleted, ORG.partner, { title: "Șters", deleted_at: "2026-12-10T10:00:00+00:00" }),
      property(P.unticked, ORG.partner, { title: "Fără bifă", collaboration: false }),
      property(P.mine, ORG.mine, { title: "Anunțul meu", assigned_to: U.me }),
      property(P.outFlat, ORG.out, { title: "Oferta agenției retrase" }),
      property(P.suspendedFlat, ORG.suspended, { title: "Oferta agenției suspendate" }),
      property(P.thirdFlat, ORG.third, { title: "Apartament al treilea", assigned_to: U.thirdAgent, created_at: "2026-12-02T10:00:00+00:00" }),
    ],
    property_images: [
      { property_id: P.flat, storage_path: "poze/a.jpg", position: 1, is_primary: false, is_confidential: false, include_in_publish: true },
      { property_id: P.flat, storage_path: "poze/coperta.jpg", position: 2, is_primary: true, is_confidential: false, include_in_publish: true },
      { property_id: P.flat, storage_path: "poze/confidential.jpg", position: 3, is_primary: false, is_confidential: true, include_in_publish: true },
      { property_id: P.flat, storage_path: "poze/nepublicata.jpg", position: 4, is_primary: false, is_confidential: false, include_in_publish: false },
    ],
    contacts: [
      { id: CONTACT.mine, organization_id: ORG.mine, first_name: "Ana", last_name: "Exemplu", phone: "0700 000 001" },
      { id: CONTACT.partner, organization_id: ORG.partner, first_name: "Dan", last_name: "Străin", phone: "0700 000 002" },
    ],
    leads: [
      { id: LEAD.open, organization_id: ORG.mine, name: "Mihai Fictiv", stage: "new", deleted_at: null, created_at: "2026-12-20T10:00:00+00:00" },
      { id: LEAD.won, organization_id: ORG.mine, name: "Lead Câștigat", stage: "won", deleted_at: null, created_at: "2026-12-19T10:00:00+00:00" },
      { id: LEAD.partner, organization_id: ORG.partner, name: "Lead Străin", stage: "new", deleted_at: null, created_at: "2026-12-18T10:00:00+00:00" },
    ],
    collaboration_proposals: [], collaboration_messages: [], collaboration_imports: [], notifications: [], audit_logs: [],
  });
}

const refused = async (run: Promise<unknown>) => run.then(() => { throw new Error("cererea a trecut, deși trebuia refuzată"); }, (e: { status?: number; message?: string }) => ({ status: e.status, message: e.message }));
const titles = (page: { offers: { title: string }[] }) => page.offers.map((o) => o.title);
const notes = () => (mocks.tables["notifications"] ?? []) as { user_id: string; type: string; link: string; organization_id: string; body: string }[];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.active.mockResolvedValue(undefined);
  seed();
});

describe("MB6 — lista și filtrele ofertelor", () => {
  it("arată doar ofertele altor agenții participante și active, fără copii, ciorne, șterse sau nebifate", async () => {
    const page = CollaborationOfferPage.parse(await mobileCollabOffers(as(U.me), U.me, {}));
    expect(titles(page)).toEqual(["Apartament 2 camere fictiv", "Casă fictivă", "Garsonieră de închiriat", "Apartament al treilea"]);
    expect(page).toMatchObject({ total: 4, nextOffset: null });
    expect(page.offers[0]).toEqual({
      id: P.flat, title: "Apartament 2 camere fictiv", price: 100000, currency: "EUR", typeLabel: "Apartament", transactionLabel: "Vânzare", rooms: 2, surface: 55,
      place: "Zona Unu, Orașul Fictiv, Județul Fictiv", commissionPercent: 1.5, agencyName: "Agenția Parteneră", agencyLogoUrl: "https://fisiere.test/sigle/partener.png?semnat",
      photoUrl: "https://fisiere.test/poze/coperta.jpg?semnat", imported: false, myProposals: 0,
    });
  });

  it("CD1: aplicația instalată primește lista fără duplicate, fără actualizare; oferta ascunsă se deschide din link", async () => {
    const duplicate = id(7777);
    mocks.tables["properties"]!.push(property(duplicate, ORG.partner, { title: "Duplicat fictiv", collaboration_visible: false }));
    const page = CollaborationOfferPage.parse(await mobileCollabOffers(as(U.me), U.me, {}));
    expect(titles(page)).not.toContain("Duplicat fictiv");
    expect(page.total).toBe(4);
    // Același răspuns și aceeași formă ca înainte: nimic nou de înțeles pentru aplicația veche.
    expect(Object.keys(page.offers[0]!).sort()).toEqual(Object.keys(CollaborationOfferPage.shape.offers.element.shape).sort());
    expect(CollaborationOfferDetail.parse(await mobileCollabOffer(as(U.me), U.me, duplicate)).title).toBe("Duplicat fictiv");
  });

  it("nimic din ce site-ul nu arată nu ajunge pe telefon: fără proprietar, telefon, note, adresă sau agent", async () => {
    const all = JSON.stringify([await mobileCollabOffers(as(U.me), U.me, {}), await mobileCollabOffer(as(U.me), U.me, P.flat)]);
    for (const secret of ["Proprietar Fictiv", "0700 000 999", "Notă internă", "Strada Fictivă", U.partnerAgent, "confidential.jpg", "nepublicata.jpg", ORG.partner]) expect(all).not.toContain(secret);
    expect(Object.keys((await mobileCollabOffers(as(U.me), U.me, {})).offers[0]!).sort()).toEqual(Object.keys(CollaborationOfferPage.shape.offers.element.shape).sort());
  });

  it("filtrele sunt cele de pe site: tranzacție, tip, preț, camere, suprafață, agenție, text, loc și sortare", async () => {
    const list = async (filters: Parameters<typeof mobileCollabOffers>[2]) => titles(await mobileCollabOffers(as(U.me), U.me, filters));
    expect(await list({ transaction: "rent" })).toEqual(["Garsonieră de închiriat"]);
    expect(await list({ propertyType: "house" })).toEqual(["Casă fictivă"]);
    expect(await list({ priceMin: 150000 })).toEqual(["Casă fictivă"]);
    expect(await list({ priceMax: 1000 })).toEqual(["Garsonieră de închiriat"]);
    expect(await list({ roomsMin: 3, surfaceMin: 100 })).toEqual(["Casă fictivă"]);
    expect(await list({ agencyId: ORG.third })).toEqual(["Garsonieră de închiriat", "Apartament al treilea"]);
    expect(await list({ q: "casă" })).toEqual(["Casă fictivă"]);
    expect(await list({ sort: "price-asc" })).toEqual(["Garsonieră de închiriat", "Apartament 2 camere fictiv", "Apartament al treilea", "Casă fictivă"]);
    const overview = CollaborationOverview.parse(await mobileCollaboration(U.me));
    const place = overview.places.find((p) => p.label.startsWith("Alt Oraș"))!;
    expect(await list({ places: [place.value] })).toEqual(["Casă fictivă"]);
    // O agenție care nu e parteneră eligibilă nu întoarce nimic, nici cerută direct.
    expect(await list({ agencyId: ORG.out })).toEqual([]);
    expect(await list({ agencyId: ORG.mine })).toEqual([]);
  });

  it("un loc stricat este refuzat, nu ignorat", async () => {
    expect(await refused(mobileCollabOffers(as(U.me), U.me, { places: ["{nu e loc"] }))).toMatchObject({ status: 400 });
  });

  it("paginile sunt de 24, ca pe site, iar lista spune de unde continuă", async () => {
    for (let n = 0; n < 30; n++) mocks.tables["properties"]!.push(property(id(1000 + n), ORG.partner, { title: `Ofertă ${n}`, created_at: "2026-11-01T10:00:00+00:00" }));
    const first = await mobileCollabOffers(as(U.me), U.me, {});
    expect(first).toMatchObject({ total: 34, nextOffset: 24 });
    expect(first.offers).toHaveLength(24);
    const second = await mobileCollabOffers(as(U.me), U.me, { offset: 24 });
    expect(second.offers).toHaveLength(10);
    expect(second.nextOffset).toBeNull();
    expect(new Set([...first.offers, ...second.offers].map((o) => o.id)).size).toBe(34);
  });

  it("prezentarea: tipuri, agenții și locuri doar din ofertele vizibile", async () => {
    const overview = CollaborationOverview.parse(await mobileCollaboration(U.me));
    expect(overview).toMatchObject({ participating: true, notice: null });
    expect(overview.agencies).toEqual([{ id: ORG.third, name: "A Treia Agenție" }, { id: ORG.partner, name: "Agenția Parteneră" }]);
    expect(overview.types).toEqual([{ value: "apartment", label: "Apartament" }, { value: "house", label: "Casă / Vilă" }, { value: "studio", label: "Garsonieră" }]);
    expect(overview.sorts.map((s) => s.value)).toEqual(["newest", "price-asc", "price-desc", "commission-desc"]);
  });

  it("agenția care nu participă: explicația de pe site, fără oferte, dar propunerile rămân", async () => {
    const overview = CollaborationOverview.parse(await mobileCollaboration(U.outAgent));
    expect(overview).toMatchObject({ participating: false, agencies: [], places: [], types: [] });
    expect(overview.notice?.title).toBe("Agenția ta nu participă la Colaborare Habitoo");
    expect(await refused(mobileCollabOffers(as(U.outAgent), U.outAgent, {}))).toEqual({ status: 409, message: COLLAB_NOT_PARTICIPATING });
    expect(await refused(mobileCollabOffer(as(U.outAgent), U.outAgent, P.flat))).toEqual({ status: 409, message: COLLAB_NOT_PARTICIPATING });
    expect(await mobileCollabProposals(U.outAgent)).toEqual({ outgoing: [], incoming: [], incomingPending: 0 });
  });
});

describe("MB6 — fișa ofertei", () => {
  it("are rândurile de pe site: poze publicabile cu coperta prima, date, comision, condiții, agenție", async () => {
    const offer = CollaborationOfferDetail.parse(await mobileCollabOffer(as(U.me), U.me, P.flat));
    expect(offer).toEqual({
      id: P.flat, title: "Apartament 2 camere fictiv", price: 100000, currency: "EUR", typeLabel: "Apartament", transactionLabel: "Vânzare", rooms: 2, surface: 55,
      place: "Zona Unu, Orașul Fictiv, Județul Fictiv", commissionPercent: 1.5, agencyName: "Agenția Parteneră",
      images: ["https://fisiere.test/poze/coperta.jpg?semnat", "https://fisiere.test/poze/a.jpg?semnat"],
      bathrooms: 1, floor: 3, buildYear: 2010, reference: "HB-50", terms: "Condiții fictive", description: "Descriere fictivă.", imported: null,
    });
  });

  it.each([["anunțul propriu", P.mine], ["copia din ansamblu", P.copy], ["ciorna", P.draft], ["anunțul șters", P.deleted], ["agenția retrasă", P.outFlat], ["agenția suspendată", P.suspendedFlat], ["anunțul nebifat", P.unticked]])("%s nu are fișă de ofertă", async (_name, pid) => {
    expect(await refused(mobileCollabOffer(as(U.me), U.me, pid))).toEqual({ status: 404, message: MOBILE_COLLAB_OFFER_GONE });
  });
});

describe("MB6 — propunere, discuție și stare, din ambele părți", () => {
  const propose = () => mobileCollabPropose(as(U.me), U.me, { offerId: P.flat, kind: "contact", clientId: CONTACT.mine, message: "  Clientul poate vizita sâmbătă.  " });

  it("clienții de ales: contactele și lead-urile deschise ale agenției mele, cu căutare", async () => {
    expect((await mobileCollabClients(as(U.me), U.me, undefined)).clients).toEqual([
      { kind: "contact", id: CONTACT.mine, label: "Ana Exemplu" },
      { kind: "lead", id: LEAD.open, label: "Mihai Fictiv" },
    ]);
    expect((await mobileCollabClients(as(U.me), U.me, "mih")).clients).toEqual([{ kind: "lead", id: LEAD.open, label: "Mihai Fictiv" }]);
  });

  it("propunerea se creează cu numele citit de server și anunță agenția care deține anunțul", async () => {
    const { id: pid } = await propose();
    const row = mocks.tables["collaboration_proposals"]![0]!;
    expect(row).toMatchObject({ id: pid, property_id: P.flat, owner_organization_id: ORG.partner, requester_organization_id: ORG.mine, requester_user_id: U.me, contact_id: CONTACT.mine, lead_id: null, client_label: "Ana Exemplu", message: "Clientul poate vizita sâmbătă." });
    expect(notes().map((n) => n.user_id).sort()).toEqual([U.partnerAgent, U.partnerAdmin].sort());
    expect(notes()[0]).toMatchObject({ type: "collaboration_proposal", organization_id: ORG.partner, link: `/app/collaboration?propunere=${pid}` });

    const mine = CollaborationProposals.parse(await mobileCollabProposals(U.me));
    expect(mine.incoming).toEqual([]);
    expect(mine.outgoing).toHaveLength(1);
    expect(mine.outgoing[0]).toMatchObject({ id: pid, direction: "outgoing", status: "pending", statusLabel: "În așteptare", statusTone: "info", clientLabel: "Ana Exemplu", ownerAgencyName: "Agenția Parteneră", requesterAgencyName: "Agenția Mea", commissionPercent: 1.5, messageCount: 0 });
    const theirs = await mobileCollabProposals(U.partnerAgent);
    expect(theirs).toMatchObject({ outgoing: [], incomingPending: 1 });
    expect(theirs.incoming[0]).toMatchObject({ id: pid, direction: "incoming" });
    // Agenția sursă primește numele clientului, nu legătura cu contactul și nici telefonul lui.
    const seen = JSON.stringify([theirs, await mobileCollabThread(U.partnerAgent, pid)]);
    expect(seen).not.toContain(CONTACT.mine);
    expect(seen).not.toContain("0700 000 001");
    expect((await mobileCollabOffers(as(U.me), U.me, {})).offers.find((o) => o.id === P.flat)?.myProposals).toBe(1);
  });

  it("lead ca client; un lead închis, un client al altei agenții sau unul inexistent nu se pot propune", async () => {
    await mobileCollabPropose(as(U.me), U.me, { offerId: P.flat, kind: "lead", clientId: LEAD.open });
    expect(mocks.tables["collaboration_proposals"]![0]).toMatchObject({ lead_id: LEAD.open, contact_id: null, client_label: "Mihai Fictiv", message: null });
    expect(await refused(mobileCollabPropose(as(U.me), U.me, { offerId: P.flat, kind: "contact", clientId: CONTACT.partner }))).toEqual({ status: 400, message: MOBILE_COLLAB_CLIENT_MISSING });
    expect(await refused(mobileCollabPropose(as(U.me), U.me, { offerId: P.flat, kind: "lead", clientId: LEAD.partner }))).toEqual({ status: 400, message: MOBILE_COLLAB_CLIENT_MISSING });
    // Chiar dacă agentul ar vedea contactul altei agenții, regula site-ului îl refuză.
    expect(await refused(mobileCollabPropose(client() as never, U.me, { offerId: P.flat, kind: "contact", clientId: CONTACT.partner }))).toEqual({ status: 400, message: COLLAB_CONTACT_FOREIGN });
    expect(mocks.tables["collaboration_proposals"]).toHaveLength(1);
  });

  it.each([["anunțul propriu", P.mine], ["copia din ansamblu", P.copy], ["ciorna", P.draft], ["agenția retrasă", P.outFlat]])("pe %s nu se poate propune", async (_name, pid) => {
    expect(await refused(mobileCollabPropose(as(U.me), U.me, { offerId: pid, kind: "contact", clientId: CONTACT.mine }))).toEqual({ status: 409, message: COLLAB_OFFER_UNAVAILABLE });
    expect(mocks.tables["collaboration_proposals"]).toHaveLength(0);
    expect(notes()).toHaveLength(0);
  });

  it("mesaje din ambele părți: discuția la zi, „mine” pe cel propriu, notificare doar celeilalte părți", async () => {
    const { id: pid } = await propose();
    mocks.tables["notifications"]!.length = 0;
    const sent = CollaborationProposalDetail.parse(await mobileCollabMessage(U.partnerAgent, pid, "  Putem sâmbătă la 11.  "));
    expect(sent.messages).toEqual([expect.objectContaining({ body: "Putem sâmbătă la 11.", mine: true, agencyName: "Agenția Parteneră" })]);
    expect(notes()).toEqual([expect.objectContaining({ user_id: U.me, type: "collaboration_message", organization_id: ORG.mine, link: `/app/collaboration?propunere=${pid}` })]);
    mocks.tables["notifications"]!.length = 0;
    const reply = await mobileCollabMessage(U.me, pid, "Perfect, confirm.");
    expect(reply.messages.map((m) => [m.body, m.mine])).toEqual([["Putem sâmbătă la 11.", false], ["Perfect, confirm.", true]]);
    expect(reply.messageCount).toBe(2);
    expect(notes().map((n) => n.user_id)).toEqual([U.partnerAdmin]);
  });

  it("acceptare de către agenția care deține anunțul și refuz de către cea care a propus", async () => {
    const { id: pid } = await propose();
    mocks.tables["notifications"]!.length = 0;
    const accepted = CollaborationProposalDetail.parse(await mobileCollabStatus(U.partnerAgent, pid, "accepted"));
    expect(accepted).toMatchObject({ status: "accepted", statusLabel: "Acceptată", statusTone: "success", canChangeStatus: true });
    expect(accepted.statuses.map((s) => s.value)).toEqual(["pending", "accepted", "viewing", "declined", "closed"]);
    expect(notes()).toEqual([expect.objectContaining({ user_id: U.me, type: "collaboration_status", body: "Propunerea este acum: Acceptată.", link: `/app/collaboration?propunere=${pid}` })]);
    mocks.tables["notifications"]!.length = 0;
    const declined = await mobileCollabStatus(U.me, pid, "declined");
    expect(declined).toMatchObject({ status: "declined", statusLabel: "Refuzată", statusTone: "danger" });
    expect(notes().map((n) => n.user_id)).toEqual([U.partnerAdmin]);
    expect((await mobileCollabProposals(U.partnerAgent)).incomingPending).toBe(0);
    expect(CollaborationStatus.safeParse("sters").success).toBe(false);
  });

  it("a treia agenție nu vede propunerea și nu poate scrie sau schimba nimic în ea", async () => {
    const { id: pid } = await propose();
    expect(await mobileCollabProposals(U.thirdAgent)).toEqual({ outgoing: [], incoming: [], incomingPending: 0 });
    for (const attempt of [mobileCollabThread(U.thirdAgent, pid), mobileCollabMessage(U.thirdAgent, pid, "Bună"), mobileCollabStatus(U.thirdAgent, pid, "closed")]) {
      expect(await refused(attempt)).toEqual({ status: 404, message: COLLAB_PROPOSAL_MISSING });
    }
    expect(mocks.tables["collaboration_messages"]).toHaveLength(0);
    expect(mocks.tables["collaboration_proposals"]![0]).toMatchObject({ status: "pending" });
  });
});

describe("MB6 — agenție inactivă", () => {
  it("nicio operație nu citește și nu scrie nimic", async () => {
    mocks.active.mockImplementation(async () => { throw new Error("ORG_INACTIVE: Contul agenției este suspendat."); });
    const db = as(U.me);
    const attempts = [
      () => mobileCollaboration(U.me), () => mobileCollabOffers(db, U.me, {}), () => mobileCollabOffer(db, U.me, P.flat), () => mobileCollabImport(db, U.me, P.flat, true), () => mobileCollabClients(db, U.me, undefined),
      () => mobileCollabProposals(U.me), () => mobileCollabPropose(db, U.me, { offerId: P.flat, kind: "contact", clientId: CONTACT.mine }), () => mobileCollabThread(U.me, id(1)), () => mobileCollabMessage(U.me, id(1), "Bună"), () => mobileCollabStatus(U.me, id(1), "closed"),
    ];
    for (const [n, attempt] of attempts.entries()) expect([n, await refused(attempt())]).toEqual([n, { status: 403, message: "Contul agenției este suspendat." }]);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.tables["collaboration_proposals"]).toHaveLength(0);
  });
});

describe("MB6 — import în portofoliu", () => {
  /** Regula bazei de date, simulată: un singur import activ al ofertei pe agenție. */
  const importRule = (userId: string) => (_name: string, args: Record<string, unknown>) => {
    const offer = args["_property_id"] as string;
    const org = orgOf[userId]!;
    const existing = mocks.tables["collaboration_imports"]!.find((i) => i["source_property_id"] === offer && i["organization_id"] === org);
    const person = (uid: unknown) => (mocks.tables["profiles"]!.find((p) => p["id"] === uid)?.["full_name"] as string) ?? "Un coleg";
    if (existing) return Promise.resolve({ data: { created: false, propertyId: existing["property_id"], reference: "HB-9001", importedByName: person(existing["imported_by"]), importedByMe: existing["imported_by"] === userId, importedAt: existing["imported_at"], photos: 0 }, error: null });
    const propertyId = id(9001 + mocks.tables["collaboration_imports"]!.length);
    mocks.tables["properties"]!.push(property(propertyId, org, { reference: "HB-9001", assigned_to: userId, collaboration: false }));
    mocks.tables["collaboration_imports"]!.push({ source_property_id: offer, property_id: propertyId, organization_id: org, imported_by: userId, imported_at: "2026-12-28T10:30:00.654321+00:00" });
    return Promise.resolve({ data: { created: true, propertyId, reference: "HB-9001", importedByName: person(userId), importedByMe: true, importedAt: "2026-12-28T10:30:00.654321+00:00", photos: 2 }, error: null });
  };
  const mineCount = () => mocks.tables["properties"]!.filter((p) => p["organization_id"] === ORG.mine).length;

  it("fără confirmare nu se cheamă importul", async () => {
    expect(await refused(mobileCollabImport(as(U.me), U.me, P.flat, false))).toEqual({ status: 400, message: MOBILE_COLLAB_IMPORT_UNCONFIRMED });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("reușit: anunțul nou se poate deschide, iar lista și fișa îl arată importat", async () => {
    mocks.rpc.mockImplementation(importRule(U.me));
    const result = CollaborationImportResult.parse(await mobileCollabImport(as(U.me), U.me, P.flat, true));
    expect(mocks.rpc).toHaveBeenCalledWith("import_collaboration_offer", { _property_id: P.flat });
    expect(result).toEqual({ created: true, propertyId: id(9001), reference: "HB-9001", importedByName: "Agent Fictiv 1", importedByMe: true, importedAt: "2026-12-28T10:30:00.654Z", canOpen: true, photos: 2 });
    expect((await mobileCollabOffers(as(U.me), U.me, {})).offers.find((o) => o.id === P.flat)?.imported).toBe(true);
    expect((await mobileCollabOffer(as(U.me), U.me, P.flat)).imported).toEqual({ propertyId: id(9001), reference: "HB-9001", importedByName: "Agent Fictiv 1", importedByMe: true, importedAt: "2026-12-28T10:30:00.654Z", canOpen: true });
    // Anunțul importat este al agenției mele, deci nu apare ca ofertă.
    expect(titles(await mobileCollabOffers(as(U.me), U.me, {}))).toHaveLength(4);
  });

  it("repetat: a doua apăsare și colegul primesc importul existent, fără al doilea anunț", async () => {
    mocks.rpc.mockImplementation(importRule(U.me));
    const first = await mobileCollabImport(as(U.me), U.me, P.flat, true);
    const before = mineCount();
    const again = await mobileCollabImport(as(U.me), U.me, P.flat, true);
    expect(again).toMatchObject({ created: false, propertyId: first.propertyId, importedByMe: true, canOpen: true });
    mocks.rpc.mockImplementation(importRule(U.colleague));
    const colleague = await mobileCollabImport(as(U.colleague), U.colleague, P.flat, true);
    expect(colleague).toMatchObject({ created: false, propertyId: first.propertyId, importedByMe: false, importedByName: "Agent Fictiv 1", canOpen: false });
    expect(mineCount()).toBe(before);
    // Colegul află că oferta e importată, dar anunțul nu e în portofoliul pe care îl vede.
    expect((await mobileCollabOffer(as(U.colleague), U.colleague, P.flat)).imported).toMatchObject({ importedByMe: false, importedByName: "Agent Fictiv 1", canOpen: false });
  });

  it("refuzat: propoziția regulii ajunge la agent; o eroare neașteptată rămâne în spatele textului general", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "Oferta nu mai este disponibilă în Colaborare." } });
    expect(await refused(mobileCollabImport(as(U.me), U.me, P.copy, true))).toEqual({ status: 409, message: "Oferta nu mai este disponibilă în Colaborare." });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "relation \"properties\" deadlock detected" } });
    expect(await refused(mobileCollabImport(as(U.me), U.me, P.flat, true))).toEqual({ status: 409, message: COLLABORATION_IMPORT_FAILED_TEXT });
    quiet.mockRestore();
    expect(mineCount()).toBe(1);
  });
});

describe("MB6 — notificările de colaborare", () => {
  it("cele noi poartă propunerea; cele vechi deschid doar lista; restul rămân cum erau", () => {
    const pid = id(77);
    expect(notificationCollaboration(`/app/collaboration?propunere=${pid}`)).toEqual({ proposalId: pid });
    expect(notificationCollaboration("/app/collaboration")).toEqual({ proposalId: null });
    expect(notificationCollaboration("/app/collaboration?propunere=altceva")).toEqual({ proposalId: null });
    expect(notificationCollaboration("/app/leads")).toBeNull();
    expect(notificationCollaboration("https://alt-site.test/app/collaboration")).toBeNull();
    // Un build instalat primește exact ce primea: fără ecran pe telefon, cu adresa de pe site.
    expect(notificationOpens(`/app/collaboration?propunere=${pid}`)).toBeNull();
    expect(notificationWebUrl("https://crm.test", `/app/collaboration?propunere=${pid}`)).toBe(`https://crm.test/app/collaboration?propunere=${pid}`);
    const base = { id: id(1), kind: "other", title: "Mesaj nou pe o colaborare", body: null, createdAt: "2026-12-28T10:00:00.000Z", read: false, opens: null, webUrl: "https://crm.test/app/collaboration" };
    expect(Notification.parse(base).collaboration).toBeUndefined();
    expect(Notification.parse({ ...base, collaboration: { proposalId: pid } }).collaboration).toEqual({ proposalId: pid });
  });
});

describe("IP3 — raportare și blocare între agenții", () => {
  const propose = () => mobileCollabPropose(as(U.me), U.me, { offerId: P.flat, kind: "contact", clientId: CONTACT.mine, message: "Clientul poate vizita sâmbătă." });
  const block = (blocker: string, blocked: string) => (mocks.tables["collaboration_blocks"] ??= []).push({ id: id(8000 + mocks.tables["collaboration_blocks"]!.length), blocker_organization_id: blocker, blocked_organization_id: blocked, removed_at: null });
  /** Ține locul regulii din baza de date (verificată separat pe migrare): numai administratorul agenției schimbă blocarea. */
  const blockRule = (userId: string) => {
    mocks.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
      if (name !== "collaboration_block_set") throw new Error(`rpc neașteptat: ${name}`);
      const org = orgOf[userId]!;
      if (!(mocks.tables["user_roles"] ?? []).some((r) => r["user_id"] === userId && r["organization_id"] === org && r["role"] === "agency_admin")) return { data: null, error: { code: "42501", message: "refuz" } };
      const proposal = (mocks.tables["collaboration_proposals"] ?? []).find((p) => p["id"] === args["_proposal_id"])!;
      const other = String(proposal["owner_organization_id"] === org ? proposal["requester_organization_id"] : proposal["owner_organization_id"]);
      const rows = (mocks.tables["collaboration_blocks"] ??= []);
      const active = rows.find((b) => b["blocker_organization_id"] === org && b["blocked_organization_id"] === other && b["removed_at"] === null);
      if (args["_blocked"] && !active) block(org, other);
      if (!args["_blocked"] && active) active["removed_at"] = "2026-12-31T08:00:00+00:00";
      return { data: { changed: true }, error: null };
    });
  };

  it("ecranul propunerii primește meniul: toți pot raporta, numai administratorul agenției poate bloca", async () => {
    const { id: pid } = await propose();
    const agent = CollaborationProposalDetail.parse(await mobileCollabThread(U.me, pid));
    expect(agent.moderation).toMatchObject({ blocked: false, blockedByMyAgency: false, canBlock: false, canUnblock: false, agencyName: "Agenția Parteneră", notice: null, detailsMax: 1000 });
    expect(agent.moderation?.reasons).toEqual(COLLAB_REPORT_REASONS.map(({ value, label }) => ({ value, label })));
    const admin = await mobileCollabThread(U.partnerAdmin, pid);
    expect(admin.moderation).toMatchObject({ canBlock: true, canUnblock: false, agencyName: "Agenția Mea" });
    // Agentul agenției partenere nu este administrator.
    expect((await mobileCollabThread(U.partnerAgent, pid)).moderation).toMatchObject({ canBlock: false, canUnblock: false });
  });

  it("blocarea o face numai administratorul; agentul primește propoziția, nu o eroare", async () => {
    const { id: pid } = await propose();
    blockRule(U.me);
    expect(await refused(mobileCollabBlock(as(U.me), U.me, pid, true))).toEqual({ status: 403, message: COLLAB_BLOCK_ADMIN_ONLY });
    expect(mocks.tables["collaboration_blocks"] ?? []).toHaveLength(0);

    blockRule(U.partnerAdmin);
    const blocked = CollaborationProposalDetail.parse(await mobileCollabBlock(as(U.partnerAdmin), U.partnerAdmin, pid, true));
    expect(mocks.rpc).toHaveBeenLastCalledWith("collaboration_block_set", { _proposal_id: pid, _blocked: true });
    expect(blocked.moderation).toMatchObject({ blocked: true, blockedByMyAgency: true, canBlock: false, canUnblock: true });
    expect(blocked.moderation?.notice).toContain("Agenția ta a blocat Agenția Mea");
    // Istoricul rămâne: propunerea și mesajul ei se citesc mai departe.
    expect(blocked).toMatchObject({ id: pid, message: "Clientul poate vizita sâmbătă.", clientLabel: "Ana Exemplu" });

    const unblocked = await mobileCollabBlock(as(U.partnerAdmin), U.partnerAdmin, pid, false);
    expect(unblocked.moderation).toMatchObject({ blocked: false, canBlock: true, canUnblock: false, notice: null });
  });

  it("a treia agenție nu poate bloca printr-o propunere care nu este a ei", async () => {
    const { id: pid } = await propose();
    mocks.tables["user_roles"]!.push({ user_id: U.thirdAgent, organization_id: ORG.third, role: "agency_admin" });
    blockRule(U.thirdAgent);
    expect(await refused(mobileCollabBlock(as(U.thirdAgent), U.thirdAgent, pid, true))).toEqual({ status: 404, message: COLLAB_PROPOSAL_MISSING });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("blocarea ascunde ofertele în ambele sensuri și lasă celelalte agenții neatinse", async () => {
    mocks.tables["properties"]!.find((p) => p["id"] === P.mine)!["collaboration"] = true;
    expect(titles(await mobileCollabOffers(as(U.partnerAgent), U.partnerAgent, {}))).toContain("Anunțul meu");
    block(ORG.partner, ORG.mine);

    expect(titles(await mobileCollabOffers(as(U.me), U.me, {}))).toEqual(["Garsonieră de închiriat", "Apartament al treilea"]);
    expect(titles(await mobileCollabOffers(as(U.partnerAgent), U.partnerAgent, {}))).not.toContain("Anunțul meu");
    expect(await refused(mobileCollabOffer(as(U.me), U.me, P.flat))).toEqual({ status: 404, message: MOBILE_COLLAB_OFFER_GONE });
    expect(await refused(mobileCollabOffer(as(U.partnerAgent), U.partnerAgent, P.mine))).toEqual({ status: 404, message: MOBILE_COLLAB_OFFER_GONE });
    // Nici în filtre nu mai apare agenția blocată.
    expect((await mobileCollaboration(U.me)).agencies.map((a) => a.name)).toEqual(["A Treia Agenție"]);
    // A treia agenție le vede pe amândouă, ca înainte.
    expect(titles(await mobileCollabOffers(as(U.thirdAgent), U.thirdAgent, {}))).toEqual(expect.arrayContaining(["Apartament 2 camere fictiv", "Anunțul meu"]));
  });

  it("blocarea oprește propunerile și mesajele noi în ambele sensuri, cu un mesaj clar și pentru aplicația deja instalată", async () => {
    const { id: pid } = await propose();
    await mobileCollabMessage(U.partnerAgent, pid, "Putem sâmbătă la 11.");
    mocks.tables["properties"]!.find((p) => p["id"] === P.mine)!["collaboration"] = true;
    mocks.tables["contacts"]!.push({ id: id(202), organization_id: ORG.partner, first_name: "Client", last_name: "Partener" });
    mocks.tables["notifications"]!.length = 0;
    block(ORG.partner, ORG.mine);

    // Aplicația instalată cheamă aceleași operații ca înainte și primește 409 cu propoziția, nu 500.
    for (const attempt of [
      () => mobileCollabMessage(U.me, pid, "Mai sunteți disponibili?"),
      () => mobileCollabMessage(U.partnerAgent, pid, "Revin eu."),
      () => mobileCollabPropose(as(U.me), U.me, { offerId: P.house, kind: "contact", clientId: CONTACT.mine }),
      () => mobileCollabPropose(as(U.partnerAgent), U.partnerAgent, { offerId: P.mine, kind: "contact", clientId: id(202) }),
    ]) {
      expect(await refused(attempt())).toEqual({ status: 409, message: COLLAB_BLOCKED });
    }
    expect(mocks.tables["collaboration_proposals"]).toHaveLength(1);
    expect(mocks.tables["collaboration_messages"]).toHaveLength(1);
    expect(notes()).toHaveLength(0);

    // Istoricul rămâne vizibil ambelor agenții; agenția blocată nu află cine a blocat.
    const mine = CollaborationProposalDetail.parse(await mobileCollabThread(U.me, pid));
    expect(mine.messages.map((m) => m.body)).toEqual(["Putem sâmbătă la 11."]);
    expect(mine.moderation).toMatchObject({ blocked: true, blockedByMyAgency: false, canBlock: false, canUnblock: false });
    expect(mine.moderation?.notice).toBe("Colaborarea cu această agenție este oprită. Nu se pot trimite propuneri sau mesaje noi. Istoricul rămâne vizibil.");
    expect(mine.moderation?.notice).not.toContain("Agenția Parteneră");
    expect((await mobileCollabProposals(U.me)).outgoing).toHaveLength(1);
    expect((await mobileCollabProposals(U.partnerAgent)).incoming).toHaveLength(1);

    // Cu a treia agenție se lucrează ca înainte.
    await mobileCollabPropose(as(U.me), U.me, { offerId: P.thirdFlat, kind: "contact", clientId: CONTACT.mine });
    expect(mocks.tables["collaboration_proposals"]).toHaveLength(2);
  });

  it("după deblocare, mesajele și ofertele revin", async () => {
    const { id: pid } = await propose();
    block(ORG.partner, ORG.mine);
    expect(await refused(mobileCollabMessage(U.me, pid, "Bună ziua"))).toEqual({ status: 409, message: COLLAB_BLOCKED });
    mocks.tables["collaboration_blocks"]![0]!["removed_at"] = "2026-12-31T08:00:00+00:00";
    expect((await mobileCollabMessage(U.me, pid, "Bună ziua")).messages).toHaveLength(1);
    expect(titles(await mobileCollabOffers(as(U.me), U.me, {}))).toContain("Apartament 2 camere fictiv");
  });

  it("raportarea ajunge ca tichet, cu motivul ales și legătura spre propunere, fără să schimbe propunerea", async () => {
    const { id: pid } = await propose();
    const before = JSON.stringify(mocks.tables["collaboration_proposals"]);
    mocks.tables["notifications"]!.length = 0;
    ip3.ticket.mockResolvedValue({ ok: true, ticketId: id(7001), repeated: false });

    const sent = await mobileCollabReport(as(U.me), U.me, { id: pid, reason: "abuse", details: "  Mesaje jignitoare repetate.  ", requestId: id(7001) });
    expect(sent).toEqual({ ticketId: id(7001), message: COLLAB_REPORT_SENT, repeated: false });
    expect(ip3.ticket).toHaveBeenCalledTimes(1);
    const [context, ticket, extra] = ip3.ticket.mock.calls[0]!;
    expect(context).toMatchObject({ userId: U.me });
    expect(ticket).toMatchObject({ subject: "Raportare în Colaborare: Limbaj jignitor sau hărțuire", category: "other", contextPath: `/app/collaboration?propunere=${pid}` });
    expect(ticket.body).toContain("Motiv: Limbaj jignitor sau hărțuire");
    expect(ticket.body).toContain("Agenția raportată: Agenția Parteneră");
    expect(ticket.body).toContain("Raportează: Agenția Mea");
    expect(ticket.body).toContain(`Legătură: /app/collaboration?propunere=${pid}`);
    expect(ticket.body).toContain("Detalii: Mesaje jignitoare repetate.");
    // Numele clientului și datele lui nu intră în tichet.
    expect(ticket.body).not.toContain("Ana Exemplu");
    expect(extra).toEqual({ id: id(7001) });
    expect(mocks.tables["audit_logs"]).toContainEqual(expect.objectContaining({ action: "collaboration_proposal_reported", entity_id: pid, actor_id: U.me }));
    // Propunerea rămâne neschimbată și agenția raportată nu este anunțată.
    expect(JSON.stringify(mocks.tables["collaboration_proposals"])).toBe(before);
    expect(notes()).toHaveLength(0);

    // Aceeași cheie trimisă a doua oară: același tichet, fără a doua înregistrare în jurnal.
    ip3.ticket.mockResolvedValue({ ok: true, ticketId: id(7001), repeated: true });
    expect(await mobileCollabReport(as(U.me), U.me, { id: pid, reason: "abuse", requestId: id(7001) })).toMatchObject({ ticketId: id(7001), repeated: true });
    expect((mocks.tables["audit_logs"] ?? []).filter((a) => a["action"] === "collaboration_proposal_reported")).toHaveLength(1);
  });

  it("raportarea cere un motiv din listă și o propunere a agenției mele", async () => {
    const { id: pid } = await propose();
    expect(await refused(mobileCollabReport(as(U.me), U.me, { id: pid, reason: "altceva", requestId: id(7002) }))).toEqual({ status: 400, message: "Alege motivul raportării." });
    expect(await refused(mobileCollabReport(as(U.thirdAgent), U.thirdAgent, { id: pid, reason: "spam", requestId: id(7003) }))).toEqual({ status: 404, message: COLLAB_PROPOSAL_MISSING });
    expect(ip3.ticket).not.toHaveBeenCalled();
  });

  it("și agenția care deține anunțul poate raporta, chiar și cu blocarea activă", async () => {
    const { id: pid } = await propose();
    block(ORG.partner, ORG.mine);
    ip3.ticket.mockResolvedValue({ ok: true, ticketId: id(7004), repeated: false });
    await mobileCollabReport(as(U.partnerAgent), U.partnerAgent, { id: pid, reason: "spam", requestId: id(7004) });
    expect(ip3.ticket.mock.calls[0]![1].body).toContain("Agenția raportată: Agenția Mea");
  });
});

describe("IP5 — agențiile demonstrative colaborează numai între ele", () => {
  const D = { org: id(950), partner: id(951), agent: id(20), admin: id(21), tech: id(22), offer: id(70), mine: id(71), contact: id(220) };
  beforeEach(() => {
    Object.assign(orgOf, { [D.agent]: D.org, [D.admin]: D.org, [D.tech]: D.partner });
    // Ca în baza reală: agențiile demonstrative au setarea de colaborare oprită și se sprijină pe marcaj.
    mocks.tables["organizations"]!.push(
      { id: D.org, name: "Agenția Demonstrativă", city: null, status: "active", archived_at: null, collaboration_enabled: false, review_demo: true, collab_default_commission_percent: null, logo_path: null },
      { id: D.partner, name: "Agenția Model (demo)", city: "Orașul Exemplu", status: "active", archived_at: null, collaboration_enabled: false, review_demo: true, collab_default_commission_percent: null, logo_path: null },
    );
    mocks.tables["profiles"]!.push({ id: D.agent, organization_id: D.org, full_name: "Agent Demo" }, { id: D.admin, organization_id: D.org, full_name: "Admin Demo" }, { id: D.tech, organization_id: D.partner, full_name: "Agent Model (demo)" });
    mocks.tables["user_roles"]!.push({ user_id: D.admin, organization_id: D.org, role: "agency_admin" });
    mocks.tables["properties"]!.push(
      property(D.offer, D.partner, { title: "Apartament de exemplu", assigned_to: D.tech }),
      property(D.mine, D.org, { title: "Anunțul agentului demo", assigned_to: D.agent }),
    );
    mocks.tables["contacts"]!.push({ id: D.contact, organization_id: D.org, first_name: "Ioana", last_name: "Exemplu", phone: "+1 202 555 0101" });
  });
  const demoPropose = () => mobileCollabPropose(as(D.agent), D.agent, { offerId: D.offer, kind: "contact", clientId: D.contact, message: "Mesaj de exemplu." });
  const REVIEW_DEMO = "Aceasta este o agenție demonstrativă. Colaborează numai cu altă agenție demonstrativă, nu cu agenții reale.";

  it("agentul demo vede numai ofertele agenției pereche, iar agențiile obișnuite nu văd nimic de la agențiile demonstrative", async () => {
    expect(titles(await mobileCollabOffers(as(D.agent), D.agent, {}))).toEqual(["Apartament de exemplu"]);
    const overview = CollaborationOverview.parse(await mobileCollaboration(D.agent));
    expect(overview.notice).toBeNull();
    expect(overview.agencies.map((a) => a.name)).toEqual(["Agenția Model (demo)"]);
    // Agenția obișnuită: aceleași oferte ca înainte, fără cele demonstrative, nici în listă, nici în filtre, nici la deschidere directă.
    const real = titles(await mobileCollabOffers(as(U.me), U.me, {}));
    expect(real).not.toContain("Apartament de exemplu");
    expect(real).not.toContain("Anunțul agentului demo");
    expect(real).toEqual(expect.arrayContaining(["Apartament 2 camere fictiv", "Garsonieră de închiriat"]));
    expect((await mobileCollaboration(U.me)).agencies.map((a) => a.name)).not.toContain("Agenția Model (demo)");
    expect(await refused(mobileCollabOffer(as(U.me), U.me, D.offer))).toEqual({ status: 404, message: MOBILE_COLLAB_OFFER_GONE });
    expect(await refused(mobileCollabOffer(as(D.agent), D.agent, P.flat))).toEqual({ status: 404, message: MOBILE_COLLAB_OFFER_GONE });
  });

  it("cele două agenții demonstrative își trimit propuneri și mesaje; nicio agenție obișnuită nu este anunțată", async () => {
    const { id: pid } = await demoPropose();
    expect((await mobileCollabMessage(D.tech, pid, "Răspuns de exemplu.")).messages.map((m) => m.body)).toEqual(["Răspuns de exemplu."]);
    expect((await mobileCollabMessage(D.agent, pid, "Mulțumesc.")).messages).toHaveLength(2);
    const thread = CollaborationProposalDetail.parse(await mobileCollabStatus(D.tech, pid, "accepted"));
    expect(thread.status).toBe("accepted");
    expect(notes().every((n) => [D.org, D.partner].includes(n.organization_id))).toBe(true);
    expect(notes().map((n) => n.user_id).every((user) => [D.agent, D.admin, D.tech].includes(user))).toBe(true);
  });

  it("o agenție demonstrativă nu poate propune nimic unei agenții obișnuite, și invers", async () => {
    mocks.tables["contacts"]!.push({ id: id(221), organization_id: ORG.mine, first_name: "Client", last_name: "Obișnuit" });
    expect(await refused(mobileCollabPropose(as(D.agent), D.agent, { offerId: P.flat, kind: "contact", clientId: D.contact }))).toEqual({ status: 409, message: COLLAB_OFFER_UNAVAILABLE });
    expect(await refused(mobileCollabPropose(as(U.me), U.me, { offerId: D.offer, kind: "contact", clientId: id(221) }))).toEqual({ status: 409, message: COLLAB_OFFER_UNAVAILABLE });
    expect(mocks.tables["collaboration_proposals"]).toHaveLength(0);
    expect(notes()).toHaveLength(0);
  });

  it("într-o propunere veche cu o agenție obișnuită nu se mai scrie și nu se mai schimbă starea, în niciun sens", async () => {
    mocks.tables["collaboration_proposals"]!.push({ id: id(6000), property_id: P.flat, owner_organization_id: ORG.partner, requester_organization_id: D.org, requester_user_id: D.agent, client_label: "Client Exemplu", message: null, status: "pending", contact_id: null, lead_id: null, created_at: "2026-12-01T10:00:00+00:00", updated_at: "2026-12-01T10:00:00+00:00" });
    expect(await refused(mobileCollabMessage(D.agent, id(6000), "Mesaj nou"))).toEqual({ status: 409, message: REVIEW_DEMO });
    expect(await refused(mobileCollabStatus(D.agent, id(6000), "closed"))).toEqual({ status: 409, message: REVIEW_DEMO });
    expect(await refused(mobileCollabMessage(U.partnerAgent, id(6000), "Mesaj nou"))).toEqual({ status: 409, message: COLLAB_OFFER_UNAVAILABLE });
    expect(await refused(mobileCollabStatus(U.partnerAgent, id(6000), "accepted"))).toEqual({ status: 409, message: COLLAB_OFFER_UNAVAILABLE });
    expect(mocks.tables["collaboration_messages"]).toHaveLength(0);
    expect(mocks.tables["collaboration_proposals"]![0]!["status"]).toBe("pending");
    expect(notes()).toHaveLength(0);
  });

  it("agentul demo are meniul cu „Raportează” și află scurt cine poate bloca; administratorul are blocarea", async () => {
    const { id: pid } = await demoPropose();
    const agent = CollaborationProposalDetail.parse(await mobileCollabThread(D.agent, pid));
    expect(agent.moderation).toMatchObject({ canBlock: false, canUnblock: false, blockNote: "Blochează agenția: doar administratorul", agencyName: "Agenția Model (demo)" });
    expect(agent.moderation?.reasons.length).toBeGreaterThan(0);
    const admin = CollaborationProposalDetail.parse(await mobileCollabThread(D.admin, pid));
    expect(admin.moderation).toMatchObject({ canBlock: true, blockNote: null });
  });

  it("raportarea din contul demo este un tichet marcat „[demo]”, fără e-mail; a unei agenții obișnuite rămâne ca înainte", async () => {
    const { id: pid } = await demoPropose();
    ip3.ticket.mockResolvedValue({ ok: true, ticketId: id(7100), repeated: false });
    const sent = await mobileCollabReport(as(D.agent), D.agent, { id: pid, reason: "spam", requestId: id(7100) });
    expect(sent).toEqual({ ticketId: id(7100), message: COLLAB_REPORT_SENT, repeated: false });
    const [, ticket, extra] = ip3.ticket.mock.calls[0]!;
    expect(ticket.subject).toBe("[demo] Raportare în Colaborare: Mesaje nedorite sau spam");
    expect(ticket.body).toContain("Agenția raportată: Agenția Model (demo)");
    expect(ticket.body).toContain("Raportează: Agenția Demonstrativă");
    expect(extra).toEqual({ id: id(7100), skipEmail: true });

    const { id: real } = await mobileCollabPropose(as(U.me), U.me, { offerId: P.flat, kind: "contact", clientId: CONTACT.mine });
    await mobileCollabReport(as(U.me), U.me, { id: real, reason: "spam", requestId: id(7101) });
    const [, realTicket, realExtra] = ip3.ticket.mock.calls[1]!;
    expect(realTicket.subject).toBe("Raportare în Colaborare: Mesaje nedorite sau spam");
    expect(realExtra).toEqual({ id: id(7101) });
  });

  it("importul unei oferte în portofoliu rămâne oprit pentru contul demo, cu propoziția lui", async () => {
    expect(await refused(mobileCollabImport(as(D.agent), D.agent, D.offer, true))).toEqual({ status: 409, message: "Aceasta este o agenție demonstrativă. Importul unei oferte din Colaborare în portofoliu este oprit." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
