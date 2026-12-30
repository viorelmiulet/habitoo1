/** Citește din trasare timpii lui Habi pe ultimele 7 zile: toate rândurile, pagină cu pagină, numai durata. */
import { HABITOO_COORDINATOR } from "@/lib/ai/agent/coordinator.server";
import { HABI_FIRST_TEXT_TRACE } from "@/lib/ai/gateway/gateway.server";
import { HABI_SPEED_DAYS, habiSpeedFigure, type HabiSpeed } from "./habi-speed";

const PAGE = 1000;

export async function loadHabiSpeed(now: Date = new Date()): Promise<HabiSpeed> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const since = new Date(now.getTime() - HABI_SPEED_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const read = async (name: string): Promise<number[]> => {
    const values: number[] = [];
    let last: { created_at: string; id: string } | null = null;
    for (;;) {
      let query = supabaseAdmin
        .from("ai_trace_events")
        .select("id,created_at,latency_ms")
        .eq("name", name)
        .eq("status", "ok")
        .gte("created_at", since)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(PAGE);
      // Continuă după ultimul rând primit, cu identificatorul ca departajare.
      if (last) query = query.or(`created_at.gt.${last.created_at},and(created_at.eq.${last.created_at},id.gt.${last.id})`);
      const { data, error } = await query;
      if (error) throw new Error("Timpii lui Habi nu au putut fi citiți.");
      const rows = data ?? [];
      for (const row of rows) if (typeof row.latency_ms === "number") values.push(row.latency_ms);
      const tail = rows[rows.length - 1];
      if (!tail) break;
      last = { created_at: tail.created_at, id: tail.id };
    }
    return values;
  };
  const [firstText, total] = await Promise.all([read(HABI_FIRST_TEXT_TRACE), read(`${HABITOO_COORDINATOR}.done`)]);
  return { days: HABI_SPEED_DAYS, firstText: habiSpeedFigure(firstText), total: habiSpeedFigure(total) };
}
