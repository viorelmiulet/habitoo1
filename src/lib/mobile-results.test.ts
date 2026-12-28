// MB9 — Comisioane, Obiective și Rapoarte pe telefon. Date fictive într-o bază simulată în memorie, cu drepturile
// tabelelor (RLS și garda comisioanelor) simulate; cifrele se compară cu funcțiile paginilor de pe site. Fără rețea,
// cursuri BNR reale, AI, portaluri sau emailuri.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reportKpis } from "@/lib/commissions-reports";
import { localClock, romaniaClock, zonedClock } from "@/lib/report-clock";
import { periodBounds, reportSummary, weekKey } from "@/lib/reports-summary";
import { CommissionDetail, CommissionForm, CommissionReport, CommissionsPage, Goals, Reports, ResultDone, ResultSaved } from "@/lib/api-schemas/mobile";

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  active: vi.fn(), ensure: vi.fn(), rate: vi.fn(), tables: {} as Record<string, Record<string, unknown>[]>, writes: [] as string[], beforeInsert: null as null | (() => void),
}));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("@/lib/commissions-rates.server", () => ({ ensureCommissionRatesForCaller: mocks.ensure, getRonEurRateForDate: mocks.rate }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => ({}) } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = { mine: id(900), other: id(901) };
const U = { admin: id(1), ana: id(2), bogdan: id(3), stranger: id(4) };
const orgOf: Record<string, string> = { [U.admin]: ORG.mine, [U.ana]: ORG.mine, [U.bogdan]: ORG.mine, [U.stranger]: ORG.other };
const admins = new Set([U.admin, U.stranger]);
const C = { sale: id(10), rentRon: id(11), house: id(12), cancelled: id(13), foreign: id(14), lastYear: id(15) };
const P = { flat: id(20), studio: id(21), sold: id(22), expired: id(23), foreign: id(24) };
const K = { contact: id(30), contract: id(31) };
const G = { leads: id(40), viewings: id(41), deals: id(42), money: id(43), foreign: id(44) };
const NOW = new Date("2026-12-15T10:00:00.000Z");

/** Un mic PostgREST în memorie, cu drepturile tabelelor folosite aici. */
function client(userId: string) {
  const org = orgOf[userId];
  const admin = admins.has(userId);
  const sees = (table: string, r: Row) => {
    if (r["organization_id"] !== undefined && r["organization_id"] !== org) return false;
    return table !== "commissions" || admin || r["agent_id"] === userId;
  };
  const mayChange = (r: Row) => admin || (r["agent_id"] === userId && r["created_by"] === userId && r["allocated_by_admin"] !== true);
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    const sorts: [string, boolean][] = [];
    let window: [number, number] | null = null;
    let one = false;
    let write: { kind: "insert" | "update"; values: Row } | null = null;
    const rows = () => (mocks.tables[table] ??= []);
    const run = () => {
      if (write?.kind === "insert") {
        mocks.beforeInsert?.();
        mocks.writes.push(`insert:${table}`);
        const row: Row = { id: id(5000 + rows().length), ...write.values };
        if (rows().some((r) => r["id"] === row["id"])) return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "pkey"' } };
        if (table === "commissions") {
          if (row["organization_id"] !== org || !(admin || row["agent_id"] === userId)) return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
          if (orgOf[String(row["agent_id"])] !== row["organization_id"]) return { data: null, error: { code: "P0001", message: "Agentul nu face parte din agenție" } };
          Object.assign(row, { created_by: userId, allocated_by_admin: admin && row["agent_id"] !== userId, collected_at: row["collected_at"] ?? null });
        }
        if (table === "goals" && !(admin && row["organization_id"] === org)) return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
        rows().push(row);
        return { data: one ? row : [row], error: null };
      }
      const all = rows().filter((r) => sees(table, r) && filters.every((f) => f(r)));
      if (write?.kind === "update") {
        mocks.writes.push(`update:${table}`);
        const allowed = all.filter((r) => (table === "commissions" ? mayChange(r) : admin));
        for (const r of allowed) {
          if (table === "commissions" && write.values["agent_id"] && orgOf[String(write.values["agent_id"])] !== r["organization_id"]) return { data: null, error: { code: "P0001", message: "Agentul nu face parte din agenție" } };
          Object.assign(r, write.values, table === "commissions" && !admin ? { agent_id: r["agent_id"] } : {});
        }
        return { data: one ? (allowed[0] ?? null) : allowed, error: null };
      }
      for (const [column, asc] of [...sorts].reverse()) all.sort((a, b) => (a[column]! < b[column]! ? -1 : a[column]! > b[column]! ? 1 : 0) * (asc ? 1 : -1));
      const page = window ? all.slice(window[0], window[1] + 1) : all;
      return { data: one ? (page[0] ?? null) : page.map((r) => ({ ...r })), error: null, count: all.length };
    };
    const cmp = (c: string, test: (a: string, b: string) => boolean, v: string) => { filters.push((r) => r[c] != null && test(String(r[c]), v)); return chain; };
    const chain: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
      select: () => chain,
      insert: (values: Row) => { write = { kind: "insert", values }; return chain; },
      update: (values: Row) => { write = { kind: "update", values }; return chain; },
      order: (column: string, o?: { ascending?: boolean }) => { sorts.push([column, o?.ascending !== false]); return chain; },
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return chain; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return chain; },
      is: (c: string, v: null) => { filters.push((r) => (r[c] ?? null) === v); return chain; },
      gte: (c: string, v: string) => cmp(c, (a, b) => a >= b, v),
      lte: (c: string, v: string) => cmp(c, (a, b) => a <= b, v),
      lt: (c: string, v: string) => cmp(c, (a, b) => a < b, v),
      maybeSingle: () => { one = true; return chain; },
    };
    return chain;
  };
  const rpc = (name: string, args?: { _org?: string }) => Promise.resolve({ data: name === "current_org" ? (org ?? null) : name === "is_commission_admin" ? admin && args?._org === org : name === "is_org_admin" ? admin : null, error: null });
  return { from, rpc } as never;
}

