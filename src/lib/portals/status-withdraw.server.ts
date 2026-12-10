import { readPortalRows } from "./paginated-read.server";
/**
 * Retragerea automată de pe portaluri când proprietatea devine „Vândut”,
 * „Închiriat” sau „Arhivat” (server-only).
 *
 * Statusul se salvează imediat; retragerile intră într-o coadă durabilă
 * (`portal_status_withdraw_items`), procesată de un worker cron armat la
 * punerea în coadă, cu reîncercări. Worker-ul folosește EXACT calea debifării
 * manuale (`applyPortalSelectionForOrg` → `performPortalWithdraw`). Nimic nu
 * se republică automat la revenirea în „Activ”.
 */
import { getPortalDefinition } from "@/lib/portals/registry";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type StatusWithdrawAdmin = {
  from: (table: string) => any;
  rpc: (name: string, params?: any) => any;
};

export type StatusWithdrawReason = "status_sold" | "status_rented" | "archived" | "deleted";

export const STATUS_WITHDRAW_REASON_LABEL: Record<StatusWithdrawReason, string> = {
  status_sold: "Vândut",
  status_rented: "Închiriat",
  archived: "Arhivat",
  deleted: "Șters",
};

/** Statusurile proprietății care declanșează retragerea. */
export function withdrawReasonForStatus(status: string): StatusWithdrawReason | null {
  if (status === "sold") return "status_sold";
  if (status === "rented") return "status_rented";
  if (status === "archived") return "archived";
  return null;
}

/** Statusul proprietății care corespunde motivului (pentru anulare la revenire). */
const STATUS_FOR_REASON: Record<StatusWithdrawReason, string[]> = {
  status_sold: ["sold", "archived"],
  status_rented: ["rented", "archived"],
  archived: ["archived", "sold", "rented"],
  deleted: [],
};

export const MANUAL_WITHDRAW_TEXT = "trebuie retras manual din contul portalului";

/**
 * Cerere „toate portalurile”: o pune în coadă baza de date când o copie din ansamblu preia
 * starea originalului (SY2). Lucrătorul o desface cu `enqueueStatusWithdrawals`, deci cu exact
 * planul unei schimbări manuale de status.
 */
export const STATUS_WITHDRAW_FANOUT_KEY = "__all__";

/** Portal cu publicare, dar fără retragere în API. */
export function isManualWithdrawPortal(portalKey: string): boolean {
  const def = getPortalDefinition(portalKey);
  if (!def) return false;
  return (
    def.capabilities.includes("publish_listing") &&
    !def.capabilities.includes("withdraw_listing") &&
    // Portalurile cu feed (ex. HomePitch) retrag prin dispariția din feed.
    !def.capabilities.includes("feed_pull")
  );
}

/** Pauzele dintre încercări: 1, 5, 15, 60 minute. */
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];

export type PlannedWithdrawal = {
  propertyId: string;
  portalId: string;
  portalName: string;
  manual: boolean;
};

/** Ce s-ar retrage: portalurile cu publicare activă (bifă activă). */
export async function planStatusWithdrawals(
  admin: StatusWithdrawAdmin,
  organizationId: string,
  propertyIds: string[],
): Promise<PlannedWithdrawal[]> {
  if (propertyIds.length === 0) return [];
  const { data } = await readPortalRows(() => admin
    .from("portal_publications")
    .select("property_id, portal_key")
    .eq("organization_id", organizationId)
    .eq("enabled", true)
    .in("property_id", propertyIds));
  const out: PlannedWithdrawal[] = [];
  for (const row of (data ?? []) as { property_id: string; portal_key: string }[]) {
    const def = getPortalDefinition(row.portal_key);
    if (!def) continue;
    out.push({
      propertyId: row.property_id,
      portalId: def.id,
      portalName: def.display_name,
      manual: isManualWithdrawPortal(def.id),
    });
  }
  return out.sort((a, b) =>
    a.propertyId === b.propertyId
      ? a.portalName.localeCompare(b.portalName)
      : a.propertyId.localeCompare(b.propertyId),
  );
}

