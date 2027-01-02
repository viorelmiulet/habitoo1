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
  /**
   * PB3: limita comună pentru tot Habitoo a unui portal (`key` poate grupa mai multe portaluri); se împarte pe rând
   * între agențiile care au de lucru. `null` = portal cu cont de agenție: limita se aplică separat, pe agenție.
   */
  sharedLimit?: (portalId: string) => { key: string; limit: number } | null;
  /** RG2: după o felie de lucru a unei agenții: portalurile care așteptau ultima retragere se dezactivează. */
  afterAgency?: (organizationId: string) => Promise<void>;
  now?: () => number;
  pause?: (ms: number) => Promise<void>;
};

/** PB2: textele unui anunț aflat deja în starea cerută; nu sunt eșecuri. */
export const BULK_ALREADY_WITHDRAWN = "Era deja retras.";
export const BULK_ALREADY_PUBLISHED = "Era deja publicat.";
/** Numai pentru o lipsă reală de răspuns. */
export const BULK_NO_RESULT = "Portalul nu a întors un rezultat.";
/** PB3: câte agenții se lucrează deodată pe tot serverul și câte anunțuri deodată în coada unei agenții. */
export const BULK_PARALLEL_AGENCIES = 4;
export const BULK_PARALLEL_PROPERTIES = 3;
/** Câte apeluri simultane primește cel mult un portal de la o agenție. */
export const BULK_PORTAL_PARALLEL = 2;
/** PB3: blocarea cozii unei agenții expiră singură; o execuție căzută eliberează coada după atât. */
export const BULK_LEASE_SECONDS = 120;
const BULK_LEASE_RENEW_MS = 20_000;
/** PB3: cât lucrează o agenție înainte să lase rândul, când sunt mai multe agenții decât locuri. */
export const BULK_AGENCY_SLICE_MS = 15_000;
const BULK_FEED_BATCH = 2_000;
/** Portaluri fără apel de publicare care au totuși pași proprii la retragere (coadă proprie, cache de feed): rămân pe drumul obișnuit. */
/** PB3: portaluri la care Habitoo are un singur cont pentru toate agențiile; limita lor este comună. */
const BULK_PLATFORM_ACCOUNT_PORTALS = new Set(["ofera"]);
const BULK_PER_ITEM_PORTALS = new Set(["mvaimobiliare", "properstar"]);

export type BulkGate = <T>(key: string, run: () => Promise<T>) => Promise<T>;

/**
 * PB3: limită comună între agenții. Cel mult `limit` lucrări simultane pe aceeași cheie; când se eliberează un loc,
 * îl primește agenția care a așteptat cel mai mult de la ultimul ei rând, deci locurile se împart egal.
 */
export function createFairBulkGate() {
  const state = new Map<string, { busy: number; seq: number; last: Map<string, number>; waiting: Map<string, (() => void)[]> }>();
  return async <T>(key: string, limit: number, party: string, run: () => Promise<T>): Promise<T> => {
    const s = state.get(key) ?? { busy: 0, seq: 0, last: new Map<string, number>(), waiting: new Map<string, (() => void)[]>() };
    state.set(key, s);
    if (s.busy < Math.max(1, limit) && s.waiting.size === 0) s.busy += 1;
    else await new Promise<void>((resolve) => { s.waiting.set(party, [...(s.waiting.get(party) ?? []), resolve]); });
    s.seq += 1;
    s.last.set(party, s.seq);
    try { return await run(); } finally {
      // Locul trece direct la agenția aflată la rând; fără nimeni în așteptare, se eliberează.
      let next: string | null = null;
      for (const candidate of s.waiting.keys()) if (next === null || (s.last.get(candidate) ?? 0) < (s.last.get(next) ?? 0)) next = candidate;
      const queue = next === null ? [] : s.waiting.get(next) ?? [];
      const resolve = queue.shift();
      if (next !== null && queue.length === 0) s.waiting.delete(next);
      if (resolve) resolve(); else s.busy -= 1;
    }
  };
}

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
 * Retragerile de pe portalurile care citesc singure lista, în lot, din coada unei agenții (`portal_bulk_withdraw_feed`):
 * bifa, jurnalul și numărătorile lotului într-o tranzacție, fără apel extern. O eroare lasă elementele în coadă.
 */
