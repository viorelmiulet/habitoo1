import { hydratePropertyPortalTexts } from "@/lib/property-portal-texts.server";
import { readDevelopmentContacts } from "@/lib/developments/contact.server";
/**
 * Recomputes the Partner API state for (portal, agency) pairs and records
 * events. Eligibility is the feed's: selectedPropertyIdsForPortal (activated
 * agency + listing selected for the portal + agent phone rule) followed by the
 * same property filters and isPropertyFeedEligible used by the JSON feed.
 */
import { digest } from "./core.server";
import { VAT_ROLLOUT_SETTING, partnerVatIncluded } from "@/lib/price-vat";
import {selectedDevelopmentIds} from '@/lib/developments/portal-selections.server';
import { SANDBOX_AGENCY_ID } from "./sandbox";
import {
  diffAgents, diffListings, mapPartnerAgent, mapPartnerListing,
  mapListingExtras,
  type AgentChange, type AgentStateRow, type ListingChange, type ListingExtras, type ListingExtrasRow, type ListingStateRow, type PartnerAgent, type PartnerDevelopment, type PartnerListing,
} from "./schema";
import { diffDevelopments, eligiblePartnerDevelopments, type DevelopmentChange, type DevelopmentStateRow } from "./developments";

export type AgencyChange = { organization_id: string; active: boolean };
export type SyncBatch = { agencies: AgencyChange[]; listings: ListingChange[]; agents: AgentChange[]; developments: DevelopmentChange[] };
export type SyncDeps = {
  agencyActive: (portal: string, org: string) => Promise<boolean>;
  eligibleListings: (portal: string, org: string) => Promise<PartnerListing[]>;
  activeAgents: (org: string) => Promise<PartnerAgent[]>;
  agencyState: (portal: string, org: string) => Promise<{ active: boolean } | null>;
  listingState: (portal: string, org: string) => Promise<ListingStateRow[]>;
  agentState: (portal: string, org: string) => Promise<AgentStateRow[]>;
  /** Called after eligibleListings for the same pair; links only eligible developments. */
  eligibleDevelopments?: (portal: string, org: string) => Promise<{ developments: PartnerDevelopment[]; links: Record<string, string> }>;
  developmentState?: (portal: string, org: string) => Promise<DevelopmentStateRow[]>;
  /** PI1 — opt-in data of the listings returned by eligibleListings for the same pair. */
  listingExtras?: (portal: string, org: string) => Promise<Record<string, ListingExtras>>;
  /** PI1 — first fill for unchanged listings: no event and no updated_at change. */
  backfillListingExtras?: (portal: string, org: string, rows: ListingExtrasRow[]) => Promise<void>;
  /**
   * SY1 — asked only for a mass withdrawal (`isMassWithdrawal`): true = the same result was computed over the
   * confirmation window and may be applied; false = it waits, and the withdrawals are left out of this batch.
   */
  confirmWithdrawals?: (portal: string, org: string, info: { withdrawals: number; visibleBefore: number; current: number }) => Promise<boolean>;
  /** Atomic: activations first, then listings, agents, then deactivations. */
  apply: (portal: string, batch: SyncBatch) => Promise<void>;
};

export const MASS_WITHDRAWAL_MIN = 20;
/** At least 20 withdrawals that are at least half of what the portal sees for the agency: never applied on one reading. */
export function isMassWithdrawal(withdrawals: number, visibleBefore: number): boolean {
  return withdrawals >= MASS_WITHDRAWAL_MIN && withdrawals * 2 >= visibleBefore;
}

