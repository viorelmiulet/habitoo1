/**
 * Nucleul schimbării de status, comun site-ului și aplicației de telefon:
 * statusul se salvează prin RLS-ul utilizatorului, iar „Vândut” / „Închiriat” /
 * „Arhivat” pun retragerile de pe portaluri în coadă.
 */
type Ctx = { userId: string; supabase: import("@supabase/supabase-js").SupabaseClient };

export async function changePropertyStatusCore(ctx: Ctx, data: { propertyIds: string[]; status: string }) {
  const { data: visible, error: readError } = await ctx.supabase.from("properties").select("id, organization_id, status").in("id", data.propertyIds);
  if (readError) throw new Error(readError.message);
  const rows = (visible ?? []) as { id: string; organization_id: string; status: string }[];
  if (rows.length === 0) throw new Error("Proprietățile nu au fost găsite.");
  const nowIso = new Date().toISOString();

  // Update-ul trece prin RLS-ul utilizatorului: agentul modifică doar ce are voie.
  // Ciorna devine „Activ” doar cu toate câmpurile obligatorii completate.
  if (data.status === "active") {
    const { loadPropertyCompleteness } = await import("@/lib/property-completeness.server");
    for (const row of rows) {
      if (row.status !== "draft") continue;
      const { message } = await loadPropertyCompleteness(ctx.supabase, row.id);
      if (message) throw new Error(message);
    }
  }
  for (const row of rows) {
    if (row.status === data.status) continue;
    const patch: Record<string, unknown> =
      data.status === "archived"
        ? {
            status: "archived",
            archived_at: nowIso,
            archived_by: ctx.userId,
            pre_archive_status: row.status,
          }
        : { status: data.status };
    const { error } = await ctx.supabase.from("properties").update(patch as never).eq("id", row.id);
    if (error) throw new Error(error.message);
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { withdrawReasonForStatus, enqueueStatusWithdrawals } = await import(
    "@/lib/portals/status-withdraw.server"
  );
  const { logOperation } = await import("@/lib/portals.functions");
  const { clearProperstarCache } = await import("@/lib/portals/properstar/cache");
  const reason = withdrawReasonForStatus(data.status);

  const byOrg = new Map<string, string[]>();
  for (const r of rows) {
    if (r.status === data.status) continue;
    byOrg.set(r.organization_id, [...(byOrg.get(r.organization_id) ?? []), r.id]);
  }

  let queued = 0;
  let manual = 0;
  let armed = true;
  for (const [organizationId, ids] of byOrg) {
    clearProperstarCache(organizationId);
    await supabaseAdmin.from("audit_logs").insert(
      ids.map((id) => ({
        organization_id: organizationId,
        actor_id: ctx.userId,
        action: data.status === "archived" ? "property_archived" : "property_status_changed",
        entity: "property",
        entity_id: id,
        new_values: { status: data.status } as never,
      })) as never,
    );
    if (!reason) continue;
    try {
      const out = await enqueueStatusWithdrawals(
        supabaseAdmin as never,
        { organizationId, propertyIds: ids, reason, actorId: ctx.userId },
        { logOperation: async (i) => void (await logOperation(i)) },
      );
      queued += out.queued.length;
      manual += out.manual.length;
      armed = armed && out.armed;
    } catch (e) {
      // Statusul rămâne salvat chiar dacă programarea retragerilor eșuează.
      console.error("status withdraw enqueue failed", e);
      armed = false;
    }
  }
  return { ok: true, updated: rows.length, queued, manual, armed };
}
