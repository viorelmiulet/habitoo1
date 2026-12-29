import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { CHART_DAYS, validDayBounds, type HomeFrameData, type PlatformHomeData } from "@/lib/home-frame";

type Db = import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>;
type Ctx = { supabase: Db; userId: string };

const daysInput = z.array(z.string().datetime({ offset: true })).length(CHART_DAYS + 1).refine(validDayBounds, "Zile nevalide.");

/** Pagina Acasă a agenției, într-o singură cerere, cu accesul apelantului (vezi `readHomeFrame`). */
export const getHomeFrame = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ days: daysInput, ownLeads: z.boolean(), mine: z.boolean() }).parse(input))
  .handler(async ({ data, context }): Promise<HomeFrameData> => {
    const { supabase, userId } = context as unknown as Ctx;
    const { currentOrg } = await import("@/lib/mobile-api.server");
    const { readHomeFrame } = await import("@/lib/home-frame.server");
    const org = await currentOrg(supabase).catch(() => null);
    return org ? readHomeFrame(supabase, { userId, org, ...data }) : {};
  });

/** „Acasă platformă”, numai pentru SuperAdmin (vezi `readPlatformHome`); altcuiva nu îi întoarce nimic. */
export const getPlatformHome = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ days: daysInput }).parse(input))
  .handler(async ({ data, context }): Promise<PlatformHomeData> => {
    const support = await import("@/lib/support.server");
    if (!(await support.isSuperadmin(context as never))) return {};
    const { readPlatformHome } = await import("@/lib/home-frame.server");
    const { portalDisplayName } = await import("@/lib/portals/registry");
    return readPlatformHome((await support.loadAdmin()) as unknown as Db, data.days, (portal) => portalDisplayName(portal as never));
  });
