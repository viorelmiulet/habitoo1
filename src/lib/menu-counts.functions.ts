import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { collectCounts, type MenuCounts } from "@/lib/menu-counts";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };

/**
 * Insignele meniului, într-o singură cerere. Agenție: lead-urile „Nou” ale agentului și contractele
 * de semnat, cu aceleași reguli ca aplicația de telefon și cu accesul apelantului. Platformă (numai
 * SuperAdmin): cererile de înscriere și de abonament în așteptare și tichetele nerezolvate, fără agențiile demo.
 */
export const getMenuCounts = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ scope: z.enum(["agency", "platform"]) }).parse(input))
  .handler(async ({ data, context }): Promise<MenuCounts> => {
    const { supabase, userId } = context as unknown as Ctx;
    if (data.scope === "agency") {
      const { ownLeadsFilter } = await import("@/lib/mobile-api");
      const { TO_SIGN_STATUSES } = await import("@/lib/mobile-inbox");
      return collectCounts({
        leads: () => supabase.from("leads").select("id", { count: "exact", head: true }).is("deleted_at", null).or(ownLeadsFilter(userId)).eq("stage", "new"),
        contracts: () => supabase.from("contracts").select("id", { count: "exact", head: true }).in("status", [...TO_SIGN_STATUSES]),
      });
    }
    const support = await import("@/lib/support.server");
    if (!(await support.isSuperadmin(context as never))) return {};
    const admin = await support.loadAdmin();
    const { data: demo, error } = await admin.from("organizations").select("id").eq("is_demo", true);
    if (error) return {};
    const demoIds = (demo ?? []).map((row) => row.id);
    // Rândurile fără agenție (cererile de înscriere noi) rămân incluse, ca pe „Acasă platformă”.
    const real = <T extends { or: (filter: string) => T }>(query: T): T =>
      demoIds.length ? query.or(`organization_id.is.null,organization_id.not.in.(${demoIds.join(",")})`) : query;
    return collectCounts({
      registrations: () => real(admin.from("agency_registration_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
      subscriptions: () => real(admin.from("subscription_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
      tickets: () => real(admin.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"])),
    });
  });
