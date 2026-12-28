import { supabase } from "@/integrations/supabase/client";
import { ensureCommissionRates } from "./commissions-rates.functions";
import { readCommissionRows, type CommissionFilters, type CommissionScope } from "./commissions-read";

export { filterCommissionRows, type CommissionFilters, type CommissionRecord } from "./commissions-read";

/** Complete ordered pagination, under the caller's existing RLS. */
export async function readCommissions(filters: CommissionFilters, scope: CommissionScope) {
  return readCommissionRows(supabase, filters, scope, ids => ensureCommissionRates({ data: { ids } }));
}
