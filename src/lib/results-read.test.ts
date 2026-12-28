// FX1 — Rapoarte și Obiective citesc toate rândurile, pe pagini. Agenție fictivă, bază simulată în memorie, fără rețea.
import { describe, expect, it } from "vitest";

import { goalRealized, periodRange } from "@/lib/goals-progress";
import { reportSummary, type ReportData } from "@/lib/reports-summary";
import { goalWindow, readAllRows, readGoalData, readReportData, RESULT_PAGE_ROWS } from "@/lib/results-read";

type Row = Record<string, unknown>;
const NOW = new Date("2026-12-15T10:00:00.000Z");
const FILTERS = { period: "6months" as const, from: "", to: "", agentId: "all", source: "all", txKind: "all" };
const pad = (n: number) => String(n).padStart(5, "0");

/** Un PostgREST mic: ordonare, filtre de dată, pagini de cel mult `cap` rânduri și o pagină care poate eșua. */
function fakeDb(tables: Record<string, Row[]>, options: { cap?: number; failAt?: { table: string; from: number } } = {}) {
  const calls: { table: string; from: number; to: number; ordered: boolean }[] = [];
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let order: string | null = null;
    let window: [number, number] | null = null;
    const run = () => {
      const all = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      const sorted = order ? [...all].sort((a, b) => (String(a[order!]) < String(b[order!]) ? -1 : 1)) : all;
      if (!window) return { data: sorted.slice(0, options.cap ?? RESULT_PAGE_ROWS), error: null };
      calls.push({ table, from: window[0], to: window[1], ordered: order !== null });
      if (options.failAt && options.failAt.table === table && options.failAt.from === window[0]) return { data: null, error: { message: "upstream timeout" } };
      return { data: sorted.slice(window[0], Math.min(window[1] + 1, window[0] + (options.cap ?? RESULT_PAGE_ROWS))), error: null };
    };
    const chain: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
      select: () => chain,
      order: (column: string) => { order = column; return chain; },
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      gte: (c: string, v: string) => { filters.push((r) => String(r[c]) >= v); return chain; },
      lt: (c: string, v: string) => { filters.push((r) => String(r[c]) < v); return chain; },
    };
    return chain;
  };
  return { db: { from } as never, calls };
}

/** Agenția fictivă „Casa Model”: proprietăți create în ultimele luni, împărțite între doi agenți. */
function agency(count: number) {
  const properties = Array.from({ length: count }, (_, i) => ({
    // Cheile sunt puse în tabel amestecat, ca ordinea stabilă să vină din cerere, nu din întâmplare.
    id: `p-${pad((i * 7919) % count)}`,
    status: i % 5 === 0 ? "sold" : i % 7 === 0 ? "rented" : "active",
    assigned_to: i % 2 === 0 ? "ana" : "bogdan",
    transaction_kind: i % 3 === 0 ? "rent" : "sale",
    created_at: new Date(Date.UTC(2026, 10, 1 + (i % 28), 9)).toISOString(),
    updated_at: new Date(Date.UTC(2026, 11, 1 + (i % 10), 9)).toISOString(),
  }));
  const leads = Array.from({ length: 1300 }, (_, i) => ({ id: `l-${pad(i)}`, stage: i % 4 === 0 ? "won" : "new", source: i % 2 ? "site" : "telefon", assigned_to: "ana", created_at: "2026-11-20T10:00:00.000Z", value: 100 }));
  const activities = Array.from({ length: 40 }, (_, i) => ({ id: `a-${pad(i)}`, kind: i % 2 ? "viewing" : "call", assigned_to: "bogdan", starts_at: "2026-12-02T10:00:00.000Z" }));
  const profiles = [{ id: "ana", full_name: "Ana Model" }, { id: "bogdan", full_name: "Bogdan Exemplu" }];
  return { properties, leads, activities, profiles };
}
/** Aceleași rânduri citite dintr-o singură cerere, în ordinea cheii (ordinea feliilor din grafic urmează ordinea rândurilor). */
const byId = <T extends { id: string }>(rows: T[]) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));
const whole = (tables: ReturnType<typeof agency>): ReportData => ({ ...tables, properties: byId(tables.properties), leads: byId(tables.leads), activities: byId(tables.activities) }) as unknown as ReportData;
const ids = (rows: unknown[]) => rows.map((r) => (r as { id: string }).id);

