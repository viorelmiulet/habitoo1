import { isRetryablePortalBulkError } from "@/lib/portals/bulk";
import { isTimeoutLikeFailure, timeoutRetryDelayMs } from "@/lib/portals/transient-failure";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type PortalBulkAdmin = { from: (table: string) => any; rpc: (name: string, params?: any) => any };

export const BULK_RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000];

type ClaimedItem = {
  id: string; job_id: string; property_id: string; portal_key: string; enabled: boolean;
  promoted: boolean | null; attempts: number; max_attempts: number;
};

export type BulkApplyOutcome = { portalId: string; ok: boolean; message: string | null; code?: string | null; httpStatus?: number | null; action?: string | null };
export type BulkProcessDeps = {
  apply: (input: {
    organizationId: string; actorId: string; propertyId: string;
    selections: { portalId: string; enabled: boolean; promoted?: boolean }[];
  }) => Promise<BulkApplyOutcome[]>;
  /** PB2: portalul primește un apel extern; celelalte (feed, Partner API) se aplică împreună, fără limită pe portal. Implicit: toate. */
  isExternal?: (portalId: string) => boolean;
  /** PB2: portalurile care citesc singure lista, { cheie: nume }; retragerile lor se fac în lot, într-o tranzacție. */
  feedPortals?: () => Record<string, string>;
  now?: () => number;
  pause?: (ms: number) => Promise<void>;
};

/** PB2: textele unui anunț aflat deja în starea cerută; nu sunt eșecuri. */
export const BULK_ALREADY_WITHDRAWN = "Era deja retras.";
export const BULK_ALREADY_PUBLISHED = "Era deja publicat.";
/** Numai pentru o lipsă reală de răspuns. */
export const BULK_NO_RESULT = "Portalul nu a întors un rezultat.";
/** PB2: câte anunțuri lucrează deodată un lucrător și câte apeluri simultane primește cel mult un portal. */
export const BULK_PARALLEL_PROPERTIES = 6;
export const BULK_PORTAL_PARALLEL = 2;
const BULK_FEED_BATCH = 2_000;
/** Portaluri fără apel de publicare care au totuși pași proprii la retragere (coadă proprie, cache de feed): rămân pe drumul obișnuit. */
const BULK_PER_ITEM_PORTALS = new Set(["mvaimobiliare", "properstar"]);

export type BulkGate = <T>(key: string, run: () => Promise<T>) => Promise<T>;

/** Cel mult `limit` lucrări simultane pe aceeași cheie (portal); celelalte așteaptă la rând. */
export function createBulkGate(limit: number): BulkGate {
  const busy = new Map<string, number>();
  const waiting = new Map<string, (() => void)[]>();
  return async (key, run) => {
    while ((busy.get(key) ?? 0) >= limit) {
      await new Promise<void>((resolve) => { waiting.set(key, [...(waiting.get(key) ?? []), resolve]); });
    }
    busy.set(key, (busy.get(key) ?? 0) + 1);
    try { return await run(); } finally {
      busy.set(key, (busy.get(key) ?? 1) - 1);
      const queue = waiting.get(key) ?? [];
      const next = queue.shift();
      waiting.set(key, queue);
      next?.();
    }
  };
}

async function refreshJob(admin: PortalBulkAdmin, jobId: string, nowIso: string) {
  const { data: items } = await admin.from("portal_bulk_items").select("status").eq("job_id", jobId);
  const rows = (items ?? []) as { status: string }[];
  const done = rows.filter((row) => row.status === "ok" || row.status === "skipped").length;
  const failed = rows.filter((row) => row.status === "failed").length;
  const pending = rows.some((row) => row.status === "queued" || row.status === "running");
  await admin.from("portal_bulk_jobs").update({
    status: pending ? "running" : "done",
    done,
    failed,
    ...(pending ? {} : { finished_at: nowIso }),
  }).eq("id", jobId);
}

/** Bifele anunțului, recitite după aplicare; `null` = necitit, deci nu se afirmă nimic. */
async function readTicks(admin: PortalBulkAdmin, organizationId: string, propertyId: string): Promise<Set<string> | null> {
  try {
    const { data, error } = await admin.from("portal_publications").select("portal_key,enabled").eq("organization_id", organizationId).eq("property_id", propertyId);
    if (error || !Array.isArray(data)) return null;
    return new Set((data as { portal_key: string; enabled: boolean }[]).filter((row) => row.enabled === true).map((row) => row.portal_key));
  } catch { return null; }
}

