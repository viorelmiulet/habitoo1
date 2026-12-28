// Citirea comisioanelor, aceeași pentru site și pentru telefon: toate paginile, sub drepturile celui care cere,
// cu cursurile lipsă completate. Primește clientul și completarea de curs, ca să nu depindă de browser sau de server.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Tables } from "@/integrations/supabase/types";

export type CommissionRecord = Tables<"commissions">;
export type CommissionFilters = { from: string; to: string; agent: string; kind: string; ptype: string; status: string };
export type CommissionScope = { orgId: string; userId: string; isAdmin: boolean };
export type SavedRate = { id: string; ron_to_eur_rate: number | null; rate_source: string | null };

export function filterCommissionRows<T extends CommissionRecord>(rows: T[], filters: CommissionFilters, scope: CommissionScope): T[] {
  return rows.filter(r => r.organization_id === scope.orgId && (scope.isAdmin ? filters.agent === "__all" || r.agent_id === filters.agent : r.agent_id === scope.userId)
    && (!filters.from || r.transaction_date >= filters.from) && (!filters.to || r.transaction_date <= filters.to)
    && (filters.kind === "__all" || r.transaction_kind === filters.kind)
    && (filters.ptype === "__all" || r.property_type === filters.ptype)
    && (filters.status === "__all" || r.status === filters.status));
}

/** Complete ordered pagination, under the caller's existing RLS. */
export async function readCommissionRows(
  db: SupabaseClient<Database>,
  filters: CommissionFilters,
  scope: CommissionScope,
  ensureRates: (ids: string[]) => Promise<SavedRate[]>,
) {
  const rows: CommissionRecord[] = [];
  for (let offset = 0; ; offset += 500) {
    let q = db.from("commissions").select("*").eq("organization_id", scope.orgId)
      .order("transaction_date", { ascending: false }).order("id").range(offset, offset + 499);
    if (!scope.isAdmin) q = q.eq("agent_id", scope.userId);
    else if (filters.agent !== "__all") q = q.eq("agent_id", filters.agent);
    if (filters.from) q = q.gte("transaction_date", filters.from);
    if (filters.to) q = q.lte("transaction_date", filters.to);
    if (filters.kind !== "__all") q = q.eq("transaction_kind", filters.kind as "sale" | "rent");
    if (filters.ptype !== "__all") q = q.eq("property_type", filters.ptype);
    if (filters.status !== "__all") q = q.eq("status", filters.status);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 500) break;
  }
  const missing = rows.filter(r => !r.ron_to_eur_rate).map(r => r.id);
  for (let i = 0; i < missing.length; i += 100) {
    // A BNR outage or failed retry must not hide the saved list/report rows.
    const rates = await ensureRates(missing.slice(i, i + 100)).catch(() => [] as SavedRate[]);
    const byId = new Map(rates.map(r => [r.id, r]));
    for (const row of rows) {
      const saved = byId.get(row.id);
      if (saved) { row.ron_to_eur_rate = saved.ron_to_eur_rate; row.rate_source = saved.rate_source; }
    }
  }
  return filterCommissionRows(rows, filters, scope);
}