export type EnqueueDeps = {
  /** Jurnalul de operații al portalului (`portal_operation_logs`). */
  logOperation: (input: {
    organizationId: string;
    portal: string;
    operation: string;
    success: boolean;
    errorMessage?: string | null;
    propertyId?: string | null;
    actorId?: string | null;
  }) => Promise<void>;
};

/**
 * Pune în coadă retragerile. Portalurile fără retragere în API se marchează
 * imediat „retragere manuală”, fără niciun apel, iar selecția devine inactivă.
 */
export async function enqueueStatusWithdrawals(
  admin: StatusWithdrawAdmin,
  input: {
    organizationId: string;
    propertyIds: string[];
    reason: StatusWithdrawReason;
    actorId: string | null;
  },
  deps: EnqueueDeps,
): Promise<{ queued: PlannedWithdrawal[]; manual: PlannedWithdrawal[]; armed: boolean }> {
  const plan = await planStatusWithdrawals(admin, input.organizationId, input.propertyIds);
  const queued = plan.filter((item) => !item.manual);
  const manual = plan.filter((item) => item.manual);
  if (plan.length === 0) return { queued, manual, armed: true };

  // O singură tranzacție: retragerile manuale, toate joburile, auditul și armarea.
  const { error } = await admin.rpc("start_status_withdrawals", {
    _org: input.organizationId,
    _actor: input.actorId,
    _reason: input.reason,
    _queued: queued.map((item) => ({ property_id: item.propertyId, portal_key: item.portalId })),
    _manual: manual.map((item) => ({
      property_id: item.propertyId,
      portal_key: item.portalId,
      message: `${item.portalName}: ${MANUAL_WITHDRAW_TEXT}.`,
    })),
  });
  if (error) throw new Error(error.message);

  for (const item of manual) {
    await deps.logOperation({
      organizationId: input.organizationId,
      portal: item.portalId,
      operation: "auto_withdraw_manual_required",
      success: false,
      errorMessage: `Motiv: ${input.reason}. ${MANUAL_WITHDRAW_TEXT}.`,
      propertyId: item.propertyId,
      actorId: input.actorId,
    });
  }
  const armed = true;
  return { queued, manual, armed };
}

/* -------------------------------- worker -------------------------------- */

export type WithdrawOutcome = { ok: boolean; manual?: boolean; message: string };

export type ProcessDeps = {
  /**
   * Retragerea pe calea debifării: `applyPortalSelectionForOrg` cu
   * `enabled:false`, iar dacă bifa era deja inactivă (reîncercare),
   * `performPortalWithdraw` direct — aceeași funcție pe care o apelează debifarea.
   */
  withdraw: (input: {
    organizationId: string;
    propertyId: string;
    portalId: string;
    actorId: string | null;
    reason: StatusWithdrawReason;
  }) => Promise<WithdrawOutcome>;
  /** Desface o cerere „toate portalurile” în retragerile obișnuite, câte una pe portal bifat. */
  expand?: (input: {
    organizationId: string;
    propertyId: string;
    actorId: string | null;
    reason: StatusWithdrawReason;
  }) => Promise<{ queued: number; manual: number }>;
  now?: () => number;
};

type ItemRow = {
  id: string;
  organization_id: string;
  property_id: string;
  portal_key: string;
  reason: StatusWithdrawReason;
  attempts: number;
  max_attempts: number;
  requested_by: string | null;
};

