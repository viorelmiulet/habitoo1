/**
 * RG2 — dezactivarea unui portal care are anunțuri publicate (server-only).
 *
 * „Retrage anunțurile, apoi dezactivează” pune toate anunțurile bifate pe portal în coada de retragere în grup
 * (aceeași coadă, aceleași reguli) și notează pe conexiune că portalul se dezactivează singur după ultima retragere
 * reușită (`settings.deactivate_after_withdraw`). Cât așteaptă, portalul nu mai primește publicări.
 */
import {
  DEACTIVATE_AFTER_WITHDRAW_KEY, pendingDeactivation, type PortalDeactivationPreview,
} from "@/lib/portals/deactivated-withdraw";
import { getPortalDefinition, portalDisplayName } from "@/lib/portals/registry";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type DeactivationAdmin = { from: (table: string) => any; rpc: (name: string, params?: any) => any };

/** Portalul citește singur lista (feed sau Partner API): la retragere nu există apel către el. */
export function portalReadsOwnList(portalId: string): boolean {
  const definition = getPortalDefinition(portalId);
  return definition?.capabilities.includes("feed_pull") === true;
}

async function countRows(query: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
  const { count, error } = await query;
  // O citire eșuată nu înseamnă „niciun anunț”.
  if (error || count === null) throw new Error("Numărul anunțurilor publicate nu a putut fi citit.");
  return count;
}

const publishedCount = (admin: DeactivationAdmin, organizationId: string, portalId: string) => countRows(
  admin.from("portal_publications").select("property_id", { count: "exact", head: true })
    .eq("organization_id", organizationId).eq("portal_key", portalId).eq("enabled", true));

const withdrawingCount = (admin: DeactivationAdmin, organizationId: string, portalId: string) => countRows(
  admin.from("portal_bulk_items").select("id,portal_bulk_jobs!inner(organization_id)", { count: "exact", head: true })
    .eq("portal_bulk_jobs.organization_id", organizationId).eq("portal_key", portalId).eq("enabled", false).in("status", ["queued", "running"]));

/** Numerele ferestrei de dezactivare, date de server. */
export async function loadPortalDeactivationPreview(admin: DeactivationAdmin, input: { organizationId: string; portalId: string }): Promise<PortalDeactivationPreview> {
  const definition = getPortalDefinition(input.portalId);
  if (!definition) throw new Error("Portal necunoscut.");
  const [published, withdrawing, connection] = await Promise.all([
    publishedCount(admin, input.organizationId, definition.id),
    withdrawingCount(admin, input.organizationId, definition.id),
    admin.from("portal_connections").select("settings").eq("organization_id", input.organizationId).eq("portal", definition.id).maybeSingle(),
  ]);
  return {
    portalId: definition.id, name: portalDisplayName(definition.id), published, withdrawing,
    readsOwnList: portalReadsOwnList(definition.id),
    pending: pendingDeactivation((connection as { data?: { settings?: unknown } | null })?.data?.settings) !== null,
  };
}

export type WithdrawThenDeactivateDeps = {
  /** Pune retragerile în coada de grup, ca utilizatorul care a cerut dezactivarea. */
  startWithdrawals: (items: { propertyId: string; portalId: string; enabled: false }[]) => Promise<{ jobIds: string[]; queued: number }>;
  deactivate: (input: { organizationId: string; portalId: string; actorId: string }) => Promise<unknown>;
};

/**
 * „Retrage anunțurile, apoi dezactivează”. Fără nimic de retras, portalul se dezactivează pe loc; altfel retragerile
 * pleacă în coadă, iar dezactivarea vine singură după ultima reușită.
 */
