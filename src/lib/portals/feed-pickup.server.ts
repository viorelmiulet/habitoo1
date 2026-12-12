/**
 * FD1 — Citește din `site_feed_access_logs` momentul ultimei citiri reușite
 * (status 200) a indexului, pentru portalurile pe feed. Numai citiri.
 */
import { indexFeedEndpoint, isIndexFeedPortal } from "./feed-pickup";

type QueryResult = { data: { created_at: string }[] | null; error: unknown };
type LogQuery = PromiseLike<QueryResult> & {
  eq(column: string, value: unknown): LogQuery;
  is(column: string, value: null): LogQuery;
  order(column: string, options: { ascending: boolean }): LogQuery;
  limit(count: number): LogQuery;
};
export type FeedPickupReader = { from(table: "site_feed_access_logs"): { select(columns: string): LogQuery } };

const CACHE_MS = 60_000;
const cache = new Map<string, { readAt: number; lastAt: string | null }>();

export function resetFeedPickupCache(): void {
  cache.clear();
}

/**
 * Întoarce, pentru fiecare portal pe index din listă, ultima citire reușită
 * (sau `null` dacă nu există). Portalurile cu trimitere directă lipsesc din
 * rezultat. Dacă jurnalul nu poate fi citit pentru un portal, acesta lipsește
 * și el, ca afișarea lui să rămână neschimbată.
 */
export async function loadIndexFeedPickups(
  admin: FeedPickupReader,
  portals: readonly { id: string; dynamic_feed?: boolean; integration_mode?: string }[],
  now: Date = new Date(),
): Promise<Record<string, string | null>> {
  const result: Record<string, string | null> = {};
  await Promise.all(
    portals.filter(isIndexFeedPortal).map(async (portal) => {
      const cached = cache.get(portal.id);
      if (cached && now.getTime() - cached.readAt < CACHE_MS) {
        result[portal.id] = cached.lastAt;
        return;
      }
      try {
        // Citirile indexului nu au agenție: filtrul pe `organization_id` folosește indexul existent.
        const { data, error } = await admin
          .from("site_feed_access_logs")
          .select("created_at")
          .eq("endpoint", indexFeedEndpoint(portal.id))
          .eq("status", 200)
          .is("organization_id", null)
          .order("created_at", { ascending: false })
          .limit(1);
        if (error || !data) return;
        const lastAt = data[0]?.created_at ?? null;
        cache.set(portal.id, { readAt: now.getTime(), lastAt });
        result[portal.id] = lastAt;
      } catch {
        // Fără date despre preluare: afișarea rămâne ca înainte.
      }
    }),
  );
  return result;
}
