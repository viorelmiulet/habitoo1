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
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const { data, error } = await supabaseAdmin
      .from("account_deletion_requests")
      .select("id,user_id,full_name,email,agency_name,organization_id,kind,status,requested_at,deadline_at,last_error")
      .or(`status.in.(pending,executing,failed),requested_at.gte.${since}`)
      .order("requested_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      name: row.full_name,
      email: row.email,
      agencyName: row.agency_name,
      organizationId: row.organization_id,
      kind: row.kind as SelfDeletionRequestRow["kind"],
      status: row.status as SelfDeletionRequestRow["status"],
      requestedAt: row.requested_at,
      deadlineAt: row.deadline_at,
      lastError: row.last_error,
    }));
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