export async function withdrawThenDeactivatePortal(admin: DeactivationAdmin, deps: WithdrawThenDeactivateDeps, input: { organizationId: string; portalId: string; userId: string }): Promise<{ deactivated: boolean; queued: number; jobIds: string[] }> {
  const definition = getPortalDefinition(input.portalId);
  if (!definition) throw new Error("Portal necunoscut.");
  const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
  const { data: rows } = await readPortalRows<{ property_id: string }>(() => admin.from("portal_publications").select("property_id,id")
    .eq("organization_id", input.organizationId).eq("portal_key", definition.id).eq("enabled", true) as never);
  const propertyIds = [...new Set((rows ?? []).map((row) => row.property_id))];
  const withdrawing = await withdrawingCount(admin, input.organizationId, definition.id);
  if (propertyIds.length === 0 && withdrawing === 0) {
    await deps.deactivate({ organizationId: input.organizationId, portalId: definition.id, actorId: input.userId });
    return { deactivated: true, queued: 0, jobIds: [] };
  }
  // Întâi nota de pe conexiune: din acest moment portalul nu mai primește publicări.
  const { data: connection, error: readError } = await admin.from("portal_connections").select("settings")
    .eq("organization_id", input.organizationId).eq("portal", definition.id).maybeSingle();
  if (readError || !connection) throw new Error("Conexiunea portalului nu a putut fi citită. Nu am schimbat nimic.");
  const settings = { ...((connection.settings ?? {}) as Record<string, unknown>), [DEACTIVATE_AFTER_WITHDRAW_KEY]: { by: input.userId, at: new Date().toISOString() } };
  const { error: saveError } = await admin.from("portal_connections").update({ settings, updated_by: input.userId } as never)
    .eq("organization_id", input.organizationId).eq("portal", definition.id);
  if (saveError) throw new Error("Dezactivarea de după retrageri nu a putut fi salvată. Nu am schimbat nimic.");
  const started = propertyIds.length > 0
    ? await deps.startWithdrawals(propertyIds.map((propertyId) => ({ propertyId, portalId: definition.id, enabled: false as const })))
    : { jobIds: [], queued: 0 };
  // Portalurile care citesc singure lista se retrag pe loc: dezactivarea poate veni imediat.
  const done = await completePendingDeactivations(admin, deps, input.organizationId).catch(() => [] as string[]);
  return { deactivated: done.includes(definition.id), queued: started.queued, jobIds: started.jobIds };
}

/**
 * Portalurile agenției care așteaptă dezactivarea: când nu mai au nicio retragere în coadă și niciun anunț bifat,
 * se dezactivează. Un anunț rămas bifat (retragere eșuată) ține portalul activ, ca retragerea să poată fi reîncercată.
 */
export async function completePendingDeactivations(admin: DeactivationAdmin, deps: Pick<WithdrawThenDeactivateDeps, "deactivate">, organizationId: string): Promise<string[]> {
  const { data: connections, error } = await admin.from("portal_connections").select("portal,activated,settings").eq("organization_id", organizationId);
  if (error) return [];
  const done: string[] = [];
  for (const row of (connections ?? []) as { portal: string; activated: boolean | null; settings: unknown }[]) {
    const pending = pendingDeactivation(row.settings);
    if (!pending || row.activated !== true) continue;
    try {
      if ((await withdrawingCount(admin, organizationId, row.portal)) > 0) continue;
      if ((await publishedCount(admin, organizationId, row.portal)) > 0) continue;
      await deps.deactivate({ organizationId, portalId: row.portal, actorId: pending.by });
      done.push(row.portal);
    } catch { /* se reia la următoarea trecere */ }
  }
  return done;
}

/** Dependențele reale: coada de grup și dezactivarea obișnuită, cu același jurnal. */
export async function realDeactivationDeps(input: { organizationId: string; userId: string }): Promise<WithdrawThenDeactivateDeps> {
  return {
    startWithdrawals: async (items) => {
      const { startPortalBulkJobCore, PORTAL_BULK_MAX_PAIRS } = await import("@/lib/portals/bulk-start.server");
      const jobIds: string[] = [];
      let queued = 0;
      for (let at = 0; at < items.length; at += PORTAL_BULK_MAX_PAIRS) {
        const started = await startPortalBulkJobCore({ organizationId: input.organizationId, superadmin: false, agentOnly: false, userId: input.userId, items: items.slice(at, at + PORTAL_BULK_MAX_PAIRS) });
        queued += started.queued;
        for (const id of started.jobIds) if (!jobIds.includes(id)) jobIds.push(id);
      }
      return { jobIds, queued };
    },
    deactivate: realDeactivate,
  };
}

export async function realDeactivate(input: { organizationId: string; portalId: string; actorId: string }) {
  const { applyPortalActivationForOrg } = await import("@/lib/portals.functions");
  return applyPortalActivationForOrg({ organizationId: input.organizationId, portalId: input.portalId, activated: false, actorId: input.actorId, source: "after_withdraw" });
}