export async function syncPortalOrganization(portal: string, org: string, deps: SyncDeps, hash: (v: string) => string = digest) {
  const [active, previousAgency, previousListings, previousAgents] = await Promise.all([
    deps.agencyActive(portal, org), deps.agencyState(portal, org), deps.listingState(portal, org), deps.agentState(portal, org),
  ]);
  const [listings, agents] = active
    ? await Promise.all([deps.eligibleListings(portal, org), deps.activeAgents(org)])
    : [[], []];
  const previousDevelopments = deps.developmentState ? await deps.developmentState(portal, org) : [];
  const dev = active && deps.eligibleDevelopments ? await deps.eligibleDevelopments(portal, org) : { developments: [], links: {} };
  const extras = active && deps.listingExtras ? await deps.listingExtras(portal, org) : undefined;
  const backfill: ListingExtrasRow[] = [];
  const batch: SyncBatch = {
    agencies: (previousAgency?.active ?? false) !== active && (active || previousAgency) ? [{ organization_id: org, active }] : [],
    listings: diffListings(previousListings, listings, hash, dev.links, extras ? { extras, backfill } : undefined),
    agents: diffAgents(previousAgents, agents, hash),
    developments: deps.developmentState ? diffDevelopments(previousDevelopments, dev.developments, hash) : [],
  };
  const withdrawals = batch.listings.filter(l => !l.visible).length;
  const visibleBefore = previousListings.filter(l => l.visible).length;
  if (deps.confirmWithdrawals && isMassWithdrawal(withdrawals, visibleBefore)
    && !(await deps.confirmWithdrawals(portal, org, { withdrawals, visibleBefore, current: listings.length }))) {
    // Held: nothing that removes data from the portal leaves in this batch; additions and updates still do.
    batch.listings = batch.listings.filter(l => l.visible);
    batch.developments = batch.developments.filter(d => d.visible);
    batch.agencies = batch.agencies.filter(a => a.active);
    batch.agents = batch.agents.filter(a => !a.deleted);
  }
  if (batch.agencies.length || batch.listings.length || batch.agents.length || batch.developments.length) await deps.apply(portal, batch);
  if (backfill.length && deps.backfillListingExtras) await deps.backfillListingExtras(portal, org, backfill);
  return { listings: batch.listings.length, agents: batch.agents.length, agencies: batch.agencies.length };
}

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];
type PropertyRow = import("@/lib/site-feed/mapper").PropertyRow;
type PropertyImageRow = import("@/lib/site-feed/mapper").PropertyImageRow;
/** SY1 — only what the feed mapper reads from a photo; the rest of the row never leaves the database. */
export const SYNC_IMAGE_COLUMNS = "id,property_id,is_primary,position,updated_at,alt,width,height,include_in_publish,is_confidential,is_floor_plan";
/** SY1 — a withdrawal needs only the identity of the previous payload, so the stored payload is not downloaded. */
const SYNC_STATE_COLUMNS = "property_id,organization_id,agent_id,content_hash,visible,development_id,extras,p_id:payload->id,p_reference:payload->reference,p_agency_id:payload->agency_id,p_agent_id:payload->agent_id,p_created_at:payload->created_at";
const SYNC_READ_CONCURRENCY = 4;
/** Ordered results, at most `limit` reads in flight. */
async function inOrder<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await work(items[i] as T);
  }));
  return out;
}
export type SupabaseSyncDeps = SyncDeps & {
  /** SY1 — drops what was read for an agency once all its portals were processed. */
  release: (org: string) => void;
};
/**
 * TVA FINAL — momentul de pornire al trecerii treptate `vat_included: false` → `true`: scris o singură dată, la prima
 * sincronizare de după publicare, și citit neschimbat de toate rulările de după. Necitit = eroare, ca perechea să fie
 * reluată, nu trimisă cu valori care apoi s-ar întoarce.
 */
export async function vatRolloutStart(db: Admin, now: Date = new Date()): Promise<string> {
  const read = async () => {
    const r = await db.from("platform_settings").select("value").eq("key", VAT_ROLLOUT_SETTING).maybeSingle();
    if (r.error) throw new Error("pornirea trecerii TVA nu a putut fi citită");
    const at = (r.data?.value as { at?: unknown } | null)?.at;
    return typeof at === "string" && Number.isFinite(Date.parse(at)) ? at : null;
  };
  const saved = await read();
  if (saved) return saved;
  const { error } = await db.from("platform_settings").insert({ key: VAT_ROLLOUT_SETTING, value: { at: now.toISOString() } } as never);
  if (error && error.code !== "23505") throw new Error("pornirea trecerii TVA nu a putut fi salvată");
  const fixed = await read();
  if (!fixed) throw new Error("pornirea trecerii TVA nu a putut fi citită");
  return fixed;
}

export type SyncDepsOptions = {
  /** TVA FINAL — pornirea trecerii treptate; fără ea (teste), `vat_included` urmează direct butonul „+ TVA”. */
  vatRolloutStart?: () => Promise<string>;
  now?: () => number;
};