const commission = (key: string, extra: Row): Row => ({
  id: key, organization_id: ORG.mine, agent_id: U.ana, created_by: U.ana, allocated_by_admin: false, transaction_date: "2026-12-10", transaction_kind: "sale", property_type: "apartment",
  property_id: null, contact_id: null, location_text: null, transaction_value: 100000, agency_commission: 3000, agent_amount: 1500, currency: "EUR", payer: "buyer", status: "pending",
  collected_at: null, notes: null, ron_to_eur_rate: 5, rate_source: "BNR", created_at: "2026-12-10T10:00:00.000Z", updated_at: "2026-12-10T10:00:00.000Z", ...extra,
});
const lead = (n: number, at: string, who: string, extra: Row = {}): Row => ({ id: id(600 + n), organization_id: ORG.mine, created_at: at, assigned_to: who, stage: "new", source: "site", value: null, ...extra });

const money = (text: string, currency: "EUR" | "RON" = "EUR") => new RegExp(`^${text.replace(".", "\\.")}\\s(?:${currency === "EUR" ? "€|EUR" : "RON"})$`);
const load = () => import("./mobile-results.server");
const refused = async (run: Promise<unknown>) => run.then(() => null, (e: { status?: number; message?: string }) => ({ status: e.status, message: e.message }));
const values = (extra: Row = {}) => ({
  agentId: "", transactionDate: "2026-12-14", transactionKind: "sale" as const, propertyType: "apartment", propertyId: null, contactId: null, locationText: "Str. Nouă 1",
  transactionValue: "90000", agencyCommission: "2.700,50", agentAmount: "1200", currency: "EUR" as const, payer: "buyer" as const, status: "pending" as const, collectedAt: "", notes: " client vechi ", ...extra,
});

beforeEach(() => {
  mocks.active.mockReset().mockResolvedValue(undefined);
  mocks.ensure.mockReset().mockResolvedValue([]);
  mocks.rate.mockReset().mockResolvedValue({ date: "2026-12-14", rateDate: "2026-12-14", rate: 4.97, source: "BNR" });
  mocks.writes.length = 0;
  mocks.beforeInsert = null;
  mocks.tables["commissions"] = [
    commission(C.sale, { status: "collected", collected_at: "2026-12-11", property_id: P.flat, contact_id: K.contact }),
    commission(C.rentRon, { created_by: U.admin, allocated_by_admin: true, transaction_date: "2026-12-05", transaction_kind: "rent", currency: "RON", agency_commission: 5000, agent_amount: 2500, payer: "owner" }),
    commission(C.house, { agent_id: U.bogdan, created_by: U.bogdan, transaction_date: "2026-11-20", property_type: "house", agency_commission: 2000, agent_amount: 1000, location_text: "Str. Lungă 3" }),
    commission(C.cancelled, { agent_id: U.bogdan, created_by: U.bogdan, transaction_date: "2026-12-01", agency_commission: 9999, agent_amount: 9999, status: "cancelled" }),
    commission(C.foreign, { organization_id: ORG.other, agent_id: U.stranger, created_by: U.stranger, agency_commission: 777, agent_amount: 77 }),
    commission(C.lastYear, { transaction_date: "2025-12-12", agency_commission: 1000, agent_amount: 400, status: "collected" }),
  ];
  mocks.tables["profiles"] = [
    { id: U.admin, organization_id: ORG.mine, full_name: "Dana Admin" }, { id: U.ana, organization_id: ORG.mine, full_name: "Ana Pop" },
    { id: U.bogdan, organization_id: ORG.mine, full_name: "Bogdan Ilie" }, { id: U.stranger, organization_id: ORG.other, full_name: "Străin" },
  ];
  mocks.tables["properties"] = [
    { id: P.flat, organization_id: ORG.mine, reference: "HB-1", title: "Apartament Mărăști", city: "Cluj-Napoca", transaction_kind: "rent", property_type: "studio", owner_contact_id: K.contact, price: 400, sale_price: null, rent_price: 450, currency: "EUR", sale_currency: null, rent_currency: "RON", commission: "500", assigned_to: U.bogdan, status: "active", created_at: "2026-10-01T09:00:00.000Z", updated_at: "2026-10-01T09:00:00.000Z" },
    { id: P.studio, organization_id: ORG.mine, reference: "HB-2", title: "Garsonieră", status: "active", transaction_kind: "rent", assigned_to: U.bogdan, created_at: "2026-12-01T09:00:00.000Z", updated_at: "2026-12-01T09:00:00.000Z" },
    { id: P.sold, organization_id: ORG.mine, reference: "HB-3", title: "Casă", status: "sold", transaction_kind: "sale", assigned_to: U.ana, created_at: "2025-01-01T09:00:00.000Z", updated_at: "2026-12-10T09:00:00.000Z" },
    { id: P.expired, organization_id: ORG.mine, reference: "HB-4", title: "Teren", status: "expired", transaction_kind: "sale", assigned_to: U.bogdan, created_at: "2025-02-01T09:00:00.000Z", updated_at: "2025-03-01T09:00:00.000Z" },
    { id: P.foreign, organization_id: ORG.other, reference: "X-1", title: "Străină", status: "active", transaction_kind: "sale", assigned_to: U.stranger, created_at: "2026-12-01T09:00:00.000Z", updated_at: "2026-12-01T09:00:00.000Z" },
  ];
  mocks.tables["contacts"] = [{ id: K.contact, organization_id: ORG.mine, first_name: "Maria", last_name: "Ionescu" }];
  mocks.tables["contracts"] = [{ id: K.contract, organization_id: ORG.mine, property_id: P.flat, contact_id: K.contact, price: 120000, currency: "EUR", commission: "2%" }];
  mocks.tables["leads"] = [
    lead(1, "2026-12-02T10:00:00.000Z", U.ana), lead(2, "2026-12-03T10:00:00.000Z", U.ana, { stage: "qualified", source: "storia" }), lead(3, "2026-12-09T10:00:00.000Z", U.ana, { stage: "lost" }),
    lead(4, "2026-12-04T10:00:00.000Z", U.bogdan, { stage: "won", value: 6000 }),
    // 00:30 pe 1 decembrie la ora României, încă 30 noiembrie în UTC.
    lead(5, "2026-11-30T22:30:00.000Z", U.ana, { source: null }),
    lead(6, "2026-11-10T10:00:00.000Z", U.bogdan, { stage: "won", value: 7000 }),
    lead(7, "2026-12-05T10:00:00.000Z", U.stranger, { organization_id: ORG.other }),
  ];
  mocks.tables["activities"] = [
    { id: id(700), organization_id: ORG.mine, kind: "viewing", assigned_to: U.bogdan, starts_at: "2026-12-07T08:00:00.000Z" },
    // Luni 14 decembrie, 01:30 la ora României; duminică seara în UTC.
    { id: id(701), organization_id: ORG.mine, kind: "call", assigned_to: U.ana, starts_at: "2026-12-13T23:30:00.000Z" },
    { id: id(702), organization_id: ORG.mine, kind: "task", assigned_to: U.ana, starts_at: "2026-03-02T08:00:00.000Z" },
  ];
  mocks.tables["goals"] = [
    { id: G.leads, organization_id: ORG.mine, metric: "leads", period: "2026-12", user_id: null, target: 10, progress: 0 },
    { id: G.viewings, organization_id: ORG.mine, metric: "viewings", period: "2026-12", user_id: U.ana, target: 4, progress: 1 },
    { id: G.deals, organization_id: ORG.mine, metric: "transactions", period: "2026-12", user_id: U.bogdan, target: 1, progress: 0 },
    { id: G.money, organization_id: ORG.mine, metric: "commission", period: "2026-11", user_id: null, target: 5000, progress: 0 },
    { id: G.foreign, organization_id: ORG.other, metric: "leads", period: "2026-12", user_id: null, target: 3, progress: 0 },
  ];
});

