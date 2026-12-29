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
    const { readPlatformCounts } = await import("@/lib/platform-counts.server");
    return readPlatformCounts();
  });
