/**
 * Pornirea, programarea și reluarea unui newsletter — nucleele acțiunilor din SuperAdmin → Newsletter, chemate și de
 * aplicația de telefon. Cine cheamă a verificat deja că utilizatorul este superadmin; regulile trimiterii (cine
 * primește, fără dubluri, ce stare permite pornirea) sunt în baza de date.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { parseAnnouncementSections } from "./sections";
import { placeholderErrors } from "./templates";

type Db = SupabaseClient<Database>;
export type AnnouncementCounts = { total: number; pending: number; sent: number; failed: number; skipped: number };

/** NW2 — un newsletter cu texte de completat rămase din model nu se programează și nu se trimite. */
export async function assertAnnouncementFilledIn(supabase: Db, id: string): Promise<void> {
  const { data } = await supabase.from("agency_announcements").select("subject, sections").eq("id", id).maybeSingle();
  const row = data as { subject?: string; sections?: unknown } | null;
  const problem = row ? placeholderErrors(row.subject ?? "", parseAnnouncementSections(row.sections))[0] : undefined;
  if (problem) throw new Error(problem);
}

export async function startAnnouncementCore(supabase: Db, id: string) {
  await assertAnnouncementFilledIn(supabase, id);
  const { data: counts, error } = await supabase.rpc("agency_announcement_send", { _id: id });
  if (error) throw new Error(error.message || "Trimiterea nu a putut porni.");
  const { runAnnouncements } = await import("./worker.server");
  const run = await runAnnouncements({ budgetMs: 20_000 }).catch(() => null);
  return { counts: counts as AnnouncementCounts, firstRun: run };
}

export async function scheduleAnnouncementCore(supabase: Db, id: string, at: string) {
  await assertAnnouncementFilledIn(supabase, id);
  const { error } = await supabase.rpc("agency_announcement_schedule", { _id: id, _at: at });
  if (error) throw new Error(error.message || "Programarea nu a putut fi salvată.");
  return { ok: true };
}

export async function kickAnnouncementsCore() {
  const { runAnnouncements } = await import("./worker.server");
  return runAnnouncements({ budgetMs: 20_000 });
}
