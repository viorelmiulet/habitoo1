/**
 * Pagina Superadmin „Stare agenții”: vedere de ansamblu read-only cu planul,
 * locurile ocupate și istoricul schimbărilor fiecărei agenții. O singură
 * funcție server-side, exclusiv pentru superadmin, cu agregări în memorie
 * (fără N+1) — datele se citesc o dată și se grupează pe agenție.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type AuthContext = {
  supabase: {
    rpc: (
      fn: "is_superadmin",
    ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
  };
};

async function assertSuperadmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) {
    throw new Error("Acces refuzat: acțiunea este permisă exclusiv superadminului.");
  }
}

export type AgencyOverviewRow = {
  id: string;
  name: string;
  city: string | null;
  logoPath: string | null;
  status: string;
  plan: string;
  subscriptionTerm: string | null;
  subscriptionExpiresAt: string | null;
  /** Numai la agențiile care au păstrat cele 5 zile anunțate înainte de regula nouă. */
  subscriptionGraceUntil?: string | null;
  isTrial: boolean;
  archivedAt: string | null;
  createdAt: string;
  seatsUsed: number;
};

/** Valori jurnalizate în audit, restrânse la primitive JSON serializabile. */
export type AuditValues = Record<string, string | number | boolean | null> | null;

export type AgencyHistoryEntry = {
  id: string;
  action: string;
  createdAt: string;
  actorName: string | null;
  oldValues: AuditValues;
  newValues: AuditValues;
};

export type AgencyOverview = {
  agencies: AgencyOverviewRow[];
  /** Istoricul schimbărilor, grupat pe agenție (cheie = id agenție). */
  historyByAgency: Record<string, AgencyHistoryEntry[]>;
};

export const getAgencyOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AgencyOverview> => {
    await assertSuperadmin(context as AuthContext);
    const { agencyOverviewCore } = await import("@/lib/superadmin-agency-overview.server");
    return agencyOverviewCore();
  });
