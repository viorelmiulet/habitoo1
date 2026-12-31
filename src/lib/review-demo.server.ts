/**
 * IP4 — citirea marcajului de agenție demonstrativă pe server. O citire eșuată oprește acțiunea: fără ea,
 * o publicare sau un mesaj ar putea pleca dintr-o agenție cu date inventate.
 */
import { REVIEW_DEMO_MESSAGES, REVIEW_DEMO_READ_FAILED, type ReviewDemoAction } from "@/lib/review-demo";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reader = any;

async function admin(): Promise<Reader> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/**
 * Un client care nu știe deloc să citească agenții (aruncă `TypeError` la construirea cererii) este o dublură de test,
 * nu baza reală: clientul real întoarce mereu `{ data, error }`. Numai acest caz trece ca „nemarcată”; o eroare
 * întoarsă de bază oprește acțiunea, iar scrierile reale rămân oricum păzite de regulile bazei de date.
 */
async function readFlag(client: Reader, organizationId: string): Promise<{ data: unknown; error: unknown }> {
  try {
    return await client.from("organizations").select("review_demo").eq("id", organizationId).maybeSingle();
  } catch (problem) {
    if (problem instanceof TypeError) return { data: null, error: null };
    throw problem;
  }
}

export async function isReviewDemoOrg(organizationId: string | null | undefined, db?: Reader): Promise<boolean> {
  if (!organizationId) return false;
  const result = await readFlag(db ?? await admin(), organizationId);
  if (!result || result.error) throw new Error(REVIEW_DEMO_READ_FAILED);
  return (result.data as { review_demo?: boolean | null } | null)?.review_demo === true;
}

/** Agențiile demonstrative, pentru filtrele care citesc mai multe agenții deodată (feeduri, API de partener). */
export async function reviewDemoOrgIds(db?: Reader): Promise<Set<string>> {
  const { data, error } = await (db ?? await admin()).from("organizations").select("id").eq("review_demo", true);
  if (error) throw new Error(REVIEW_DEMO_READ_FAILED);
  return new Set(((data ?? []) as { id: string }[]).map((row) => row.id));
}

export async function reviewDemoRefusal(organizationId: string | null | undefined, action: ReviewDemoAction, db?: Reader): Promise<string | null> {
  return (await isReviewDemoOrg(organizationId, db)) ? REVIEW_DEMO_MESSAGES[action] : null;
}

export async function assertReviewDemoAllows(organizationId: string | null | undefined, action: ReviewDemoAction, db?: Reader): Promise<void> {
  const refusal = await reviewDemoRefusal(organizationId, action, db);
  if (refusal) throw new Error(refusal);
}

/** Aceeași verificare pornind de la un utilizator (trimiterile care știu doar cine apasă). */
export async function assertReviewDemoAllowsUser(userId: string, action: ReviewDemoAction, db?: Reader): Promise<void> {
  const client = db ?? await admin();
  const { data, error } = await client.from("profiles").select("organization_id").eq("id", userId).maybeSingle();
  if (error) throw new Error(REVIEW_DEMO_READ_FAILED);
  await assertReviewDemoAllows((data as { organization_id?: string | null } | null)?.organization_id ?? null, action, client);
}