export async function runPortalBulkFeedPass(admin: PortalBulkAdmin, deps: Pick<BulkProcessDeps, "feedPortals">, opts: { organizationId: string; budgetMs?: number }): Promise<{ processed: number; withdrawn: number }> {
  const portals = deps.feedPortals?.() ?? {};
  const total = { processed: 0, withdrawn: 0 };
  if (Object.keys(portals).length === 0) return total;
  const started = Date.now();
  for (let round = 0; round < 20; round += 1) {
    if (opts.budgetMs !== undefined && Date.now() - started > opts.budgetMs) break;
    const { data, error } = await admin.rpc("portal_bulk_withdraw_feed", { _org: opts.organizationId, _portals: portals, _limit: BULK_FEED_BATCH });
    const result = data as { processed?: number; withdrawn?: number } | null;
    if (error || !result?.processed) break;
    total.processed += result.processed;
    total.withdrawn += result.withdrawn ?? 0;
    if (result.processed < BULK_FEED_BATCH) break;
  }
  return total;
}

const newWorkerId = () => globalThis.crypto.randomUUID();

/**
 * PB3: retragerile din feed ale unei agenții, pe loc, la pornirea unei acțiuni. Ia coada agenției numai dacă nu o
 * lucrează altcineva; altfel elementele rămân pentru execuția aflată în curs.
 */
export async function runAgencyFeedNow(admin: PortalBulkAdmin, deps: Pick<BulkProcessDeps, "feedPortals" | "afterAgency">, organizationId: string): Promise<{ processed: number; withdrawn: number }> {
  const worker = newWorkerId();
  const { data, error } = await admin.rpc("portal_bulk_claim_agencies", { _worker: worker, _limit: 1, _ttl_seconds: 30, _max_active: 1_000_000, _only: organizationId });
  if (error || !Array.isArray(data) || data.length === 0) return { processed: 0, withdrawn: 0 };
  try { return await runPortalBulkFeedPass(admin, deps, { organizationId, budgetMs: 8_000 }); }
  finally {
    await admin.rpc("portal_bulk_lease_release", { _org: organizationId, _worker: worker });
    await deps.afterAgency?.(organizationId).catch(() => undefined);
  }
}

/** PB3: o felie de lucru din coada unei agenții, cât timp execuția mai ține blocarea ei. */
async function runAgencyQueue(admin: PortalBulkAdmin, deps: BulkProcessDeps, input: {
  organizationId: string; worker: string; until: number; parallel: number; gate: BulkGate; room: () => number; take: () => void;
}): Promise<{ results: BulkApplyOutcome[][]; worked: number }> {
  const results: BulkApplyOutcome[][] = [];
  const feed = await runPortalBulkFeedPass(admin, deps, { organizationId: input.organizationId, budgetMs: Math.max(0, input.until - Date.now()) }).catch(() => ({ processed: 0, withdrawn: 0 }));
  let worked = feed.processed;
  let renewed = Date.now();
  let held = true;
  const seen = new Set<string>();
  const holds = async () => {
    if (!held || Date.now() - renewed < BULK_LEASE_RENEW_MS) return held;
    renewed = Date.now();
    const { data, error } = await admin.rpc("portal_bulk_lease_renew", { _org: input.organizationId, _worker: input.worker, _ttl_seconds: BULK_LEASE_SECONDS });
    held = !error && data === true;
    return held;
  };
  while (held && input.room() > 0 && Date.now() <= input.until) {
    const { data, error } = await admin.rpc("portal_bulk_next_agency", { _org: input.organizationId, _limit: Math.min(input.room(), 30) });
    const rows = ((error ? [] : data) ?? []) as { job_id: string; property_id: string; organization_id: string; requested_by: string | null }[];
    const queue = rows.filter((row) => row.requested_by && !seen.has(`${row.job_id}|${row.property_id}`));
    if (queue.length === 0) break;
    const lane = async () => {
      for (;;) {
        if (Date.now() > input.until || input.room() <= 0 || !(await holds())) return;
        const row = queue.shift();
        if (!row) return;
        seen.add(`${row.job_id}|${row.property_id}`);
        input.take();
        const outcomes = await processPortalBulkProperty(admin, {
          jobId: row.job_id, propertyId: row.property_id, organizationId: row.organization_id, actorId: row.requested_by as string,
        }, deps, input.gate);
        results.push(outcomes);
        if (outcomes.length > 0) worked += 1;
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(input.parallel, queue.length)) }, lane));
  }
  return { results, worked };
}

/**
 * PB3: o trecere a lucrătorului. Fiecare agenție are coada ei (după `organization_id`), lucrată separat și în
 * paralel cu ale celorlalte: cel mult `agencies` agenții deodată pe tot serverul, o singură execuție pe agenție
 * (`portal_bulk_claim_agencies`, blocare care expiră singură). Peste limită, agențiile intră prin rotație, câte o
 * felie de timp. Limita comună a unui portal se împarte între agenții; limita pe cont de agenție se aplică separat.
 */
