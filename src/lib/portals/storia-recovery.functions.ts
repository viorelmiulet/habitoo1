/**
 * „Mesaje Storia blocate”: numărătoarea și recuperarea, doar SuperAdmin (verificat pe server la fiecare cerere).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { StoriaBlockedSummary, StoriaRecoveryBatch } from "./storia/recovery";

type Rpc = { rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null }> };

export const getStoriaBlockedSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StoriaBlockedSummary> => {
    const { requireStoriaRecoveryAccess, storiaBlockedSummary } = await import("./storia/recovery.server");
    await requireStoriaRecoveryAccess(context.supabase as unknown as Rpc);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return storiaBlockedSummary(supabaseAdmin);
  });

export const recoverStoriaBlockedBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ skip: z.array(z.string().uuid()).max(1000) })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<StoriaRecoveryBatch> => {
    const { requireStoriaRecoveryAccess, recoverStoriaBatch } = await import("./storia/recovery.server");
    await requireStoriaRecoveryAccess(context.supabase as unknown as Rpc);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return recoverStoriaBatch(supabaseAdmin, { skip: data.skip });
  });