/** Procesează o singură pereche (proprietate, portal). Eșecurile nu le blochează pe celelalte. */
export async function processStatusWithdrawItem(
  admin: StatusWithdrawAdmin,
  itemId: string,
  deps: ProcessDeps,
): Promise<{ status: string; message: string | null }> {
  const now = deps.now ?? Date.now;
  const { data: claimed } = await admin.rpc("claim_portal_status_withdraw_item", {
    _item_id: itemId,
    _ttl_seconds: 120,
  });
  const item = (Array.isArray(claimed) ? claimed[0] : claimed) as ItemRow | undefined;
  if (!item) return { status: "skipped", message: null };

  const { data: property } = await admin
    .from("properties")
    .select("id, status, assigned_to, reference, title, deleted_at")
    .eq("id", item.property_id)
    .maybeSingle();

  // Proprietatea a revenit în „Activ” înainte de retragere: nu mai retragem.
  const stillApplies =
    property &&
    (item.reason === "deleted"
      ? Boolean(property.deleted_at)
      : STATUS_FOR_REASON[item.reason].includes(String(property.status)));
  if (!stillApplies) {
    await admin
      .from("portal_status_withdraw_items")
      .update({
        status: "cancelled",
        locked_until: null,
        finished_at: new Date(now()).toISOString(),
        message: "Anulată: proprietatea și-a schimbat statusul înainte de retragere.",
      })
      .eq("id", item.id);
    return { status: "cancelled", message: null };
  }

  if (item.portal_key === STATUS_WITHDRAW_FANOUT_KEY) {
    return expandFanoutItem(admin, item, deps, now());
  }

  let outcome: WithdrawOutcome;
  try {
    outcome = await deps.withdraw({
      organizationId: item.organization_id,
      propertyId: item.property_id,
      portalId: item.portal_key,
      actorId: item.requested_by,
      reason: item.reason,
    });
  } catch (error) {
    outcome = { ok: false, message: error instanceof Error ? error.message : "Eroare necunoscută." };
  }

  const attempts = item.attempts + 1;
  const nowIso = new Date(now()).toISOString();
  const audit = (action: string, extra: Record<string, unknown>) =>
    admin.from("audit_logs").insert({
      organization_id: item.organization_id,
      actor_id: item.requested_by,
      action,
      entity: "property",
      entity_id: item.property_id,
      new_values: { portal: item.portal_key, reason: item.reason, attempts, ...extra },
    });

  if (outcome.ok || outcome.manual) {
    const status = outcome.ok ? "done" : "manual_required";
    await admin
      .from("portal_status_withdraw_items")
      .update({
        status,
        attempts,
        locked_until: null,
        last_error: null,
        message: outcome.message,
        finished_at: nowIso,
      })
      .eq("id", item.id);
    await audit(
      outcome.ok ? "portal_auto_withdraw_succeeded" : "portal_auto_withdraw_manual_required",
      { message: outcome.message },
    );
    return { status, message: outcome.message };
  }

  if (attempts < item.max_attempts) {
    const delay = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)]!;
    await admin
      .from("portal_status_withdraw_items")
      .update({
        status: "queued",
        attempts,
        locked_until: null,
        last_error: outcome.message,
        next_attempt_at: new Date(now() + delay).toISOString(),
      })
      .eq("id", item.id);
    return { status: "queued", message: outcome.message };
  }

  await admin
    .from("portal_status_withdraw_items")
    .update({
      status: "failed",
      attempts,
      locked_until: null,
      last_error: outcome.message,
      finished_at: nowIso,
    })
    .eq("id", item.id);
  await audit("portal_auto_withdraw_failed", { error: outcome.message });

  // Adapter failures normally notify in executeListingAction. An exception before
  // that point still gets an alert; the stable ID suppresses retry duplicates.
  try {
    const { notifyPortalFailure } = await import("@/lib/portals/failure-notification.server");
    await notifyPortalFailure(admin, {
      organizationId: item.organization_id,
      propertyId: item.property_id,
      portalKey: item.portal_key,
      portalName: getPortalDefinition(item.portal_key)?.display_name ?? item.portal_key,
      error: outcome.message,
    });
  } catch {
    // Alerts never block the withdrawal queue.
  }
  return { status: "failed", message: outcome.message };
}

