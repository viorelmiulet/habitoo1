// Pornirea și urmărirea joburilor de ștergere a conturilor; exclusiv superadmin.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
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

const startSchema = z.object({
  kind: z.enum(["user", "organization"]),
  targetId: z.string().uuid(),
  mode: z.enum(["reassign", "delete"]),
  reassignToUserId: z.string().uuid().nullable(),
});

export const startAccountDeletionJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => startSchema.parse(data))
  .handler(async ({ data, context }) => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { startAccountDeletion, supabaseDeletionStore } = await import("@/lib/account-deletion.server");
    return startAccountDeletion(supabaseDeletionStore(supabaseAdmin), { actorId, ...data });
  });

export const getAccountDeletionJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ jobId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context as AuthContext);
    const { readDeletionJob } = await import("@/lib/account-deletion-preview.server");
    return readDeletionJob(data.jobId);
  });

export type DeletionPreview = {
  workload: Record<string, number>;
  images: number;
  /** Anunțuri de retras, pe portal (rânduri cu ID de portal sau publicări active). */
  withdrawals: { portal: string; count: number }[];
  /** La utilizator: ceilalți membri ai agenției; la agenție: toți membrii. */
  members: number;
  portalConnections: number;
  organizationId: string | null;
  organizationName: string | null;
};

/** Datele afișate în dialogurile de ștergere (utilizator sau agenție); doar citire. */
export const getDeletionPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ kind: z.enum(["user", "organization"]), targetId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<DeletionPreview> => {
    const actorId = await assertSuperadmin(context as AuthContext);
    await assertNoActiveImpersonation(actorId);
    const { deletionPreviewCore } = await import("@/lib/account-deletion-preview.server");
    return deletionPreviewCore(actorId, data);
  });

/** Agențiile care au cel puțin un superadmin (nu se pot șterge). */
export const listSuperadminOrganizationIds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<string[]> => {
    await assertSuperadmin(context as AuthContext);
    const { superadminOrganizationIds } = await import("@/lib/account-deletion-preview.server");
    return superadminOrganizationIds();
  });