export async function processPortalBulkProperty(
  admin: PortalBulkAdmin,
  input: { jobId: string; propertyId: string; organizationId: string; actorId: string },
  deps: BulkProcessDeps,
  gate: BulkGate = createBulkGate(BULK_PORTAL_PARALLEL),
) {
  const now = deps.now ?? Date.now;
  const { data: claimed } = await admin.rpc("claim_portal_bulk_property", {
    _job_id: input.jobId, _property_id: input.propertyId, _ttl_seconds: 120,
  });
  const items = (claimed ?? []) as ClaimedItem[];
  if (items.length === 0) return [];
  await admin.from("portal_bulk_jobs").update({ status: "running", started_at: new Date(now()).toISOString() }).eq("id", input.jobId).eq("status", "queued");

  const selection = (item: ClaimedItem) => ({ portalId: item.portal_key, enabled: item.enabled, ...(item.promoted === null ? {} : { promoted: item.promoted }) });
  // O excepție a aplicării devine eșecul acelor elemente, nu o lucrare agățată care se reia la nesfârșit.
  const run = async (part: ClaimedItem[]): Promise<BulkApplyOutcome[]> => {
    try {
      return await deps.apply({ organizationId: input.organizationId, actorId: input.actorId, propertyId: input.propertyId, selections: part.map(selection) });
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : "Operația nu a putut fi aplicată.";
      return part.map((item) => ({ portalId: item.portal_key, ok: false, message }));
    }
  };
  const external = items.filter((item) => (deps.isExternal ?? (() => true))(item.portal_key));
  const internal = items.filter((item) => !external.includes(item));
  // PB2: portalurile fără apel extern pleacă împreună; cele cu apel extern pe rând, sub limita portalului lor.
  const outcomes: BulkApplyOutcome[] = deps.isExternal ? [] : await run(items);
  if (deps.isExternal) {
    if (internal.length > 0) outcomes.push(...await run(internal));
    for (const item of external) outcomes.push(...await gate(item.portal_key, () => run([item])));
  }

  const nowIso = new Date(now()).toISOString();
  let ticks: Set<string> | null | undefined;
  for (const item of items) {
    let outcome = outcomes.find((entry) => entry.portalId === item.portal_key) ?? null;
    if (!outcome) {
      // PB2: fără rezultat = anunțul era deja în starea cerută, dacă bifa recitită o confirmă; altfel lipsă reală de răspuns.
      if (ticks === undefined) ticks = await readTicks(admin, input.organizationId, input.propertyId);
      outcome = ticks && ticks.has(item.portal_key) === item.enabled
        ? { portalId: item.portal_key, ok: true, message: item.enabled ? BULK_ALREADY_PUBLISHED : BULK_ALREADY_WITHDRAWN }
        : { portalId: item.portal_key, ok: false, message: BULK_NO_RESULT };
    } else if (outcome.ok && item.enabled && outcome.action === "none" && !outcome.message) {
      outcome = { ...outcome, message: BULK_ALREADY_PUBLISHED };
    }
    const attempts = item.attempts + 1;
    const timeoutLike = !outcome.ok && isTimeoutLikeFailure(outcome);
    const timeoutDelay = timeoutLike ? timeoutRetryDelayMs({ portalId: item.portal_key, attemptNumber: attempts }) : null;
    if (outcome.ok) {
      await admin.from("portal_bulk_items").update({ status: "ok", attempts, message: outcome.message, locked_until: null, finished_at: nowIso }).eq("id", item.id);
    } else if (timeoutLike) {
      // Timeout / rețea: 30 s, 2 min, doar la portalurile idempotente.
      await admin.from("portal_bulk_items").update(timeoutDelay === null
        ? { status: "failed", attempts, message: outcome.message, locked_until: null, finished_at: nowIso }
        : { status: "queued", attempts, message: outcome.message, locked_until: null, next_attempt_at: new Date(now() + timeoutDelay).toISOString() }).eq("id", item.id);
    } else if (attempts < item.max_attempts && isRetryablePortalBulkError({ ...outcome, portalId: item.portal_key })) {
      const delay = BULK_RETRY_DELAYS_MS[Math.min(attempts - 1, BULK_RETRY_DELAYS_MS.length - 1)] ?? BULK_RETRY_DELAYS_MS[0];
      await admin.from("portal_bulk_items").update({ status: "queued", attempts, message: outcome.message, locked_until: null, next_attempt_at: new Date(now() + delay).toISOString() }).eq("id", item.id);
    } else {
      await admin.from("portal_bulk_items").update({ status: "failed", attempts, message: outcome.message, locked_until: null, finished_at: nowIso }).eq("id", item.id);
    }
  }
  await refreshJob(admin, input.jobId, nowIso);
  return outcomes;
}

/**
 * PB2: retragerile de pe portalurile care citesc singure lista, în lot (`portal_bulk_withdraw_feed`): bifa, jurnalul
 * și numărătorile lotului într-o tranzacție, fără apel extern. O eroare lasă elementele în coadă pentru drumul obișnuit.
 */
export async function runPortalBulkFeedPass(admin: PortalBulkAdmin, deps: Pick<BulkProcessDeps, "feedPortals">, opts: { budgetMs?: number } = {}): Promise<{ processed: number; withdrawn: number }> {
  const portals = deps.feedPortals?.() ?? {};
  const total = { processed: 0, withdrawn: 0 };
  if (Object.keys(portals).length === 0) return total;
  const started = Date.now();
  for (let round = 0; round < 20; round += 1) {
    if (opts.budgetMs !== undefined && Date.now() - started > opts.budgetMs) break;
    const { data, error } = await admin.rpc("portal_bulk_withdraw_feed", { _portals: portals, _limit: BULK_FEED_BATCH });
    const result = data as { processed?: number; withdrawn?: number } | null;
    if (error || !result?.processed) break;
    total.processed += result.processed;
    total.withdrawn += result.withdrawn ?? 0;
    if (result.processed < BULK_FEED_BATCH) break;
  }
  return total;
}