/** Cererea „toate portalurile”: pune retragerile obișnuite în coadă; la eșec se reîncearcă, fără notificări. */
async function expandFanoutItem(
  admin: StatusWithdrawAdmin,
  item: ItemRow,
  deps: ProcessDeps,
  nowMs: number,
): Promise<{ status: string; message: string | null }> {
  const attempts = item.attempts + 1;
  const table = () => admin.from("portal_status_withdraw_items");
  try {
    if (!deps.expand) throw new Error("Desfacerea cererii nu este disponibilă.");
    const out = await deps.expand({
      organizationId: item.organization_id,
      propertyId: item.property_id,
      actorId: item.requested_by,
      reason: item.reason,
    });
    const message = `Retrageri puse în coadă: ${out.queued}; de retras manual: ${out.manual}.`;
    await table()
      .update({ status: "done", attempts, locked_until: null, last_error: null, message, finished_at: new Date(nowMs).toISOString() })
      .eq("id", item.id);
    return { status: "done", message };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Eroare necunoscută.";
    const exhausted = attempts >= item.max_attempts;
    const delay = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)]!;
    await table()
      .update(
        exhausted
          ? { status: "failed", attempts, locked_until: null, last_error: message, finished_at: new Date(nowMs).toISOString() }
          : { status: "queued", attempts, locked_until: null, last_error: message, next_attempt_at: new Date(nowMs + delay).toISOString() },
      )
      .eq("id", item.id);
    return { status: exhausted ? "failed" : "queued", message };
  }
}

/** Rulează worker-ul pe elementele scadente. */
export async function runStatusWithdrawTick(
  admin: StatusWithdrawAdmin,
  deps: ProcessDeps,
  opts: { maxItems: number; budgetMs: number },
) {
  const started = Date.now();
  const nowIso = new Date((deps.now ?? Date.now)()).toISOString();
  const { data: items } = await admin
    .from("portal_status_withdraw_items")
    .select("id")
    .in("status", ["queued", "running"])
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${nowIso}`)
    .order("created_at", { ascending: true })
    .limit(opts.maxItems);
  const results: { id: string; status: string }[] = [];
  for (const row of (items ?? []) as { id: string }[]) {
    if (Date.now() - started > opts.budgetMs) break;
    const out = await processStatusWithdrawItem(admin, row.id, deps);
    results.push({ id: row.id, status: out.status });
  }
  return results;
}

/** Dependențele reale: calea debifării. */
export async function realProcessDeps(admin: StatusWithdrawAdmin): Promise<ProcessDeps> {
  const { applyPortalSelectionForOrg, performPortalWithdraw } = await import(
    "@/lib/portals.functions"
  );
  return {
    expand: async ({ organizationId, propertyId, actorId, reason }) => {
      const { logOperation } = await import("@/lib/portals.functions");
      const out = await enqueueStatusWithdrawals(
        admin,
        { organizationId, propertyIds: [propertyId], reason, actorId },
        { logOperation: async (i) => void (await logOperation(i)) },
      );
      return { queued: out.queued.length, manual: out.manual.length };
    },
    withdraw: async ({ organizationId, propertyId, portalId, actorId, reason }) => {
      const res = await applyPortalSelectionForOrg({
        organizationId,
        superadmin: true,
        actorId: actorId ?? (null as unknown as string),
        data: { propertyId, selections: [{ portalId, enabled: false }], syncExisting: false },
        withdrawReason: reason,
      });
      const r = res.results.find((x) => x.portalId === portalId);
      if (r) return { ok: r.ok, message: r.message ?? "" };
      // Bifa era deja inactivă (reîncercare): aceeași retragere, direct.
      const w = await performPortalWithdraw({
        organizationId,
        actorId,
        portalId,
        propertyId,
        withdrawReason: reason,
      });
      return { ok: w.ok, manual: w.manual, message: w.message };
    },
  };
}
