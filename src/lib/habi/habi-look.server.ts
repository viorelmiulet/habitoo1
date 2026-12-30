/**
 * HB2 — salvarea alegerii lui Habi. Scrie numai rândul utilizatorului conectat (clientul lui, sub RLS);
 * valorile sunt verificate și de constrângerile tabelului `user_habi_looks`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { habiChoiceFromRow, habiNameColumn, habiNameOr, type HabiChoice, type HabiSaveInput } from "./habi-look";

type Db = SupabaseClient<Database>;
const COLUMNS = "model, color, face, name, chosen_at";

export async function readHabiChoice(supabase: Db, userId: string): Promise<HabiChoice> {
  const { data, error } = await supabase.from("user_habi_looks").select(COLUMNS).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Alegerea nu a putut fi citită.");
  return habiChoiceFromRow(data);
}

/**
 * Prima alegere („Așa îl vreau”, „Îl aleg mai târziu”) nu suprascrie un răspuns dat deja din altă filă:
 * rândul se inserează numai dacă lipsește, iar răspunsul întoarce ce a rămas salvat.
 */
export async function saveHabiChoice(supabase: Db, userId: string, input: HabiSaveInput, now: Date = new Date()): Promise<HabiChoice> {
  const values: { model: string | null; color: string | null; face: string | null } = input.kind === "look"
    ? { model: input.look.m, color: input.look.c, face: input.look.f }
    : { model: null, color: null, face: null };
  // Numele se scrie numai când cererea îl aduce: o aplicație de telefon instalată salvează aspectul fără el.
  const named: { name?: string | null } = input.kind !== "later" && input.name !== undefined ? { name: input.name === null ? null : habiNameColumn(input.name) } : {};
  const row: Database["public"]["Tables"]["user_habi_looks"]["Insert"] = { user_id: userId, ...values, ...named, chosen_at: now.toISOString() };
  const firstOnly = input.kind === "later" || (input.kind === "look" && input.first);
  const { error } = await supabase
    .from("user_habi_looks")
    .upsert(row, { onConflict: "user_id", ignoreDuplicates: firstOnly });
  if (error) throw new Error("Alegerea nu a putut fi salvată.");
  return readHabiChoice(supabase, userId);
}

/** Numele asistentului pentru conversație: valoare verificată din nou la citire; la orice eroare, „Habi”. */
export async function readHabiName(supabase: Db, userId: string): Promise<string> {
  const { data, error } = await supabase.from("user_habi_looks").select("name").eq("user_id", userId).maybeSingle();
  return habiNameOr(error ? null : data?.name);
}