describe("comisioane: lista și totalurile", () => {
  it("administratorul vede comisioanele agenției, cu totalurile site-ului în EUR și în RON", async () => {
    const m = await load();
    const page = await m.mobileCommissions(client(U.admin), U.admin, {});
    expect(CommissionsPage.parse(page)).toBeTruthy();
    expect(page).toMatchObject({ isAdmin: true, description: "Toate comisioanele agenției.", currency: "EUR", total: 5, nextOffset: null });
    expect(page.commissions.map((c) => c.id)).toEqual([C.sale, C.rentRon, C.cancelled, C.house, C.lastYear]);
    expect(page.commissions[0]).toMatchObject({ title: "HB-1 Apartament Mărăști", line: "10.12.2026 · Vânzare · Apartament · Ana Pop", statusLabel: "Încasat", tone: "success", editable: true, lock: null });
    expect(page.commissions[0]?.agency).toMatch(money("3.000"));
    // 5.000 RON la cursul păstrat pe comision (5) = 1.000 EUR; valutele nu se adună fără conversie.
    expect(page.commissions[1]?.agency).toMatch(money("1.000"));
    expect(page.commissions[3]).toMatchObject({ title: "Str. Lungă 3", line: "20.11.2026 · Vânzare · Casă / Vilă · Bogdan Ilie", statusLabel: "De încasat", tone: "warning" });
    expect(page.totals.count).toBe("5 comisioane (fără cele anulate în totaluri)");
    expect(page.totals.lines.map((l) => l.label)).toEqual(["Comision agenție", "Suma agenților", "Încasat", "De încasat"]);
    expect(page.totals.lines[0]?.value).toMatch(money("7.000"));
    expect(page.totals.lines[1]?.value).toMatch(money("3.400"));
    expect(page.totals.lines[2]?.value).toMatch(money("4.000"));
    expect(page.totals.lines[3]?.value).toMatch(money("3.000"));
    // Aceleași cifre ca funcția paginii de pe site.
    const web = reportKpis(mocks.tables["commissions"]!.filter((r) => r["organization_id"] === ORG.mine) as never, "RON");
    expect(web.agencyEur).toBe(35000);
    const ron = await m.mobileCommissions(client(U.admin), U.admin, { currency: "RON" });
    expect(ron.totals.lines[0]?.value).toMatch(money("35.000", "RON"));
    expect(ron.commissions[0]?.agency).toMatch(money("15.000", "RON"));
    expect(ron.commissions[1]?.agency).toMatch(money("5.000", "RON"));
    expect(page.choices.agents.map((a) => a.label)).toEqual(["Ana Pop", "Bogdan Ilie", "Dana Admin"]);
    expect(page.choices.statuses).toEqual([{ value: "pending", label: "De încasat" }, { value: "collected", label: "Încasat" }, { value: "cancelled", label: "Anulat" }]);
  });

  it("agentul vede doar comisioanele lui, chiar dacă cere alt agent; cel alocat de administrator e doar de citit", async () => {
    const m = await load();
    const page = await m.mobileCommissions(client(U.ana), U.ana, { agent: U.bogdan });
    expect(page).toMatchObject({ isAdmin: false, description: "Comisioanele tale.", total: 3 });
    expect(page.commissions.map((c) => c.id)).toEqual([C.sale, C.rentRon, C.lastYear]);
    expect(page.commissions[0]?.line).toBe("10.12.2026 · Vânzare · Apartament");
    expect(page.commissions[1]).toMatchObject({ editable: false, lock: "Alocat" });
    expect(page.totals.lines[0]?.value).toMatch(money("5.000"));
    expect(page.choices.agents).toEqual([]);
    expect(await refused(m.mobileCommission(client(U.ana), U.ana, C.house))).toEqual({ status: 404, message: "Comisionul nu a fost găsit." });
  });

  it("filtrează ca pe site și împarte lista pe pagini de 30, cu totalurile întregii liste", async () => {
    const m = await load();
    const admin = client(U.admin);
    expect((await m.mobileCommissions(admin, U.admin, { agent: U.bogdan })).commissions.map((c) => c.id)).toEqual([C.cancelled, C.house]);
    expect((await m.mobileCommissions(admin, U.admin, { kind: "rent" })).commissions.map((c) => c.id)).toEqual([C.rentRon]);
    expect((await m.mobileCommissions(admin, U.admin, { ptype: "house", status: "pending" })).total).toBe(1);
    expect((await m.mobileCommissions(admin, U.admin, { from: "2026-12-01", to: "2026-12-09" })).commissions.map((c) => c.id)).toEqual([C.rentRon, C.cancelled]);
    expect((await m.mobileCommissions(admin, U.admin, { status: "cancelled" })).totals.lines[0]?.value).toMatch(money("0"));
    for (let i = 0; i < 31; i++) mocks.tables["commissions"]!.push(commission(id(200 + i), { transaction_date: "2024-05-01", agency_commission: 100, agent_amount: 10 }));
    const first = await m.mobileCommissions(admin, U.admin, {});
    expect(first).toMatchObject({ total: 36, nextOffset: 30 });
    expect(first.commissions).toHaveLength(30);
    expect(first.totals.lines[0]?.value).toMatch(money("10.100"));
    const rest = await m.mobileCommissions(admin, U.admin, { offset: 30 });
    expect(rest.commissions).toHaveLength(6);
    expect(rest.nextOffset).toBeNull();
  });

  it("completează cursul lipsă prin completarea site-ului; fără curs, suma în altă monedă rămâne zero, ca pe site", async () => {
    const m = await load();
    mocks.tables["commissions"] = [commission(C.rentRon, { currency: "RON", agency_commission: 5000, ron_to_eur_rate: null, rate_source: null })];
    const db = client(U.ana);
    expect((await m.mobileCommissions(db, U.ana, {})).commissions[0]?.agency).toMatch(money("0"));
    expect(mocks.ensure).toHaveBeenCalledWith(db, [C.rentRon]);
    mocks.ensure.mockResolvedValue([{ id: C.rentRon, ron_to_eur_rate: 4, rate_source: "BCE" }]);
    expect((await m.mobileCommissions(db, U.ana, {})).commissions[0]?.agency).toMatch(money("1.250"));
    mocks.ensure.mockRejectedValue(new Error("BNR indisponibil"));
    expect((await m.mobileCommissions(db, U.ana, {})).total).toBe(1);
  });

  it("altă agenție vede doar comisioanele ei", async () => {
    const m = await load();
    const page = await m.mobileCommissions(client(U.stranger), U.stranger, {});
    expect(page.commissions.map((c) => c.id)).toEqual([C.foreign]);
    expect(page.totals.lines[0]?.value).toMatch(money("777"));
    expect(await refused(m.mobileCommission(client(U.stranger), U.stranger, C.sale))).toMatchObject({ status: 404 });
    expect(await refused(m.mobileCommissionStatus(client(U.stranger), U.stranger, { id: C.sale, status: "cancelled" }))).toMatchObject({ status: 404 });
  });
});

