// Citirea rândurilor pentru Rapoarte și Obiective, aceeași pe site și pe telefon: toate rândurile pe care le vede cel
// care cere, pagină cu pagină, în ordinea cheii. Modul fără secrete, folosit și în browser; cifrele le socotesc
// `reports-summary.ts` și `goals-progress.ts`.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import type { GoalData } from "@/lib/goals-progress";
import type { ReportData } from "@/lib/reports-summary";

type Db = SupabaseClient<Database>;
type Page<T> = (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>;

/** Câte rânduri se cer o dată; baza de date nu dă mai mult de atât într-un răspuns. */
export const RESULT_PAGE_ROWS = 1000;
/** Câte rânduri citește cel mult un raport dintr-un tabel; peste atât cifrele ar cere un calcul în baza de date. */
export const RESULT_ROWS_CAP = 50_000;

/**
 * Toate rândurile, în ordinea dată de cerere. O pagină care nu poate fi citită oprește totul cu eroarea ei: cifrele
 * nu se socotesc niciodată din rânduri incomplete. Înaintează cu numărul de rânduri primite, deci nu sare și nu
 * repetă rânduri nici dacă baza de date dă pagini mai scurte decât cele cerute.
 */
export async function readAllRows<T>(page: Page<T>): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < RESULT_ROWS_CAP) {
    const { data, error } = await page(rows.length, rows.length + RESULT_PAGE_ROWS - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
  }
  return rows;
}

/** Rândurile paginii Rapoarte → „Rezumat”. */
export async function readReportData(db: Db): Promise<ReportData> {
  const [properties, leads, activities, profiles] = await Promise.all([
    readAllRows((a, b) => db.from("properties").select("id,status,assigned_to,transaction_kind,created_at,updated_at").order("id").range(a, b)),
    readAllRows((a, b) => db.from("leads").select("id,stage,source,assigned_to,created_at").order("id").range(a, b)),
    readAllRows((a, b) => db.from("activities").select("id,kind,assigned_to,starts_at").order("id").range(a, b)),
    db.from("profiles").select("id,full_name"),
  ]);
  return { properties, leads, activities, profiles: profiles.data ?? [] };
}

/** Intervalul care acoperă toate lunile cu obiective; `null` când nu există niciuna validă. */
export function goalWindow(goals: { period: string }[], rangeOf: (period: string) => { start: Date; end: Date }) {
  const ranges = goals.map((g) => rangeOf(g.period)).filter((r) => Number.isFinite(r.start.getTime()) && Number.isFinite(r.end.getTime()));
  if (ranges.length === 0) return null;
  return {
    from: new Date(Math.min(...ranges.map((r) => r.start.getTime()))).toISOString(),
    to: new Date(Math.max(...ranges.map((r) => r.end.getTime()))).toISOString(),
  };
}

/** Rândurile din care se socotește progresul obiectivelor. Se citesc doar lunile cu obiective: aceleași cifre, mai puține rânduri. */
export async function readGoalData(db: Db, window: { from: string; to: string } | null): Promise<GoalData> {
  if (!window) return { properties: [], leads: [], activities: [] };
  const { from, to } = window;
  const [properties, leads, activities] = await Promise.all([
    readAllRows((a, b) => db.from("properties").select("id,created_at,assigned_to").gte("created_at", from).lt("created_at", to).order("id").range(a, b)),
    readAllRows((a, b) => db.from("leads").select("id,created_at,assigned_to,stage,value").gte("created_at", from).lt("created_at", to).order("id").range(a, b)),
    readAllRows((a, b) => db.from("activities").select("id,starts_at,assigned_to,kind").gte("starts_at", from).lt("starts_at", to).order("id").range(a, b)),
  ]);
  return { properties, leads, activities };
}
