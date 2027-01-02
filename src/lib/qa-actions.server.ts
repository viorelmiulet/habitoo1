// Acțiunile paginii SuperAdmin → Date de test, chemate de funcțiile site-ului și de aplicația de telefon. Cel care
// cheamă a verificat deja rolul de superadmin. Fiecare populare, resetare și curățare rămâne în jurnalul de audit.
import type { SeedResult } from "@/lib/qa.functions";

async function loadServer() {
  const [{ supabaseAdmin }, seed] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/qa-seed.server")]);
  return { admin: supabaseAdmin, seed };
}

/** Starea agenției QA: agenția, numărătorile și conturile demo. */
export async function qaStatusCore() {
  const { admin, seed } = await loadServer();
  return seed.collectQaStatus(admin);
}

/** Populează („seed”) sau resetează și repopulează („reset”) agenția QA. */
export async function seedQaDemoCore(actorId: string, mode: "seed" | "reset"): Promise<SeedResult> {
  const data = { mode };
  const { admin, seed } = await loadServer();

  let org = await seed.findQaOrganization(admin);
  let removed: Record<string, number> | undefined;

  if (!org) {
    org = await seed.createQaOrganization(admin, actorId);
    await seed.writeQaAudit(admin, {
      actorId,
      action: "qa.org_created",
      orgId: org.id,
      values: { name: org.name, slug: org.slug },
    });
  } else if (org.demo_seeded_at && data.mode !== "reset") {
    throw new Error(
      "Agenția QA este deja populată. Folosește „Resetare date demo” pentru a o repopula.",
    );
  } else {
    // Reset explicit sau curățarea resturilor unui seed anterior eșuat (agenția există, dar nu e marcată ca populată).
    // Funcția DB refuză orice organizație fără is_demo = true.
    removed = await seed.resetQaData(admin, org.id);
    const removedTotal = Object.values(removed).reduce((a, b) => a + b, 0);
    if (data.mode === "reset" || removedTotal > 0) {
      await seed.writeQaAudit(admin, {
        actorId,
        action: "qa.reset",
        orgId: org.id,
        values: { removed, mode: data.mode },
      });
    }
  }

  const users = await seed.ensureDemoUsers(admin, org.id, { rotatePasswords: false });
  const summary = await seed.seedQaData(admin, org.id, users.ids, actorId);
  await seed.writeQaAudit(admin, {
    actorId,
    action: data.mode === "reset" ? "qa.reseeded" : "qa.seeded",
    orgId: org.id,
    values: {
      counts: summary.counts,
      version: seed.QA_SEED_VERSION,
      users_created: users.credentials.filter((c) => c.created).length,
    },
  });

  return {
    organizationId: org.id,
    organizationName: org.name,
    mode: data.mode,
    credentials: users.credentials,
    summary,
    removed,
  };
}

/** Șterge complet agenția QA (date, fișiere, conturi demo). */
export async function purgeQaDemoCore(actorId: string): Promise<{ deletedUsers: number; organizationName: string }> {
  const { admin, seed } = await loadServer();
  const org = await seed.findQaOrganization(admin);
  if (!org) throw new Error("Nu există o agenție QA de curățat.");
  const result = await seed.purgeQaOrganization(admin, org.id);
  await seed.writeQaAudit(admin, {
    actorId,
    action: "qa.purged",
    orgId: org.id,
    values: { name: org.name, deleted_users: result.deletedUsers },
  });
  return { deletedUsers: result.deletedUsers, organizationName: org.name };
}