describe("citirea pe pagini pentru Rapoarte și Obiective", () => {
  it("2.436 de proprietăți: total corect, fără rânduri repetate sau lipsă, în ordine stabilă", async () => {
    const tables = agency(2436);
    const { db, calls } = fakeDb(tables);
    const data = await readReportData(db);
    expect(data.properties).toHaveLength(2436);
    expect(new Set(ids(data.properties)).size).toBe(2436);
    expect(ids(data.properties)).toEqual([...ids(tables.properties)].sort());
    expect(data.leads).toHaveLength(1300);
    expect(data.activities).toHaveLength(40);
    expect(calls.filter((c) => c.table === "properties").map((c) => [c.from, c.to])).toEqual([[0, 999], [1000, 1999], [2000, 2999], [2436, 3435]]);
    expect(calls.every((c) => c.ordered)).toBe(true);

    // Cifrele paginii sunt cele socotite din toate rândurile, nu din primele 1.000.
    const summary = reportSummary(data, FILTERS, NOW);
    const expected = reportSummary(whole(tables), FILTERS, NOW);
    expect(summary).toEqual(expected);
    expect(summary.active + summary.sold + summary.rented).toBe(2436);
    const truncated = reportSummary({ ...whole(tables), properties: whole(tables).properties.slice(0, 1000) }, FILTERS, NOW);
    expect(truncated.active).toBeLessThan(summary.active);
  });

  it("o pagină care eșuează oprește citirea cu eroarea ei, fără cifre incomplete", async () => {
    const { db } = fakeDb(agency(2436), { failAt: { table: "properties", from: 1000 } });
    await expect(readReportData(db)).rejects.toEqual({ message: "upstream timeout" });
    const { db: goalsDb } = fakeDb(agency(2436), { failAt: { table: "leads", from: 1000 } });
    await expect(readGoalData(goalsDb, { from: "2026-11-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" })).rejects.toEqual({ message: "upstream timeout" });
  });

  it("sub 1.000 de rânduri: aceleași cifre ca la citirea dintr-o singură cerere", async () => {
    const tables = agency(640);
    tables.leads.length = 300;
    const { db, calls } = fakeDb(tables);
    const data = await readReportData(db);
    expect(reportSummary(data, FILTERS, NOW)).toEqual(reportSummary(whole(tables), FILTERS, NOW));
    expect(data.properties).toHaveLength(640);
    expect(calls.filter((c) => c.table === "properties").map((c) => c.from)).toEqual([0, 640]);
  });

  it("pagini mai scurte decât cele cerute nu pierd și nu repetă rânduri", async () => {
    const tables = agency(2436);
    const { db } = fakeDb(tables, { cap: 500 });
    const data = await readReportData(db);
    expect(ids(data.properties)).toEqual([...ids(tables.properties)].sort());
    expect(await readAllRows(async () => ({ data: null, error: null }))).toEqual([]);
  });

  it("obiectivele: se citesc toate rândurile din lunile cu obiective, iar progresul este cel din toate rândurile", async () => {
    const tables = agency(2436);
    const goals = [{ metric: "new_properties", period: "2026-11", user_id: null, target: 3000 }, { metric: "new_properties", period: "2026-12", user_id: "ana", target: 10 }, { metric: "leads", period: "nevalid", user_id: null, target: 1 }];
    const window = goalWindow(goals, periodRange);
    expect(window).toEqual({ from: periodRange("2026-11").start.toISOString(), to: periodRange("2026-12").end.toISOString() });
    const { db } = fakeDb(tables);
    const data = await readGoalData(db, window);
    expect(data.properties).toHaveLength(2436);
    expect(goalRealized(goals[0]!, data)).toBe(goalRealized(goals[0]!, tables));
    expect(goalRealized(goals[0]!, data)).toBe(2436);

    expect(goalWindow([], periodRange)).toBeNull();
    const { db: untouched, calls } = fakeDb(tables);
    expect(await readGoalData(untouched, null)).toEqual({ properties: [], leads: [], activities: [] });
    expect(calls).toEqual([]);
  });
});
