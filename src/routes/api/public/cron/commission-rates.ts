import { keepRouteHandlersAlive } from "@/lib/after-response";
import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { completeMissingCommissionRates, getRonEurRateForDate } from "@/lib/commissions-rates.server";

/** Cât din rulare poate ține verificarea firmelor: apelantul închide după 5 s, iar lucrul continuă în fundal. */
const COMPANY_RECHECK_BUDGET_MS = 25_000;

export const Route = createFileRoute("/api/public/cron/commission-rates")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const startedAt = Date.now();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let updated = 0;
    let cursor: string | undefined;
    // Keyset pagination keeps completeness when successful writes leave the missing set.
    const resolved = new Map<string, { rate: number; source: "BNR" | "BCE" } | null>();
    let ratesError: unknown = null;
    try { for (;;) {
      let query = supabaseAdmin.from("commissions").select("id,transaction_date,ron_to_eur_rate")
        .is("ron_to_eur_rate", null).order("id").limit(500);
      if (cursor) query = query.gt("id", cursor);
      const { data: rows, error } = await query;
      if (error) throw error;
      if (!rows?.length) break;
      updated += await completeMissingCommissionRates(rows, {
        resolve: async date => {
          if (!resolved.has(date)) {
            const result = await getRonEurRateForDate(date, { table: supabaseAdmin.from("exchange_rates") }).catch(() => null);
            resolved.set(date, result ? { rate: result.rate, source: result.source } : null);
          }
          const entry = resolved.get(date);
          if (!entry) throw new Error("Curs indisponibil");
          return entry;
        },
        update: async (ids, date, rate, source) => {
          const { error } = await supabaseAdmin.from("commissions").update({ ron_to_eur_rate: rate, rate_source: source })
            .in("id", ids).eq("transaction_date", date).is("ron_to_eur_rate", null);
          if (error) throw error;
        },
      });
      cursor = rows[rows.length - 1]?.id;
      if (rows.length < 500) break;
    } } catch (error) { ratesError = error; }
    // CR5: aceeași rulare zilnică, de noapte, verifică și firmele la ANAF (cel mult 20, în timpul rămas). Un eșec
    // aici nu atinge cursurile, iar un eșec al cursurilor nu oprește verificarea.
    const { recheckCompanies } = await import("@/lib/company-recheck.server");
    const companies = await recheckCompanies(supabaseAdmin, { stopAt: startedAt + COMPANY_RECHECK_BUDGET_MS }).catch((error: unknown) => {
      console.error("[company-recheck] verificarea a eșuat", error instanceof Error ? error.message : "eroare");
      return null;
    });
    if (ratesError) throw ratesError;
    return Response.json({ ok: true, updated, companies });
  } } },
});
// Lucrul continuă prin waitUntil chiar dacă apelantul închide conexiunea; răspunsul rămâne același.
keepRouteHandlersAlive(Route);
