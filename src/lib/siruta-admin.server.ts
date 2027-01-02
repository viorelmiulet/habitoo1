/**
 * SuperAdmin → Nomenclator localități: starea nomenclatorului și importul lui. Cine cheamă a verificat deja dreptul
 * (importul: numai superadmin). Pagina de pe site și aplicația de telefon trec pe aici.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { NomenclatureStats, SirutaImportResult } from "@/lib/siruta.functions";

export async function nomenclatureStatsCore(supabase: SupabaseClient<Database>): Promise<NomenclatureStats> {    const [counties, uats, localities, meta] = await Promise.all([
      supabase.from("ro_counties").select("id", { count: "exact", head: true }),
      supabase.from("ro_uats").select("id", { count: "exact", head: true }),
      supabase.from("ro_localities").select("id", { count: "exact", head: true }),
      supabase.from("ro_nomenclature_meta").select("*").eq("id", "siruta").maybeSingle(),
    ]);

    return {
      counties: counties.count ?? 0,
      uats: uats.count ?? 0,
      localities: localities.count ?? 0,
      version: meta.data?.version ?? null,
      importedAt: meta.data?.imported_at ?? null,
      sourceUrl: meta.data?.source_url ?? null,
    };
}

export async function importSirutaCore(actorId: string, origin: string): Promise<SirutaImportResult> {
    const [{ supabaseAdmin }, importer] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("@/lib/siruta-import.server"),
    ]);

    const summary = await importer.importSirutaNomenclature(supabaseAdmin, origin);
    const backfill = await importer.backfillPropertySiruta(supabaseAdmin);

    await supabaseAdmin.from("audit_logs").insert({
      organization_id: null,
      actor_id: actorId,
      action: "nomenclature.imported",
      entity: "ro_nomenclature",
      new_values: { ...summary, properties_migrated: backfill.migrated },
    } as never);

    return {
      ...summary,
      propertiesChecked: backfill.checked,
      propertiesMigrated: backfill.migrated,
    };
}
