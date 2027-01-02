/** SuperAdmin → Nomenclator localități: starea listei de locații Imobiliare.ro (citire cu clientul celui care cheamă). */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ImobiliareLocationStats } from "@/lib/imobiliare-locations.functions";

export async function imobiliareLocationStatsCore(supabase: SupabaseClient<Database>): Promise<ImobiliareLocationStats> {    const [total, zones, latest] = await Promise.all([
      supabase.from("imobiliare_locations").select("id", { count: "exact", head: true }),
      supabase
        .from("imobiliare_locations")
        .select("id", { count: "exact", head: true })
        .eq("depth", 3),
      supabase
        .from("imobiliare_locations")
        .select("synced_at")
        .order("synced_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    return {
      total: total.count ?? 0,
      zones: zones.count ?? 0,
      syncedAt: latest.data?.synced_at ?? null,
    };
}
