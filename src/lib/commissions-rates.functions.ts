import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ensureCommissionRatesForCaller, getRonEurRateForDate } from "@/lib/commissions-rates.server";
import { z } from "zod";

/** Cursul BNR RON/EUR din ziua tranzacției (sau ultima zi lucrătoare anterioară). */
export const getRonEurRate = createServerFn({ method: "GET" })
  .inputValidator((data: { date: string }) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data?.date ?? "")) throw new Error("Data este invalidă");
    return data;
  })
  .middleware([requireSupabaseAuth])
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return getRonEurRateForDate(data.date, { table: supabaseAdmin.from("exchange_rates") });
  });

/** Only missing rates on caller-readable commissions; never accepts a client rate. */
export const ensureCommissionRates = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ ids: z.array(z.string().uuid()).max(100) }).parse(input))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => ensureCommissionRatesForCaller(context.supabase, data.ids));
