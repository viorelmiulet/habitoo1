// IP2 — cererile de ștergere a contului făcute din aplicația de telefon, văzute și anulate din SuperAdmin.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SelfDeletionRequestRow } from "@/lib/account-self-deletion";
import { assertNoActiveImpersonation } from "@/lib/impersonation.functions";

type AuthContext = {
  supabase: { rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null; error: { message: string } | null }> };
  userId: string;
};

async function assertSuperadmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) throw new Error("Acces refuzat: acțiunea este permisă exclusiv superadminului.");
  return context.userId;
}

/** Cererile deschise și cele din ultimele 90 de zile. */
export const listAccountDeletionRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SelfDeletionRequestRow[]> => {
    await assertSuperadmin(context as AuthContext);
    const { listAccountDeletionRequestsCore } = await import("@/lib/account-deletion-requests.server");
    return listAccountDeletionRequestsCore();
  });

export const cancelAccountDeletionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ id: z.string().uuid(), note: z.string().trim().max(500).nullable() }).parse(data))
  .handler(async ({ data, context }) => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { cancelSelfDeletion } = await import("@/lib/account-self-deletion.server");
    await cancelSelfDeletion(supabaseAdmin, actorId, data.id, data.note);
    return { ok: true };
  });