export function supabaseSyncDeps(db: Admin, options: SyncDepsOptions = {}): SupabaseSyncDeps {
  // Citit o dată pe rulare; o citire eșuată nu rămâne ținută minte.
  let vatStart: Promise<string> | undefined;
  const vatStartedAt = async () => {
    if (!options.vatRolloutStart) return undefined;
    vatStart ??= options.vatRolloutStart();
    try { return await vatStart; } catch (error) { vatStart = undefined; throw error; }
  };
  const unitCache = new Map<string, PropertyRow[]>();
  const extrasCache = new Map<string, Record<string, ListingExtras>>();
  // SY1 — per agency, shared by its portals: each property row and its photos are read once per run.
  // `null` = the property was read and is not public. Portal texts are applied per portal on copies.
  const orgRows = new Map<string, Map<string, PropertyRow | null>>();
  const orgImages = new Map<string, Map<string, PropertyImageRow[]>>();
  const orgAgents = new Map<string, PartnerAgent[]>();
  // Sizes of the last eligibility read per pair, for the journal line of a held mass withdrawal.
  const lastRead = new Map<string, { selected: number; rows: number; eligible: number }>();
  return {
    async confirmWithdrawals(portal, org, info) {
      const r = await db.rpc("partner_api_sync_withdrawal_hold", { _org: org, _portal: portal, _withdrawals: info.withdrawals });
      if (r.error) throw r.error;
      const read = lastRead.get(`${portal}:${org}`);
      // Counts only: how many were to be withdrawn, how many the portal saw, and the sizes of the read that led here.
      console.warn(r.data === true ? "partner_api_sync_mass_withdrawal_applied" : "partner_api_sync_mass_withdrawal_held", portal, info.withdrawals, info.visibleBefore, info.current, read?.selected ?? -1, read?.rows ?? -1, read?.eligible ?? -1);
      return r.data === true;
    },
    release(org) {
      orgRows.delete(org); orgImages.delete(org); orgAgents.delete(org);
      for (const key of [...lastRead.keys()]) if (key.endsWith(`:${org}`)) lastRead.delete(key);
      for (const cache of [unitCache, extrasCache]) for (const key of [...cache.keys()]) if (key.endsWith(`:${org}`)) cache.delete(key);
    },
    async agencyActive(portal, org) {
      const r = await db.from("portal_connections").select("organization_id,organizations!inner(archived_at)").eq("portal", portal)
        .eq("organization_id", org).eq("activated", true).is("organizations.archived_at", null).limit(1);
      if (r.error) throw r.error; return (r.data ?? []).length > 0;
    },
    async eligibleListings(portal, org) {
      const { selectedPropertyIdsForPortal } = await import("@/lib/site-feed/selection.server");
      const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
      const { FEED_PUBLIC_STATUSES, isPropertyFeedEligible } = await import("@/lib/site-feed/mapper");
      const t0 = Date.now();
      const vatStarted = await vatStartedAt();
      const vatNow = (options.now ?? Date.now)();
      const ids = await selectedPropertyIdsForPortal(org, portal);
      const t1 = Date.now();
      const known = orgRows.get(org) ?? new Map<string, PropertyRow | null>(); orgRows.set(org, known);
      const photos = orgImages.get(org) ?? new Map<string, PropertyImageRow[]>(); orgImages.set(org, photos);
      const missing = [...new Set(ids.filter(id => !known.has(id)))];
      const chunks: string[][] = [];
      for (let i = 0; i < missing.length; i += 300) chunks.push(missing.slice(i, i + 300));
      const read = await inOrder(chunks, SYNC_READ_CONCURRENCY, async chunk => Promise.all([
        readCompleteRows((from, to) => db.from("properties").select("*").eq("organization_id", org).in("id", chunk)
          .eq("publish_status", "published").is("deleted_at", null).in("status", [...FEED_PUBLIC_STATUSES]).order("id").range(from, to)),
        readCompleteRows((from, to) => db.from("property_images").select(SYNC_IMAGE_COLUMNS).eq("organization_id", org).in("property_id", chunk)
          .eq("include_in_publish", true).eq("is_confidential", false).order("id").range(from, to)) as unknown as Promise<PropertyImageRow[]>,
      ]));
      // Stored only after every chunk was read completely: a failed read leaves nothing half-known.
      read.forEach(([rows, images], index) => {
        for (const id of chunks[index] ?? []) known.set(id, null);
        for (const row of rows) known.set(row.id, row);
        // Photos stay in the order of the read (by id), grouped once per property.
        for (const image of images) { const list = photos.get(image.property_id); if (list) list.push(image); else photos.set(image.property_id, [image]); }
      });
      // Same order as before SY1: the selection in groups of 300, each group by id.
      const rows: PropertyRow[] = [];
      for (let i = 0; i < ids.length; i += 300) {
        const group = ids.slice(i, i + 300).flatMap(id => { const row = known.get(id); return row ? [row] : []; });
        rows.push(...group.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      }
      const t2 = Date.now();
      const eligible = await hydratePropertyPortalTexts(db, org, portal, rows.filter(isPropertyFeedEligible));
      // Large agencies only: sizes and durations of the three read stages (selection, rows and photos, portal texts).
      if (ids.length >= 500) console.log("partner_api_sync_read", portal, ids.length, missing.length, t1 - t0, t2 - t1, Date.now() - t2);
      lastRead.set(`${portal}:${org}`, { selected: ids.length, rows: rows.length, eligible: eligible.length });
      unitCache.set(`${portal}:${org}`, eligible);
      extrasCache.set(`${portal}:${org}`, Object.fromEntries(eligible.map(row => [row.id, mapListingExtras(row)])));
      return eligible.map(row => mapPartnerListing(row, photos.get(row.id) ?? [], undefined, partnerVatIncluded(row, portal, vatStarted, vatNow)));
    },
    async eligibleDevelopments(portal, org) {
      const units = unitCache.get(`${portal}:${org}`) ?? []; unitCache.delete(`${portal}:${org}`);
      const ids = await selectedDevelopmentIds(db,portal,[...new Set(units.flatMap(u => u.development_id ? [u.development_id] : []))]);
      if (!ids.length) return { developments: [], links: {} };
      const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
      const devs: import("@/lib/site-feed/developments").DevelopmentRow[] = []; const images: import("@/lib/site-feed/developments").DevelopmentImageRow[] = [];
      for (let i = 0; i < ids.length; i += 300) {
        const chunk = ids.slice(i, i + 300);
        devs.push(...await readCompleteRows((from, to) => db.from("developments").select("*").eq("organization_id", org).in("id", chunk)
          .eq("status", "active").is("deleted_at", null).order("id").range(from, to)));
        images.push(...await readCompleteRows((from, to) => db.from("development_images").select("*").eq("organization_id", org).in("development_id", chunk).order("id").range(from, to)));
      }
      const contacts = await readDevelopmentContacts(db,devs);
      return eligiblePartnerDevelopments(org, devs, units, images, undefined, new Map([...contacts].map(([id, contact]) => [id, contact?.id ?? null])));
    },
    async listingExtras(portal, org) {
      const extras = extrasCache.get(`${portal}:${org}`) ?? {}; extrasCache.delete(`${portal}:${org}`);
      return extras;
    },
    async backfillListingExtras(portal, org, rows) {
      let filled = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const r = await db.rpc("partner_api_backfill_listing_extras", { _portal: portal, _org: org, _rows: rows.slice(i, i + 500) as never });
        if (r.error) throw r.error;
        filled += Number(r.data ?? 0);
      }
      // Counts only: no listing, agency or payload data in the journal.
      console.log("partner_api_sync_extras_filled", portal, rows.length, filled);
    },
    async developmentState(portal, org) {
      const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
      return readCompleteRows((from, to) => db.from("partner_api_development_state").select("development_id,organization_id,content_hash,visible")
        .eq("portal", portal).eq("organization_id", org).order("development_id").range(from, to));
    },
    async activeAgents(org) {
      const cached = orgAgents.get(org); if (cached) return cached;
      const r = await db.from("profiles").select("id,organization_id,full_name,email,phone,avatar_url,job_title").eq("organization_id", org).eq("is_active", true).order("id");
      if (r.error) throw r.error;
      const agents = (r.data ?? []).map(p => mapPartnerAgent(p)); orgAgents.set(org, agents); return agents;
    },
    async agencyState(portal, org) {
      const r = await db.from("partner_api_agency_state").select("active").eq("portal", portal).eq("organization_id", org).maybeSingle();
      if (r.error) throw r.error; return r.data;
    },
    async listingState(portal, org) {
      const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
      const rows = await readCompleteRows((from, to) => db.from("partner_api_listing_state").select(SYNC_STATE_COLUMNS)
        .eq("portal", portal).eq("organization_id", org).order("property_id").range(from, to)) as unknown as (Omit<ListingStateRow, "payload"> & {
          payload?: PartnerListing; p_id?: string | null; p_reference?: string | null; p_agency_id?: string | null; p_agent_id?: string | null; p_created_at?: string | null })[];
      return rows.map(({ p_id, p_reference, p_agency_id, p_agent_id, p_created_at, payload, ...row }) => ({
        ...row,
        payload: payload ?? ({ id: p_id ?? row.property_id, reference: p_reference ?? null, agency_id: p_agency_id ?? row.organization_id, agent_id: p_agent_id ?? null, created_at: p_created_at ?? null } as PartnerListing),
      }));
    },
    async agentState(portal, org) {
      const r = await db.from("partner_api_agent_state").select("agent_id,organization_id,content_hash").eq("portal", portal).eq("organization_id", org);
      if (r.error) throw r.error; return r.data ?? [];
    },
    async apply(portal, batch) {
      const r = await db.rpc("partner_api_apply_sync", { _portal: portal, _agencies: batch.agencies as never, _listings: batch.listings as never, _agents: batch.agents as never, _developments: batch.developments as never });
      if (r.error) throw r.error;
    },
  };
}

