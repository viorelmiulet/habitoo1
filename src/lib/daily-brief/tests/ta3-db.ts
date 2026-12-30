/**
 * TA3 — proba „ca în producție” pentru „Top acțiuni” la o agenție foarte mare. Pornește de la baza de probă TA1 (aceleași
 * politici de acces, citite din baza reală) și adaugă ce lipsea acolo și făcea proba locală mult mai rapidă decât serverul:
 *  - PostgreSQL 17, ca baza reală (în 18, funcțiile SQL din politici își păstrează planul între apeluri și costă mult mai puțin);
 *  - `auth.uid()` exact ca în producție, cu utilizatorul citit din tokenul JSON (`request.jwt.claims`) la fiecare apel;
 *  - tabelul de anunțuri cu toate cele 142 de coloane și cu rânduri de mărimea celor reale (aproximativ 4,8 KB ca JSON);
 *  - indexurile reale ale pozelor;
 *  - serverul de baze de date ținut pe două procesoare, ca cererile pornite deodată să își împartă timpul.
 * Numai date inventate; nimic de aici nu atinge o bază de date reală.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import type postgres from "postgres";

/** Coloanele reale ale tabelului de anunțuri: nume și tip (fără valori). */
const PROPERTY_COLUMNS = `reference:text external_id:text category:text negotiable:bool bedrooms:int utilities:arr address:text street:text street_number:text source:text commission:text
vat_included:bool collaboration:bool created_by:uuid updated_by:uuid tags:arr published_at:ts last_activity_at:ts county_siruta_code:int uat_siruta_code:int locality_siruta_code:int comfort:text
destination:text kitchens:int terraces:int orientation:text renovation_year:int bathroom_window:bool open_kitchen:bool pet_friendly:bool key_in_agency:bool total_usable_surface:num balcony_surface:num
terrace_surface:num garden_surface:num construction_stage:text building_type:text building_structure:text seismic_risk:text has_basement:bool has_semi_basement:bool has_ground_floor:bool has_attic:bool
has_loft:bool recessed_floors:int cooling_systems:arr finish_state:text insulation:arr wall_finishes:arr floor_finishes:arr windows:arr blinds:arr shutters:arr entry_door:arr interior_doors:arr
additional_spaces:arr metering:arr appliances:arr street_arrangement:arr views:arr misc_features:arr sale_currency:text rent_currency:text collab_commission_percent:num collab_terms:text archived_by:uuid
pre_archive_status:text storia_auto_renew:bool? postal_code:text postal_code_source:text postal_code_resolved_at:ts postal_code_resolved_from:text energy_class:text is_exclusive:bool? address_building:text
address_staircase:text address_apartment:text deleted_by:uuid pre_delete_status:text collaboration_opted_out:bool flood_risk:bool? land_classification:text development_id:uuid market:text
cloned_from_property_id:uuid development_withdrawn_at:ts public_slug:text external_reference:text video_url:text virtual_tour_url:text street_frontage:num collaboration_imported:bool commercial_location:text`;
const TYPES: Record<string, string> = {
  text: "text", int: "integer", num: "numeric", uuid: "uuid", ts: "timestamptz", "bool?": "boolean", bool: "boolean NOT NULL DEFAULT false", arr: "text[] NOT NULL DEFAULT '{}'",
};

/** Ce are baza reală în plus față de proba TA1. Politicile rămân cele din TA1, adică cele reale. */
export const TA3_PRODUCTION = `
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
ALTER ROLE anon SET statement_timeout = '3s';
${PROPERTY_COLUMNS.split(/\s+/).map((spec) => { const [name, type] = spec.split(":"); return `ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS ${name} ${TYPES[type ?? "text"]};`; }).join("\n")}
CREATE UNIQUE INDEX property_images_property_source_url_unique ON public.property_images (property_id, source_url) WHERE source_url IS NOT NULL;
CREATE UNIQUE INDEX property_images_one_floor_plan ON public.property_images (property_id) WHERE is_floor_plan;
CREATE UNIQUE INDEX user_roles_user_id_role_key2 ON public.user_roles (user_id, role);
-- Rânduri de mărimea celor reale: descriere de aproximativ 1.100 de caractere, fără note interne, cu adresă și referințe.
UPDATE public.properties SET description = repeat('Descriere inventată a apartamentului, cu finisaje bune și vedere liberă. ', 15), internal_notes = NULL,
  reference = 'INV-' || right(id::text, 6), address = 'Strada Inventată ' || right(id::text, 4), street = 'Strada Inventată', street_number = right(id::text, 2),
  public_slug = 'apartament-inventat-' || right(id::text, 8), source = 'manual', comfort = '1', destination = 'residential', orientation = 'sud', energy_class = 'B',
  utilities = ARRAY['curent','apa','canalizare','gaz'], views = ARRAY['oras'], appliances = ARRAY['frigider','aragaz','masina de spalat'], windows = ARRAY['termopan'],
  created_by = assigned_to, updated_by = assigned_to, published_at = created_at, last_activity_at = updated_at;

ANALYZE;
`;

/** Migrarea TA3, din `drizzle/migrations` după aplicare sau din `supabase/` cât încă așteaptă. */
export function ta3MigrationSql(): string {
  const applied = readdirSync("drizzle/migrations").filter((name) => /^\d+_ta3_.*\.sql$/.test(name)).sort().map((name) => `drizzle/migrations/${name}`);
  const waiting = existsSync("supabase") ? readdirSync("supabase").filter((name) => /^ta3_.*\.sql$/.test(name)).sort().map((name) => `supabase/${name}`) : [];
  return [...applied, ...waiting].map((file) => readFileSync(file, "utf8").replaceAll("--> statement-breakpoint", "")).join("\n");
}

/**
 * Ține serverul de baze de date pe primele `cpus` procesoare. Se cheamă înainte de a deschide sesiunile de lucru:
 * fiecare sesiune nouă moștenește limita. Întoarce false când limita nu a putut fi pusă (proba rulează atunci nelimitată).
 */
export async function ta3LimitCpus(root: postgres.Sql, cpus: number): Promise<boolean> {
  try {
    const [row] = await root.unsafe("SELECT pg_backend_pid() AS pid");
    const pid = Number((row as unknown as { pid: number }).pid);
    const parent = Number(readFileSync(`/proc/${pid}/stat`, "utf8").split(") ").pop()?.split(" ")[1]);
    if (!parent) return false;
    const list = `0-${cpus - 1}`;
    return [parent, pid].every((id) => spawnSync("taskset", ["-a", "-cp", list, String(id)], { encoding: "utf8" }).status === 0);
  } catch { return false; }
}