/**
 * PB2: o trecere a lucrătorului. Întâi retragerile din feed, în lot; apoi anunțurile cu apel extern, luate pe rând
 * de la fiecare agenție (`portal_bulk_next`) și lucrate în paralel limitat. Ce s-a terminat nu se mai ia a doua oară.
 */
export async function runPortalBulkTick(admin: PortalBulkAdmin, deps: BulkProcessDeps, opts: { maxProperties: number; budgetMs: number; parallel?: number }) {
  const started = Date.now();
  const spent = () => Date.now() - started;
  await runPortalBulkFeedPass(admin, deps, { budgetMs: opts.budgetMs }).catch(() => ({ processed: 0, withdrawn: 0 }));
  const gate = createBulkGate(BULK_PORTAL_PARALLEL);
  const results: BulkApplyOutcome[][] = [];
  const seen = new Set<string>();
  let taken = 0;
  while (taken < opts.maxProperties && spent() <= opts.budgetMs) {
    const { data, error } = await admin.rpc("portal_bulk_next", { _limit: Math.min(opts.maxProperties - taken, 60) });
    const rows = ((error ? [] : data) ?? []) as { job_id: string; property_id: string; organization_id: string; requested_by: string | null }[];
    const queue = rows.filter((row) => row.requested_by && !seen.has(`${row.job_id}|${row.property_id}`));
    if (queue.length === 0) break;
    const worker = async () => {
      for (;;) {
        const row = queue.shift();
        if (!row || spent() > opts.budgetMs) return;
        seen.add(`${row.job_id}|${row.property_id}`);
        taken += 1;
        results.push(await processPortalBulkProperty(admin, {
          jobId: row.job_id, propertyId: row.property_id,
          organizationId: row.organization_id, actorId: row.requested_by as string,
        }, deps, gate));
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.parallel ?? BULK_PARALLEL_PROPERTIES, queue.length)) }, worker));
  }
  return results;
}

export async function realPortalBulkDeps(): Promise<BulkProcessDeps> {
  const { applyPortalSelectionForOrg } = await import("@/lib/portals.functions");
  const { applyBulkSelections } = await import("@/lib/portals/bulk-catalog");
  const { getPortalDefinition, portalDisplayName, PORTALS } = await import("@/lib/portals/registry");
  const { FACEBOOK_CATALOG_PORTAL_KEY } = await import("@/lib/facebook-catalog-status");
  /** Portalul citește singur lista (feed sau Partner API): la retragere nu există apel extern. */
  const readsOurList = (portalId: string) => {
    const definition = getPortalDefinition(portalId);
    return Boolean(definition) && definition?.status === "available" && !definition.capabilities.includes("publish_listing")
      && !BULK_PER_ITEM_PORTALS.has(portalId) && portalId !== FACEBOOK_CATALOG_PORTAL_KEY;
  };
  return {
    isExternal: (portalId) => !readsOurList(portalId),
    feedPortals: () => Object.fromEntries(PORTALS.filter((portal) => readsOurList(portal.id)).map((portal) => [portal.id, portalDisplayName(portal.id)])),
    // Catalog Facebook nu trece prin fluxul portalurilor: doar bifa, prin setFacebookCatalogEnabled.
    apply: (input) => applyBulkSelections({
      applyPortals: async (portalInput) => {
        const result = await applyPortalSelectionForOrg({
          organizationId: portalInput.organizationId, superadmin: false, actorId: portalInput.actorId,
          data: { propertyId: portalInput.propertyId, selections: portalInput.selections, syncExisting: false },
        });
        return result.results.map((entry) => ({ portalId: entry.portalId, ok: entry.ok, message: entry.message, code: entry.code, httpStatus: entry.httpStatus, action: entry.action }));
      },
      catalogReason: async (organizationId, propertyId) => {
        const [{ supabaseAdmin }, { facebookEligibility }] = await Promise.all([
          import("@/integrations/supabase/client.server"),
          import("@/lib/site-feed/facebook-catalog-optin.server"),
        ]);
        return (await facebookEligibility(supabaseAdmin, organizationId, [propertyId])).get(propertyId) ?? null;
      },
      setCatalog: async (catalogInput) => {
        const [{ supabaseAdmin }, { setFacebookCatalogEnabled }] = await Promise.all([
          import("@/integrations/supabase/client.server"),
          import("@/lib/site-feed/facebook-catalog-optin.server"),
        ]);
        return setFacebookCatalogEnabled(supabaseAdmin, {
          organizationId: catalogInput.organizationId, propertyIds: [catalogInput.propertyId],
          enabled: catalogInput.enabled, actorId: catalogInput.actorId, source: "bulk_publishing",
        });
      },
    }, input),
  };
}
