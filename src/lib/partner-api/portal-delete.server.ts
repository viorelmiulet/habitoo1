import { isBuiltinPortal, parseDeletionSummary, type PartnerPortalDeletionSummary } from "./portal-delete";

export const PORTAL_LOGO_BUCKET = "feed-portal-logos";

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
export type PortalDeleteDb = { rpc(name: string, args: Record<string, unknown>): PromiseLike<RpcResult> };
export type PortalLogoStorage = {
  list(folder: string): Promise<{ data: { name: string }[] | null; error: unknown }>;
  remove(paths: string[]): Promise<{ error: unknown }>;
};

/** Messages raised by the database functions are already written for the SuperAdmin. */
function refusal(error: { code?: string; message?: string }, fallback: string): Error {
  return new Error(["42501", "22023", "P0002"].includes(error.code ?? "") && error.message ? error.message : fallback);
}

function assertDeletable(slug: string) {
  if (isBuiltinPortal(slug)) throw new Error("Portalurile integrate în cod nu pot fi șterse.");
}

export async function partnerPortalDeletionSummaryCore(db: PortalDeleteDb, slug: string): Promise<PartnerPortalDeletionSummary> {
  assertDeletable(slug);
  const result = await db.rpc("partner_portal_deletion_summary", { _slug: slug });
  if (result.error) throw refusal(result.error, "Rezumatul ștergerii nu poate fi încărcat.");
  return parseDeletionSummary(result.data);
}

/**
 * The database function is the single transaction that removes the portal; it checks the SuperAdmin
 * and the typed identifier again. Storage is outside that transaction, so the logo goes only after it commits.
 */
export async function deletePartnerPortalCore(
  db: PortalDeleteDb,
  logos: PortalLogoStorage,
  input: { slug: string; confirmation: string },
): Promise<{ ok: true; deleted: PartnerPortalDeletionSummary; logo_removed: boolean }> {
  assertDeletable(input.slug);
  if (input.confirmation !== input.slug) throw new Error("Identificatorul tastat nu corespunde portalului.");
  const result = await db.rpc("delete_partner_portal", { _slug: input.slug, _confirmation: input.confirmation });
  if (result.error) throw refusal(result.error, "Portalul nu a putut fi șters.");
  const row = (result.data ?? {}) as { logo_path?: string | null };
  let logo_removed = true;
  try {
    const listed = await logos.list(input.slug);
    if (listed.error) throw listed.error;
    const paths = new Set((listed.data ?? []).map(file => `${input.slug}/${file.name}`));
    if (row.logo_path?.startsWith(`${input.slug}/`)) paths.add(row.logo_path);
    if (paths.size) {
      const removed = await logos.remove([...paths]);
      if (removed.error) throw removed.error;
    }
  } catch {
    logo_removed = false;
    console.error("[partner-api/deletePartnerPortal] logo cleanup failed", { portal: input.slug });
  }
  return { ok: true, deleted: parseDeletionSummary(result.data), logo_removed };
}
