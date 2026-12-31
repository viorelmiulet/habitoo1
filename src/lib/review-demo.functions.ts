// IP4 — „Refă datele demo”: numai superadminul, numai pentru agenția marcată ca demonstrativă.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertNoActiveImpersonation } from "@/lib/impersonation.functions";
import type { ReviewDemoResetResult } from "@/lib/review-demo";

type AuthContext = {
  supabase: { rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null; error: { message: string } | null }> };
  userId: string;
};

export const resetReviewDemoData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ organizationId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<ReviewDemoResetResult> => {
    const ctx = context as unknown as AuthContext;
    const { data: allowed, error } = await ctx.supabase.rpc("is_superadmin");
    if (error || allowed !== true) throw new Error("Acces refuzat: acțiunea este permisă exclusiv superadminului.");
    await assertNoActiveImpersonation(ctx.userId);
    const { realReviewDemoResetDeps, resetReviewDemoCore } = await import("@/lib/review-demo-reset.server");
    return resetReviewDemoCore(await realReviewDemoResetDeps(), { organizationId: data.organizationId, actorId: ctx.userId });
  });
