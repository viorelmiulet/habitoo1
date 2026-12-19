/** Căutarea de localități în nomenclatorul SIRUTA, comună extensiei și aplicației de telefon. */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { filterSuggestions, toSuggestions } from "@/lib/locality-suggestions";
import { normalizeRoName, prettyUatName, titleCaseRo } from "@/lib/ro-normalize";

type Db = SupabaseClient<Database>;

export type LocalityHit = {
  siruta_code: number;
  name: string;
  type: string;
  uat_siruta_code: number;
  uat_name: string;
  county_siruta_code: number;
  county: string | null;
  postal_code: string | null;
};

export async function searchLocalities(db: Db, q: string): Promise<LocalityHit[]> {
  const term = normalizeRoName(q);
  const { data, error } = await db.from("ro_localities")
    .select("siruta_code,name,type,uat_siruta_code,postal_code,county_siruta_code,ro_uats!inner(name,type)")
    .eq("active", true).ilike("normalized_name", `%${term.replace(/[%_]/g, "")}%`).limit(200);
  if (error) throw error;
  const counties = new Map<number, string>();
  const codes = [...new Set((data ?? []).map((r) => r.county_siruta_code))];
  if (codes.length) {
    const { data: cs } = await db.from("ro_counties").select("siruta_code,name").in("siruta_code", codes);
    for (const c of cs ?? []) counties.set(c.siruta_code, titleCaseRo(prettyUatName(c.name)));
  }
  const byCode = new Map((data ?? []).map((r) => [r.siruta_code, r]));
  const rows = (data ?? []).map((r) => {
    const raw = (r as unknown as { ro_uats: { name: string; type: string } | { name: string; type: string }[] }).ro_uats;
    const uat = Array.isArray(raw) ? raw[0] : raw;
    return { sirutaCode: r.siruta_code, rawName: r.name, type: r.type, uatSirutaCode: r.uat_siruta_code, uatName: uat?.name ?? "", uatType: uat?.type ?? null, postalCode: r.postal_code };
  });
  return filterSuggestions(toSuggestions(rows), q, 20).map((s) => {
    const county_siruta_code = byCode.get(s.sirutaCode)!.county_siruta_code;
    return { siruta_code: s.sirutaCode, name: s.name, type: s.type, uat_siruta_code: s.uatSirutaCode, uat_name: s.uatName, county_siruta_code, county: counties.get(county_siruta_code) ?? null, postal_code: s.postalCode };
  });
}
