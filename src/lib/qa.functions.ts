// Server functions for the Superadmin "QA / Demo Data" panel.
// Every handler re-verifies the real superadmin role server-side (via RLS-backed RPC) before
// touching the service-role client, and every seed / reset / purge is written to the audit log.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { DemoCredential, QaStatus, SeedSummary } from "@/lib/qa-seed.server";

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
  return context.userId;
}

async function loadServer() {
  const [{ supabaseAdmin }, seed] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("@/lib/qa-seed.server"),
  ]);
  return { admin: supabaseAdmin, seed };
}

export const getQaStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<QaStatus> => {
    await assertSuperadmin(context);
    const { admin, seed } = await loadServer();
    return seed.collectQaStatus(admin);
  });

export type SeedResult = {
  organizationId: string;
  organizationName: string;
  mode: "seed" | "reset";
  credentials: DemoCredential[];
  summary: SeedSummary;
  removed?: Record<string, number>;
};

/**
 * Populează agenția QA cu date demo.
 * - mode "seed": creează agenția QA dacă nu există și o populează (refuză dacă a fost deja populată).
 * - mode "reset": șterge toate datele operaționale ale agenției QA (verificare is_demo în DB) și re-populează.
 */
export const seedQaDemo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ mode: z.enum(["seed", "reset"]) }).parse(data))
  .handler(async ({ data, context }): Promise<SeedResult> => {
    const actorId = await assertSuperadmin(context);
    const { seedQaDemoCore } = await import("@/lib/qa-actions.server");
    return seedQaDemoCore(actorId, data.mode);
  });

/** Regenerează parolele conturilor demo (doar conturile @demo, niciodată superadmini). */
export const rotateQaPasswords = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ credentials: DemoCredential[] }> => {
    const actorId = await assertSuperadmin(context);
    const { admin, seed } = await loadServer();
    const org = await seed.findQaOrganization(admin);
    if (!org) throw new Error("Nu există o agenție QA. Populează mai întâi datele demo.");
    const users = await seed.ensureDemoUsers(admin, org.id, { rotatePasswords: true });
    await seed.writeQaAudit(admin, {
      actorId,
      action: "qa.credentials_rotated",
      orgId: org.id,
      values: { users: users.credentials.map((c) => c.email) },
    });
    return { credentials: users.credentials };
  });

/** Șterge complet agenția QA (date, fișiere, conturi demo). Necesită confirmare explicită. */
export const purgeQaDemo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ confirmation: z.literal("ȘTERGE") }).parse(data))
  .handler(async ({ context }): Promise<{ deletedUsers: number; organizationName: string }> => {
    const actorId = await assertSuperadmin(context);
    const { purgeQaDemoCore } = await import("@/lib/qa-actions.server");
    return purgeQaDemoCore(actorId);
  });
