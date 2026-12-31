import { currentPartnerKeyError } from "@/lib/portals/partner-key-status";
/**
 * Dashboardul Superadmin: o singură interogare agregată pentru „ce arde în
 * platformă”. Totul rulează server-side, exclusiv pentru superadmin, cu
 * numărători agregate (`head: true`) în loc de liste complete, ca pagina să
 * rămână rapidă și cu multe agenții.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  classifyExpiry,
  termLabel,
  type SubscriptionAlert,
  type SuperadminTodo,
} from "@/lib/superadmin-todo";
import { AGENCY_ROW_LIMIT, buildAgencyRowsFrom, type AgencyRow } from "@/lib/superadmin-agencies";
import { buildPortalCardsFrom, type PortalCard, type PortalPublishedFigure } from "@/lib/superadmin-portals";
import { isActiveLogin, type SuperadminWeek } from "@/lib/superadmin-week";
import { connectionFailureKind, portalHealth } from "@/lib/portal-connection-health";

type AuthContext = {
  supabase: {
    rpc: (
      fn: "is_superadmin",
    ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
  };
  userId: string;
};

async function assertSuperadmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) {
    throw new Error("Acces refuzat: acțiunea este permisă exclusiv superadminului.");
  }
}

export type SuperadminDashboard = {
  todo: SuperadminTodo;
  week: SuperadminWeek;
  agencies: AgencyRow[];
  portals: PortalCard[];
};

export const getSuperadminDashboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SuperadminDashboard> => {
    await assertSuperadmin(context as AuthContext);
    const { superadminDashboardCore } = await import("@/lib/superadmin-dashboard.server");
    return superadminDashboardCore();
  });

/** MP3: câte anunțuri sunt publicate pe fiecare portal, cu regula site-ului; citită separat de restul paginii. */
export const getSuperadminPortalCounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Record<string, PortalPublishedFigure>> => {
    await assertSuperadmin(context as AuthContext);
    const { superadminPortalCountsCore } = await import("@/lib/superadmin-portal-counts.server");
    return superadminPortalCountsCore();
  });