export async function runPortalBulkTick(admin: PortalBulkAdmin, deps: BulkProcessDeps, opts: {
  maxProperties: number; budgetMs: number; agencies?: number; parallel?: number; sliceMs?: number; workerId?: string;
}) {
  const deadline = Date.now() + opts.budgetMs;
  const worker = opts.workerId ?? newWorkerId();
  const agencies = Math.max(1, opts.agencies ?? BULK_PARALLEL_AGENCIES);
  const shared = createFairBulkGate();
  const own = createBulkGate(BULK_PORTAL_PARALLEL);
  const results: BulkApplyOutcome[][] = [];
  const idle = new Set<string>();
  let taken = 0;
  const lane = async () => {
    while (Date.now() <= deadline && taken < opts.maxProperties) {
      const { data, error } = await admin.rpc("portal_bulk_claim_agencies", { _worker: worker, _limit: 1, _ttl_seconds: BULK_LEASE_SECONDS, _max_active: agencies });
      const organizationId = (((error ? [] : data) ?? []) as { organization_id: string }[])[0]?.organization_id;
      if (!organizationId) return;
      try {
        // O agenție care nu a avut nimic de lucrat la rândul trecut nu se mai ia în aceeași trecere.
        if (idle.has(organizationId)) return;
        const gate: BulkGate = (portalId, run) => {
          const limit = deps.sharedLimit?.(portalId) ?? null;
          return limit ? shared(limit.key, limit.limit, organizationId, run) : own(`${organizationId}|${portalId}`, run);
        };
        const slice = await runAgencyQueue(admin, deps, {
          organizationId, worker, until: Math.min(deadline, Date.now() + (opts.sliceMs ?? BULK_AGENCY_SLICE_MS)),
          parallel: opts.parallel ?? BULK_PARALLEL_PROPERTIES, gate,
          room: () => opts.maxProperties - taken, take: () => { taken += 1; },
        });
        results.push(...slice.results);
        if (slice.worked === 0) idle.add(organizationId);
      } finally {
        await admin.rpc("portal_bulk_lease_release", { _org: organizationId, _worker: worker });
        await deps.afterAgency?.(organizationId).catch(() => undefined);
      }
    }
  };
  await Promise.all(Array.from({ length: agencies }, lane));
  return results;
}

export async function realPortalBulkDeps(): Promise<BulkProcessDeps> {
  const { applyPortalSelectionForOrg } = await import("@/lib/portals.functions");
  const { applyBulkSelections } = await import("@/lib/portals/bulk-catalog");
  const { getPortalDefinition, portalDisplayName, PORTALS } = await import("@/lib/portals/registry");
  const { FACEBOOK_CATALOG_PORTAL_KEY } = await import("@/lib/facebook-catalog-status");
  const { HEAVY_PUBLISH_PORTALS, MAX_PARALLEL_HEAVY } = await import("@/lib/portals/publish-jobs.server");
  const { PACED_PUBLISH_PORTALS } = await import("@/lib/portals/transient-failure");
  /** Portalul citește singur lista (feed sau Partner API): la retragere nu există apel extern. */
  const readsOurList = (portalId: string) => {
    const definition = getPortalDefinition(portalId);
    return Boolean(definition) && definition?.status === "available" && !definition.capabilities.includes("publish_listing")
      && !BULK_PER_ITEM_PORTALS.has(portalId) && portalId !== FACEBOOK_CATALOG_PORTAL_KEY;
  };
  return {
    isExternal: (portalId) => !readsOurList(portalId),
    // PB3: aceleași limite comune ca la publicările obișnuite; restul portalurilor au cont de agenție.
    sharedLimit: (portalId) => (PACED_PUBLISH_PORTALS.includes(portalId) ? { key: portalId, limit: 1 }
      : HEAVY_PUBLISH_PORTALS.includes(portalId) ? { key: "heavy", limit: MAX_PARALLEL_HEAVY }
      : BULK_PLATFORM_ACCOUNT_PORTALS.has(portalId) ? { key: portalId, limit: BULK_PORTAL_PARALLEL } : null),
    afterAgency: async (organizationId) => {
      const [{ supabaseAdmin }, { completePendingDeactivations, realDeactivate }] = await Promise.all([
        import("@/integrations/supabase/client.server"), import("@/lib/portals/portal-deactivation.server"),
      ]);
      await completePendingDeactivations(supabaseAdmin as never, { deactivate: realDeactivate }, organizationId);
    },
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