/** SY1 — limits of one worker run. The reservation outlives the run, and a run stops starting work well before it. */
export const SYNC_LEASE_SECONDS = 55;
export const SYNC_BUDGET_MS = 20_000;
/** Every agency is revisited completely at least this often (the former full pass), through the same queue. */
export const SYNC_FULL_EVERY_SECONDS = 300;
/** A request waiting longer than this is started from the middle of the run, ahead of the remaining small agencies. */
export const SYNC_AGED_SECONDS = 600;
export const SYNC_STALE_MINUTES = 60;

type QueueRow = { organization_id: string; done: string[] | null; size: number; waiting_seconds: number; recent_error: boolean };
type Rpc = (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
export type PartnerSyncOptions = {
  db?: Admin; deps?: SupabaseSyncDeps; now?: () => number; budgetMs?: number; holder?: string;
};
class LeaseLost extends Error { override name = "LeaseLost"; }

/**
 * One worker run, guarded by a database lease.
 * SY1 — nothing is removed from the queue before the work: an agency leaves it only after all its portals were
 * processed (`partner_api_sync_queue_finish`), so an interrupted run resumes at the first portal left. Small agencies
 * go first, an agency with a recent error last, and no pair starts after the time budget. The former full pass is
 * the same queue: agencies not synchronized completely for five minutes are added to it on every run.
 */
export async function runPartnerSync(mode: "queue" | "full", options: PartnerSyncOptions = {}) {
  const db = options.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  // Tipul complet al funcțiilor bazei de date este prea adânc pentru `bind`: aceeași chemare, cu tipul îngust de care e nevoie aici.
  const rpc = ((...args: Parameters<Rpc>) => (db as unknown as { rpc: Rpc }).rpc(...args)) as Rpc;
  const now = options.now ?? Date.now; const budget = options.budgetMs ?? SYNC_BUDGET_MS;
  const holder = options.holder ?? crypto.randomUUID(); const started = now();
  const lease = await rpc("partner_api_sync_lease_acquire", { _holder: holder, _seconds: SYNC_LEASE_SECONDS });
  if (lease.error) throw lease.error;
  if (lease.data !== true) return { skipped: "busy" as const };
  const base = options.deps ?? supabaseSyncDeps(db, { vatRolloutStart: () => vatRolloutStart(db) });
  const renew = async () => {
    const r = await rpc("partner_api_sync_lease_renew", { _holder: holder, _seconds: SYNC_LEASE_SECONDS });
    if (r.error || r.data !== true) throw new LeaseLost();
  };
  // Nothing is written once another run holds the reservation: the same change is never recorded twice.
  const deps: SupabaseSyncDeps = {
    ...base,
    apply: async (portal, batch) => { await renew(); await base.apply(portal, batch); },
    ...(base.backfillListingExtras ? { backfillListingExtras: async (portal: string, org: string, rows: Parameters<NonNullable<SyncDeps["backfillListingExtras"]>>[2]) => { await renew(); await base.backfillListingExtras!(portal, org, rows); } } : {}),
  };
  let pairs = 0; let failed = 0; let finished = 0; let left = 0; let stopped: "time" | "lease" | null = null;
  try {
    // First, so a run that is cut short later still reports agencies left behind. Counts only.
    const stale = await rpc("partner_api_sync_stale_alert", { _minutes: SYNC_STALE_MINUTES });
    if (stale.error) console.warn("partner_api_sync_alert_failed"); else if (Number(stale.data ?? 0) > 0) console.warn("partner_api_sync_stale", Number(stale.data));
    const portalRows = await db.from("dynamic_feed_portals").select("slug").eq("active", true).in("integration_mode", ["api", "both"]);
    if (portalRows.error) throw portalRows.error;
    const portals = (portalRows.data ?? []).map(p => p.slug).sort();
    const due = await rpc("partner_api_sync_queue_due", { _every_seconds: SYNC_FULL_EVERY_SECONDS, _skip: [SANDBOX_AGENCY_ID] });
    if (due.error) throw due.error;
    const peek = await rpc("partner_api_sync_queue_peek", { _limit: 200 });
    if (peek.error) throw peek.error;
    const queue = (peek.data ?? []) as QueueRow[];
    // Small first; a request that waited too long is taken from the middle of the run, oldest first.
    const aged = queue.filter(q => q.waiting_seconds >= SYNC_AGED_SECONDS && !q.recent_error).sort((a, b) => b.waiting_seconds - a.waiting_seconds);
    const rest = queue.filter(q => !aged.includes(q));
    console.log("partner_api_sync_start", mode, queue.length, portals.length);
    const elapsed = () => now() - started;
    while (aged.length || rest.length) {
      if (elapsed() >= budget) { stopped = "time"; break; }
      const row = (aged.length && (!rest.length || elapsed() >= budget / 2) ? aged.shift() : rest.shift()) as QueueRow;
      const org = row.organization_id;
      if (org === SANDBOX_AGENCY_ID) { await rpc("partner_api_sync_queue_finish", { _org: org, _portals: [], _record: false }); continue; }
      const done = new Set(row.done ?? []); let orgFailed = false; let cut = false;
      try {
        for (const portal of portals) {
          if (done.has(portal)) continue;
          if (elapsed() >= budget) { cut = true; break; }
          // One call keeps the reservation and notes that this agency is in work: if the run is stopped abruptly
          // here, the note stays and the agency goes last for ten minutes instead of blocking the others again.
          const begun = await rpc("partner_api_sync_queue_begin", { _org: org, _holder: holder, _seconds: SYNC_LEASE_SECONDS });
          if (begun.error || begun.data !== true) throw new LeaseLost();
          const pairStarted = now();
          try {
            await syncPortalOrganization(portal, org, deps); pairs++;
            // Slow pairs only, with the portal and the duration: no agency or listing data.
            if (now() - pairStarted >= 1000) console.log("partner_api_sync_pair", portal, now() - pairStarted);
            const mark = await rpc("partner_api_sync_queue_mark", { _org: org, _portal: portal });
            if (mark.error) throw mark.error;
          } catch (error) {
            if (error instanceof LeaseLost) throw error;
            failed++; orgFailed = true;
            // Only the database error code or the error class: never the message, which can quote row data.
            console.warn("partner_api_sync_pair_failed", portal, String((error as { code?: unknown } | null)?.code ?? (error instanceof Error ? error.name : "unknown")).slice(0, 40));
          }
        }
      } finally { base.release(org); }
      if (cut) { stopped = "time"; break; }
      if (orgFailed) { const r = await rpc("partner_api_sync_queue_fail", { _org: org }); if (r.error) console.warn("partner_api_sync_fail_mark_failed"); continue; }
      const end = await rpc("partner_api_sync_queue_finish", { _org: org, _portals: portals, _record: true });
      if (end.error) console.warn("partner_api_sync_finish_failed"); else finished++;
    }
    left = aged.length + rest.length;
    // Sizes and durations only: no listing, agency or payload data in the journal.
    console.log("partner_api_sync_done", mode, pairs, failed, finished, left, elapsed());
    // The two schedules start in the same minute and only one gets the reservation, so the retention cleanup
    // belongs to whichever run works in a fifth minute, not to the "full" call alone.
    if (!stopped && (mode === "full" || new Date(now()).getUTCMinutes() % 5 === 0)) { const r = await rpc("partner_api_purge"); if (r.error) console.warn("partner_api_purge_failed"); }
  } catch (error) {
    if (!(error instanceof LeaseLost)) throw error;
    stopped = "lease"; console.warn("partner_api_sync_lease_lost");
  } finally {
    await rpc("partner_api_sync_lease_release", { _holder: holder });
  }
  return { pairs, failed, finished, left, stopped };
}