describe("comisioane: fișa, adăugarea, modificarea și starea", () => {
  it("fișa arată sumele în moneda în care au fost salvate și cursul păstrat", async () => {
    const m = await load();
    const detail = await m.mobileCommission(client(U.admin), U.admin, C.rentRon);
    expect(CommissionDetail.parse(detail)).toBeTruthy();
    expect(detail).toMatchObject({ status: "pending", statusLabel: "De încasat", editable: true, lock: null });
    expect(detail.rows.map((r) => r.label)).toEqual(["Data tranzacției", "Agent", "Tip tranzacție", "Tip proprietate", "Adresă / zonă", "Client", "Valoarea tranzacției", "Comision încasat de agenție", "Suma agentului", "Cine plătește", "Stare", "Curs BNR (1 EUR)"]);
    expect(detail.rows[7]?.value).toMatch(money("5.000", "RON"));
    expect(detail.rows[11]?.value).toBe("5,0000 RON");
    expect(detail.statuses).toHaveLength(3);
    const mine = await m.mobileCommission(client(U.ana), U.ana, C.sale);
    expect(mine.rows.find((r) => r.label === "Proprietate")?.value).toBe("HB-1 Apartament Mărăști");
    expect(mine.rows.find((r) => r.label === "Client")?.value).toBe("Maria Ionescu");
    expect(mine.rows.find((r) => r.label === "Data încasării")?.value).toBe("11.12.2026");
    expect(mine.rows.some((r) => r.label === "Agent")).toBe(false);
    const locked = await m.mobileCommission(client(U.ana), U.ana, C.rentRon);
    expect(locked).toMatchObject({ editable: false, lock: "Comisionul a fost alocat de administrator și poate fi doar citit.", statuses: [] });
  });

  it("formularul: gol, din contract (ca pe site), din proprietate și pentru modificare", async () => {
    const m = await load();
    const empty = await m.mobileCommissionForm(client(U.ana), U.ana, {});
    expect(CommissionForm.parse(empty)).toBeTruthy();
    expect(empty).toMatchObject({ title: "Adaugă comision", id: null, isAdmin: false, propertyLabel: null, contactLabel: null });
    expect(empty.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(empty.values).toMatchObject({ agentId: U.ana, transactionKind: "sale", propertyType: "apartment", currency: "EUR", payer: "buyer", status: "pending", transactionValue: "" });
    const fromContract = await m.mobileCommissionForm(client(U.ana), U.ana, { contractId: K.contract });
    // Suma din contract; „2%” nu e o sumă, deci rămâne comisionul scris ca sumă pe proprietate.
    expect(fromContract.values).toMatchObject({ propertyId: P.flat, contactId: K.contact, transactionValue: "120000", agencyCommission: "500", currency: "EUR", transactionKind: "rent", propertyType: "studio", payer: "owner", agentId: U.ana });
    expect(fromContract).toMatchObject({ propertyLabel: "HB-1 Apartament Mărăști", contactLabel: "Maria Ionescu" });
    const fromProperty = await m.mobileCommissionForm(client(U.admin), U.admin, { propertyId: P.flat });
    expect(fromProperty.values).toMatchObject({ agentId: U.bogdan, transactionValue: "450", currency: "RON", propertyId: P.flat });
    expect(fromProperty.choices.agents).toHaveLength(3);
    const edit = await m.mobileCommissionForm(client(U.ana), U.ana, { id: C.sale });
    expect(edit).toMatchObject({ title: "Modifică comisionul", id: C.sale, key: null });
    expect(edit.values).toMatchObject({ agencyCommission: "3000", status: "collected", collectedAt: "2026-12-11" });
    expect(await refused(m.mobileCommissionForm(client(U.ana), U.ana, { id: C.rentRon }))).toMatchObject({ status: 403 });
  });

  it("comision nou: agentul îl scrie pe numele lui, cu sumele de mână și cursul zilei; cererea repetată nu creează al doilea", async () => {
    const m = await load();
    const db = client(U.ana);
    const key = id(7000);
    const saved = await m.mobileCommissionSave(db, U.ana, { key, values: values({ agentId: U.bogdan }) });
    expect(ResultSaved.parse(saved)).toEqual({ id: key, message: "Comision adăugat", repeated: false });
    const row = mocks.tables["commissions"]!.find((r) => r["id"] === key)!;
    expect(row).toMatchObject({ agent_id: U.ana, created_by: U.ana, allocated_by_admin: false, organization_id: ORG.mine, transaction_value: 90000, agent_amount: 1200, location_text: "Str. Nouă 1", notes: "client vechi", collected_at: null, ron_to_eur_rate: 4.97, rate_source: "BNR" });
    expect(mocks.rate).toHaveBeenCalledWith("2026-12-14", expect.anything());
    const before = mocks.tables["commissions"]!.length;
    expect(await m.mobileCommissionSave(db, U.ana, { key, values: values() })).toEqual({ id: key, message: "Comision adăugat", repeated: true });
    expect(mocks.tables["commissions"]).toHaveLength(before);
    expect(mocks.writes.filter((w) => w === "insert:commissions")).toHaveLength(1);
  });

  it("două cereri identice ajunse în același timp: a doua primește comisionul primei", async () => {
    const m = await load();
    const key = id(7001);
    mocks.beforeInsert = () => { mocks.beforeInsert = null; mocks.tables["commissions"]!.push(commission(key, {})); };
    expect(await m.mobileCommissionSave(client(U.ana), U.ana, { key, values: values() })).toEqual({ id: key, message: "Comision adăugat", repeated: true });
    expect(mocks.tables["commissions"]!.filter((r) => r["id"] === key)).toHaveLength(1);
  });

  it("administratorul alocă unui agent; un agent din altă agenție e refuzat cu propoziția gărzii; cursul lipsă nu oprește salvarea", async () => {
    const m = await load();
    const db = client(U.admin);
    const key = id(7002);
    mocks.rate.mockRejectedValue(new Error("Nu am găsit cursul pentru această dată"));
    await m.mobileCommissionSave(db, U.admin, { key, values: values({ agentId: U.bogdan, status: "collected", collectedAt: "2026-12-14", propertyId: P.flat, locationText: "ignorat" }) });
    expect(mocks.tables["commissions"]!.find((r) => r["id"] === key)).toMatchObject({ agent_id: U.bogdan, allocated_by_admin: true, collected_at: "2026-12-14", location_text: null, ron_to_eur_rate: null, rate_source: null });
    expect(await refused(m.mobileCommissionSave(db, U.admin, { key: id(7003), values: values({ agentId: U.stranger }) }))).toEqual({ status: 422, message: "Agentul nu face parte din agenție" });
    expect(await refused(m.mobileCommissionSave(db, U.admin, { key: id(7004), values: values({ agentId: "" }) }))).toEqual({ status: 422, message: "Alege agentul." });
    expect(await refused(m.mobileCommissionSave(db, U.admin, { key: id(7005), values: values({ agentId: U.ana, propertyType: "castel" }) }))).toEqual({ status: 422, message: "Alege tipul proprietății." });
  });

  it("modificarea păstrează cursul când data nu se schimbă și îl recitește când se schimbă; alocatul și al altuia nu se modifică", async () => {
    const m = await load();
    const db = client(U.ana);
    const same = await m.mobileCommissionSave(db, U.ana, { id: C.sale, values: values({ transactionDate: "2026-12-10", agencyCommission: "3500", status: "collected", collectedAt: "2026-12-12" }) });
    expect(same).toEqual({ id: C.sale, message: "Comision actualizat", repeated: false });
    expect(mocks.rate).not.toHaveBeenCalled();
    expect(mocks.tables["commissions"]!.find((r) => r["id"] === C.sale)).toMatchObject({ agency_commission: 3500, ron_to_eur_rate: 5, collected_at: "2026-12-12" });
    await m.mobileCommissionSave(db, U.ana, { id: C.sale, values: values({ transactionDate: "2026-12-14" }) });
    expect(mocks.rate).toHaveBeenCalledTimes(1);
    expect(mocks.tables["commissions"]!.find((r) => r["id"] === C.sale)).toMatchObject({ ron_to_eur_rate: 4.97, status: "pending", collected_at: null });
    expect(await refused(m.mobileCommissionSave(db, U.ana, { id: C.rentRon, values: values() }))).toEqual({ status: 403, message: "Comisionul a fost alocat de administrator și poate fi doar citit." });
    expect(await refused(m.mobileCommissionSave(db, U.ana, { id: C.house, values: values() }))).toEqual({ status: 404, message: "Comisionul nu a fost găsit." });
    expect(mocks.tables["commissions"]!.find((r) => r["id"] === C.rentRon)).toMatchObject({ agency_commission: 5000 });
  });

  it("schimbă starea după regula site-ului; cererea repetată lasă același rezultat", async () => {
    const m = await load();
    const db = client(U.ana);
    const row = () => mocks.tables["commissions"]!.find((r) => r["id"] === C.sale)!;
    expect(ResultDone.parse(await m.mobileCommissionStatus(db, U.ana, { id: C.sale, status: "pending" }))).toEqual({ ok: true, message: "Starea a fost actualizată" });
    expect(row()).toMatchObject({ status: "pending", collected_at: null });
    await m.mobileCommissionStatus(db, U.ana, { id: C.sale, status: "collected", collectedAt: "2026-12-15" });
    await m.mobileCommissionStatus(db, U.ana, { id: C.sale, status: "collected", collectedAt: "2026-12-15" });
    expect(row()).toMatchObject({ status: "collected", collected_at: "2026-12-15" });
    await m.mobileCommissionStatus(db, U.ana, { id: C.sale, status: "cancelled" });
    expect(row()).toMatchObject({ status: "cancelled", collected_at: null });
    expect((await m.mobileCommissions(db, U.ana, {})).totals.lines[0]?.value).toMatch(money("2.000"));
    expect(await refused(m.mobileCommissionStatus(db, U.ana, { id: C.rentRon, status: "collected" }))).toMatchObject({ status: 403 });
    await m.mobileCommissionStatus(client(U.admin), U.admin, { id: C.rentRon, status: "collected" });
    expect(mocks.tables["commissions"]!.find((r) => r["id"] === C.rentRon)).toMatchObject({ status: "collected", collected_at: null });
  });
});

describe("comisioane: raportul", () => {
  it("luna curentă: indicatorii, comparațiile și împărțirile de pe site", async () => {
    const m = await load();
    const report = await m.mobileCommissionReport(client(U.admin), U.admin, {}, NOW);
    expect(CommissionReport.parse(report)).toBeTruthy();
    expect(report).toMatchObject({ preset: "month", from: "2026-12-01", to: "2026-12-31", range: "01.12.2026 — 31.12.2026 · EUR", isAdmin: true, empty: null });
    expect(report.kpis.map((k) => k.label)).toEqual(["Comision agenție", "Suma agenților", "Tranzacții", "Comision mediu / tranzacție", "Încasat", "De încasat"]);
    expect(report.kpis[0]?.value).toMatch(money("4.000"));
    expect(report.kpis[0]?.previous).toMatch(/^vs\. perioada anterioară: \+100% \(\+2\.000\s(?:€|EUR)\)$/);
    expect(report.kpis[0]?.lastYear).toMatch(/^vs\. anul trecut: \+300% \(\+3\.000\s(?:€|EUR)\)$/);
    expect(report.kpis[2]).toMatchObject({ value: "2", previous: "vs. perioada anterioară: +100% (+1)", lastYear: "vs. anul trecut: +100% (+1)" });
    expect(report.kpis[3]?.value).toMatch(money("2.000"));
    expect(report.kpis[4]?.value).toMatch(money("3.000"));
    expect(report.kpis[5]?.value).toMatch(money("1.000"));
    expect(report.monthly.rows).toHaveLength(1);
    expect(report.monthly.rows[0]).toMatchObject({ currentShare: 100, lastYearShare: 25 });
    expect(report.breakdowns.map((b) => b.title)).toEqual(["Pe tip tranzacție", "Pe tip proprietate", "Clasament agenți"]);
    expect(report.breakdowns[0]?.rows.map((r) => [r.label, r.count, r.share])).toEqual([["Vânzare", 1, 100], ["Închiriere", 1, 33]]);
    expect(report.breakdowns[2]?.rows.map((r) => r.label)).toEqual(["Ana Pop"]);
    expect(report.agents[0]).toEqual({ value: "__all", label: "Toți agenții" });
    const ron = await m.mobileCommissionReport(client(U.admin), U.admin, { currency: "RON" }, NOW);
    expect(ron.kpis[0]?.value).toMatch(money("20.000", "RON"));
  });

  it("fiecare perioadă și perioada fără date", async () => {
    const m = await load();
    const db = client(U.admin);
    const week = await m.mobileCommissionReport(db, U.admin, { preset: "week" }, NOW);
    expect(week).toMatchObject({ from: "2026-12-14", to: "2026-12-20", empty: "Niciun comision în perioada aleasă." });
    expect(week.kpis[0]?.value).toMatch(money("0"));
    expect(week.kpis[0]?.lastYear).toMatch(/^vs\. anul trecut: — \(\+0\s(?:€|EUR)\)$/);
    expect(week.breakdowns[0]?.rows).toEqual([]);
    const year = await m.mobileCommissionReport(db, U.admin, { preset: "year" }, NOW);
    expect(year).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
    expect(year.kpis[0]?.value).toMatch(money("6.000"));
    expect(year.monthly.rows).toHaveLength(12);
    const custom = await m.mobileCommissionReport(db, U.admin, { preset: "custom", from: "2026-11-30", to: "2026-11-01" }, NOW);
    expect(custom).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(custom.kpis[0]?.value).toMatch(money("2.000"));
    expect((await m.mobileCommissionReport(db, U.admin, { preset: "year", agent: U.bogdan }, NOW)).kpis[0]?.value).toMatch(money("2.000"));
  });

  it("agentul vede doar cifrele lui, fără clasament", async () => {
    const m = await load();
    const mine = await m.mobileCommissionReport(client(U.bogdan), U.bogdan, { preset: "year", agent: U.ana }, NOW);
    expect(mine).toMatchObject({ isAdmin: false, agents: [] });
    expect(mine.kpis[0]?.value).toMatch(money("2.000"));
    expect(mine.breakdowns.map((b) => b.title)).toEqual(["Pe tip tranzacție", "Pe tip proprietate"]);
    expect((await m.mobileCommissionReport(client(U.bogdan), U.bogdan, {}, NOW)).empty).toBe("Niciun comision în perioada aleasă.");
  });
});

describe("obiective", () => {
  it("administratorul vede toate obiectivele agenției: fără date, parțial, îndeplinit și depășit", async () => {
    const m = await load();
    const board = await m.mobileGoals(client(U.admin), U.admin, NOW);
    expect(Goals.parse(board)).toBeTruthy();
    expect(board).toMatchObject({ canManage: true, empty: null });
    expect(board.meta).toEqual([{ label: "4 obiective", tone: "neutral" }, { label: "2 îndeplinite", tone: "success" }]);
    expect(board.summary.map((s) => [s.label, s.value])).toEqual([["Obiective active", "4"], ["Realizare medie", "63%"], ["Îndeplinite", "2"], ["Sub 50%", "1"]]);
    expect(board.periods.map((p) => [p.period, p.label, p.count])).toEqual([["2026-12", "decembrie 2026", "3 obiective"], ["2026-11", "noiembrie 2026", "1 obiectiv"]]);
    const [leads, viewings, deals] = board.periods[0]!.goals;
    // Cinci lead-uri în decembrie pe ora României (cel de la 00:30 pe 1 decembrie intră), din 10: parțial.
    expect(leads).toMatchObject({ metricLabel: "Lead-uri", who: "Toată agenția", pct: 50, percent: "50%", tone: "primary", realized: "5", target: "din 10" });
    expect(viewings).toMatchObject({ metricLabel: "Vizionări", who: "Ana Pop", pct: 0, tone: "warning", realized: "0", target: "din 4", manual: "Progres manual: 1" });
    expect(deals).toMatchObject({ metricLabel: "Tranzacții", who: "Bogdan Ilie", pct: 100, tone: "success", realized: "1", target: "din 1" });
    const over = board.periods[1]!.goals[0]!;
    expect(over).toMatchObject({ metricLabel: "Comision", pct: 100, tone: "success" });
    expect(over.realized).toMatch(money("7.000"));
    expect(over.target).toMatch(/^din 5\.000\s(?:€|EUR)$/);
    expect(board.defaults).toEqual({ metric: "leads", target: "10", period: "2026-12", userId: "" });
    expect(board.choices.metrics.map((c) => c.label)).toEqual(["Lead-uri", "Vizionări", "Proprietăți noi", "Tranzacții", "Comision"]);
    expect(board.choices.agents[0]).toEqual({ value: "", label: "Toată agenția" });
    expect(board.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("agentul vede obiectivele agenției și pe ale lui, fără setare; altă agenție și agenția fără obiective", async () => {
    const m = await load();
    const mine = await m.mobileGoals(client(U.ana), U.ana, NOW);
    expect(mine).toMatchObject({ canManage: false, key: null, choices: { metrics: [], agents: [] } });
    expect(mine.periods.flatMap((p) => p.goals.map((g) => g.id))).toEqual([G.leads, G.viewings, G.money]);
    const other = await m.mobileGoals(client(U.stranger), U.stranger, NOW);
    expect(other.periods.flatMap((p) => p.goals.map((g) => g.id))).toEqual([G.foreign]);
    expect(other.periods[0]?.goals[0]).toMatchObject({ realized: "1", target: "din 3", pct: 33 });
    mocks.tables["goals"] = [];
    const none = await m.mobileGoals(client(U.admin), U.admin, NOW);
    expect(none).toMatchObject({ periods: [], summary: [], meta: [], empty: { title: "Niciun obiectiv definit", description: "Adminul agenției poate defini ținte lunare pentru echipă." } });
  });

  it("setarea: doar administratorul, cu verificări; cererea repetată nu creează al doilea obiectiv", async () => {
    const m = await load();
    const input = { metric: "viewings", target: "8", period: "2027-01", userId: U.bogdan };
    expect(await refused(m.mobileGoalSave(client(U.ana), U.ana, { key: id(8000), ...input }))).toEqual({ status: 403, message: "Doar administratorul agenției poate seta obiective." });
    const db = client(U.admin);
    expect(await refused(m.mobileGoalSave(db, U.admin, { ...input, period: "ianuarie" }))).toEqual({ status: 422, message: "Perioada se scrie AAAA-LL, de exemplu 2026-12." });
    expect(await refused(m.mobileGoalSave(db, U.admin, { ...input, metric: "noroc" }))).toEqual({ status: 422, message: "Alege indicatorul." });
    expect(await refused(m.mobileGoalSave(db, U.admin, { ...input, target: "multe" }))).toEqual({ status: 422, message: "Ținta trebuie să fie un număr pozitiv." });
    expect(await refused(m.mobileGoalSave(db, U.admin, { ...input, userId: U.stranger }))).toEqual({ status: 422, message: "Agentul nu face parte din agenție." });
    expect(mocks.writes).toEqual([]);
    const key = id(8001);
    expect(await m.mobileGoalSave(db, U.admin, { key, ...input })).toEqual({ id: key, message: "Obiectivul a fost creat.", repeated: false });
    expect(await m.mobileGoalSave(db, U.admin, { key, ...input })).toEqual({ id: key, message: "Obiectivul a fost creat.", repeated: true });
    expect(mocks.tables["goals"]!.filter((g) => g["id"] === key)).toEqual([{ id: key, metric: "viewings", target: 8, period: "2027-01", user_id: U.bogdan, organization_id: ORG.mine, created_by: U.admin }]);
    expect(await m.mobileGoalSave(db, U.admin, { id: G.leads, metric: "leads", target: "20", period: "2026-12", userId: "", progress: "3" })).toEqual({ id: G.leads, message: "Obiectivul a fost actualizat.", repeated: false });
    expect(mocks.tables["goals"]!.find((g) => g["id"] === G.leads)).toMatchObject({ target: 20, progress: 3, user_id: null });
    expect((await m.mobileGoals(db, U.admin, NOW)).periods.find((p) => p.period === "2026-12")?.goals[0]).toMatchObject({ pct: 25, manual: "Progres manual: 3" });
    expect(await refused(m.mobileGoalSave(db, U.admin, { id: G.foreign, ...input }))).toEqual({ status: 404, message: "Obiectivul nu a fost găsit." });
  });
});

describe("rapoarte", () => {
  const data = () => ({
    properties: mocks.tables["properties"]!.filter((r) => r["organization_id"] === ORG.mine), leads: mocks.tables["leads"]!.filter((r) => r["organization_id"] === ORG.mine),
    activities: mocks.tables["activities"]!, profiles: mocks.tables["profiles"]!.filter((r) => r["organization_id"] === ORG.mine),
  }) as never;

  it("ultimele 6 luni (implicit): cifrele paginii de pe site", async () => {
    const m = await load();
    const report = await m.mobileReports(client(U.admin), U.admin, {}, NOW);
    expect(Reports.parse(report)).toBeTruthy();
    expect(report).toMatchObject({ period: "6months", agentId: "all", source: "all", txKind: "all", range: "15.06.2026 – 15.12.2026" });
    expect(report.kpis).toEqual([
      { label: "Proprietăți active", value: "2", hint: "2 noi în perioadă", tone: "neutral" },
      { label: "Lead-uri noi", value: "6", hint: "3 calificate", tone: "primary" },
      { label: "Rată conversie", value: "33%", hint: "2 câștigate · 1 pierdute", tone: "success" },
      { label: "Vândute / Închiriate", value: "1 / 0", hint: "1 expirate", tone: "info" },
    ]);
    expect(report.charts.map((c) => c.title)).toEqual(["Proprietăți după status", "Lead-uri după sursă", "Funnel lead-uri pe etape"]);
    expect(report.charts[0]?.rows).toEqual([{ label: "Activ", value: "2", share: 100 }, { label: "Vândut", value: "1", share: 50 }, { label: "Expirat", value: "1", share: 50 }]);
    expect(report.charts[1]?.rows.map((r) => [r.label, r.value])).toEqual([["site", "4"], ["storia", "1"], ["necunoscut", "1"]]);
    expect(report.charts[2]?.rows.map((r) => [r.label, r.value])).toEqual([["Nou", "2"], ["Calificat", "1"], ["Pierdut", "1"], ["Câștigat", "2"]]);
    // Apelul de luni 01:30 (ora României) intră în săptămâna lui, nu în cea dinainte.
    expect(report.weeks.rows.map((w) => [w.values, w.total])).toEqual([[[0, 0, 1, 0], "1"], [[1, 0, 0, 0], "1"]]);
    expect(report.weeks.series).toEqual(["Apeluri", "Întâlniri", "Vizionări", "Task-uri"]);
    expect(report.agents.columns).toEqual(["Proprietăți", "Lead-uri", "Vizionări", "Activități", "Tranzacții"]);
    expect(report.agents.rows.map((a) => [a.name, a.values])).toEqual([["Dana", [0, 0, 0, 0, 0]], ["Ana", [1, 4, 0, 2, 0]], ["Bogdan", [3, 2, 1, 1, 2]]]);
    expect(report.choices.sources.map((s) => s.value)).toEqual(["all", "site", "storia"]);
    // Aceleași numere ca funcția pe care o folosește pagina de pe site.
    const web = reportSummary(data(), { period: "6months", from: "", to: "", agentId: "all", source: "all", txKind: "all" }, NOW, romaniaClock);
    expect(report.kpis.map((k) => k.value)).toEqual([String(web.active), String(web.newLeads), `${web.conversion}%`, `${web.sold} / ${web.rented}`]);
    expect(report.agents.rows.map((a) => a.values)).toEqual(web.perAgent.map((a) => [a.proprietati, a.leaduri, a.vizionari, a.activitati, a.tranzactii]));
  });

  it("fiecare perioadă, filtrele și perioada fără date", async () => {
    const m = await load();
    const db = client(U.admin);
    const month = await m.mobileReports(db, U.admin, { period: "month" }, NOW);
    expect(month.range).toBe("15.11.2026 – 15.12.2026");
    expect(month.kpis[1]).toMatchObject({ value: "5", hint: "2 calificate" });
    expect(month.kpis[0]?.hint).toBe("1 noi în perioadă");
    expect((await m.mobileReports(db, U.admin, { period: "3months" }, NOW)).kpis[0]?.hint).toBe("2 noi în perioadă");
    const year = await m.mobileReports(db, U.admin, { period: "year" }, NOW);
    expect(year.range).toBe("15.12.2025 – 15.12.2026");
    expect(year.weeks.rows).toHaveLength(3);
    const custom = await m.mobileReports(db, U.admin, { period: "custom", from: "2026-11-01", to: "2026-11-30" }, NOW);
    expect(custom.kpis[1]).toMatchObject({ value: "1", hint: "1 calificate" });
    expect(custom.kpis[2]).toMatchObject({ value: "100%" });
    const agent = await m.mobileReports(db, U.admin, { agentId: U.ana, source: "storia", txKind: "sale" }, NOW);
    expect(agent.kpis.map((k) => k.value)).toEqual(["0", "1", "0%", "1 / 0"]);
    const empty = await m.mobileReports(db, U.admin, { period: "custom", from: "2020-01-01", to: "2020-01-31" }, NOW);
    expect(empty.kpis[1]).toMatchObject({ value: "0", hint: "0 calificate" });
    expect(empty.kpis[2]?.value).toBe("0%");
    expect(empty.charts[1]).toMatchObject({ rows: [], empty: "Niciun lead în perioada aleasă." });
    expect(empty.weeks).toMatchObject({ rows: [], empty: "Nicio activitate în perioada aleasă." });
    const other = await m.mobileReports(client(U.stranger), U.stranger, {}, NOW);
    expect(other.kpis.map((k) => k.value)).toEqual(["1", "1", "0%", "0 / 0"]);
    expect(other.agents.rows.map((a) => a.name)).toEqual(["Străin"]);
  });

  it("ceasul României dă aceleași perioade ca ceasul browserului unui agent din România", () => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const same = zonedClock(zone);
    for (const at of ["2026-03-29T00:30:00.000Z", "2026-03-31T21:59:59.123Z", "2026-10-25T00:30:00.000Z", "2026-12-15T10:00:00.000Z", "2027-01-01T00:00:00.000Z"]) {
      const date = new Date(at);
      expect(same.parts(date)).toEqual(localClock.parts(date));
      for (const period of ["month", "3months", "6months", "year"] as const) expect(periodBounds(period, "", "", date, same).start.toISOString()).toBe(periodBounds(period, "", "", date, localClock).start.toISOString());
      expect(weekKey(date, same)).toBe(weekKey(date, localClock));
    }
    expect(romaniaClock.parts(new Date("2026-11-30T22:30:00.000Z"))).toMatchObject({ year: 2026, month: 11, day: 1, hours: 0, minutes: 30 });
    expect(romaniaClock.make(2026, 11, 1).toISOString()).toBe("2026-11-30T22:00:00.000Z");
    expect(romaniaClock.make(2026, 6, 1).toISOString()).toBe("2026-06-30T21:00:00.000Z");
    // 31 martie minus o lună dă „31 februarie”, adică 3 martie, exact ca `setMonth` în browser.
    expect(romaniaClock.parts(periodBounds("month", "", "", new Date("2026-03-31T09:00:00.000Z"), romaniaClock).start)).toMatchObject({ month: 2, day: 3, hours: 12 });
  });
});

describe("agenția inactivă", () => {
  it("nu primește nimic și nu scrie nimic", async () => {
    const m = await load();
    const { apiError } = await import("@/lib/api-route");
    mocks.active.mockRejectedValue(apiError(403, "Contul agenției este suspendat."));
    const db = client(U.admin);
    const runs = [
      () => m.mobileCommissions(db, U.admin, {}), () => m.mobileCommission(db, U.admin, C.sale), () => m.mobileCommissionForm(db, U.admin, {}),
      () => m.mobileCommissionSave(db, U.admin, { key: id(9000), values: values({ agentId: U.ana }) }), () => m.mobileCommissionStatus(db, U.admin, { id: C.sale, status: "cancelled" }),
      () => m.mobileCommissionReport(db, U.admin, {}, NOW), () => m.mobileGoals(db, U.admin, NOW), () => m.mobileGoalSave(db, U.admin, { key: id(9001), metric: "leads", target: "1", period: "2026-12", userId: "" }),
      () => m.mobileReports(db, U.admin, {}, NOW),
    ];
    for (const [i, run] of runs.entries()) expect(await refused(run()), `operația ${i}`).toMatchObject({ status: 403 });
    expect(mocks.writes).toEqual([]);
    expect(mocks.ensure).not.toHaveBeenCalled();
    expect(mocks.rate).not.toHaveBeenCalled();
  });
});
