import { hydratePropertyPortalTexts } from "@/lib/property-portal-texts.server";
import { readDevelopmentContacts } from "@/lib/developments/contact.server";
/**
 * Recomputes the Partner API state for (portal, agency) pairs and records
 * events. Eligibility is the feed's: selectedPropertyIdsForPortal (activated
 * agency + listing selected for the portal + agent phone rule) followed by the
 * same property filters and isPropertyFeedEligible used by the JSON feed.
 */
import { digest } from "./core.server";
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
  /** Atomic: activations first, then listings, agents, then deactivations. */
  apply: (portal: string, batch: SyncBatch) => Promise<void>;
};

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
  if (batch.agencies.length || batch.listings.length || batch.agents.length || batch.developments.length) await deps.apply(portal, batch);
  if (backfill.length && deps.backfillListingExtras) await deps.backfillListingExtras(portal, org, backfill);
  return { listings: batch.listings.length, agents: batch.agents.length, agencies: batch.agencies.length };
}

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];
export function supabaseSyncDeps(db: Admin): SyncDeps {
  const unitCache = new Map<string, import("@/lib/site-feed/mapper").PropertyRow[]>();
  const extrasCache = new Map<string, Record<string, ListingExtras>>();
  return {
    async agencyActive(portal, org) {
      const r = await db.from("portal_connections").select("organization_id,organizations!inner(archived_at)").eq("portal", portal)
        .eq("organization_id", org).eq("activated", true).is("organizations.archived_at", null).limit(1);
      if (r.error) throw r.error; return (r.data ?? []).length > 0;
    },
    async eligibleListings(portal, org) {
      const { selectedPropertyIdsForPortal } = await import("@/lib/site-feed/selection.server");
      const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
      const { FEED_PUBLIC_STATUSES, isPropertyFeedEligible } = await import("@/lib/site-feed/mapper");
      const ids = await selectedPropertyIdsForPortal(org, portal);
      const rows: import("@/lib/site-feed/mapper").PropertyRow[] = [];
      const images: import("@/lib/site-feed/mapper").PropertyImageRow[] = [];
      for (let i = 0; i < ids.length; i += 300) {
        const chunk = ids.slice(i, i + 300);
        rows.push(...await readCompleteRows((from, to) => db.from("properties").select("*").eq("organization_id", org).in("id", chunk)
          .eq("publish_status", "published").is("deleted_at", null).in("status", [...FEED_PUBLIC_STATUSES]).order("id").range(from, to)));
        images.push(...await readCompleteRows((from, to) => db.from("property_images").select("*").eq("organization_id", org).in("property_id", chunk)
          .eq("include_in_publish", true).eq("is_confidential", false).order("id").range(from, to)));
      }
      const eligible = await hydratePropertyPortalTexts(db, org, portal, rows.filter(isPropertyFeedEligible));
      unitCache.set(`${portal}:${org}`, eligible);
      extrasCache.set(`${portal}:${org}`, Object.fromEntries(eligible.map(row => [row.id, mapListingExtras(row)])));
      return eligible.map(row => mapPartnerListing(row, images.filter(img => img.property_id === row.id)));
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
      const r = await db.from("profiles").select("id,organization_id,full_name,email,phone,avatar_url,job_title").eq("organization_id", org).eq("is_active", true).order("id");
      if (r.error) throw r.error; return (r.data ?? []).map(p => mapPartnerAgent(p));
    },
    async agencyState(portal, org) {
      const r = await db.from("partner_api_agency_state").select("active").eq("portal", portal).eq("organization_id", org).maybeSingle();
      if (r.error) throw r.error; return r.data;
    },
    async listingState(portal, org) {
      const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
      return readCompleteRows((from, to) => db.from("partner_api_listing_state").select("property_id,organization_id,agent_id,content_hash,visible,payload,development_id,extras")
        .eq("portal", portal).eq("organization_id", org).order("property_id").range(from, to)) as unknown as Promise<ListingStateRow[]>;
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

/** One worker run: queue mode drains requested agencies, full mode revisits every pair. Guarded by a database lease. */
export async function runPartnerSync(mode: "queue" | "full") {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const holder = crypto.randomUUID();
  const lease = await db.rpc("partner_api_sync_lease_acquire", { _holder: holder, _seconds: 240 });
  if (lease.error) throw lease.error;
  if (lease.data !== true) return { skipped: "busy" as const };
  const deps = supabaseSyncDeps(db); let pairs = 0; let failed = 0;
  try {
    const portals = await db.from("dynamic_feed_portals").select("slug").eq("active", true).in("integration_mode", ["api", "both"]);
    if (portals.error) throw portals.error;
    let orgs: string[];
    if (mode === "queue") {
      const taken = await db.rpc("partner_api_take_sync_queue", { _limit: 200 });
      if (taken.error) throw taken.error; orgs = (taken.data ?? []) as string[];
    } else {
      const [conn, state] = await Promise.all([
        db.from("portal_connections").select("organization_id").in("portal", (portals.data ?? []).map(p => p.slug)),
        db.from("partner_api_agency_state").select("organization_id"),
      ]);
      if (conn.error) throw conn.error; if (state.error) throw state.error;
      orgs = [...new Set([...(conn.data ?? []), ...(state.data ?? [])].map(r => r.organization_id))];
    }
    orgs=orgs.filter(id=>id!==SANDBOX_AGENCY_ID);
    const retry: string[] = [];
    console.log("partner_api_sync_start", mode, orgs.length, (portals.data ?? []).length);
    for (const org of orgs) for (const p of portals.data ?? []) {
      try { await syncPortalOrganization(p.slug, org, deps); pairs++; }
      catch (error) {
        failed++; if (!retry.includes(org)) retry.push(org);
        // Only the database error code or the error class: never the message, which can quote row data.
        console.warn("partner_api_sync_pair_failed", p.slug, String((error as { code?: unknown } | null)?.code ?? (error instanceof Error ? error.name : "unknown")).slice(0, 40));
      }
    }
    console.log("partner_api_sync_done", mode, pairs, failed);
    if (retry.length) { const r = await db.rpc("partner_api_enqueue_sync", { _orgs: retry }); if (r.error) console.warn("partner_api_requeue_failed"); }
    if (mode === "full") { const r = await db.rpc("partner_api_purge"); if (r.error) console.warn("partner_api_purge_failed"); }
  } finally {
    await db.rpc("partner_api_sync_lease_release", { _holder: holder });
  }
  return { pairs, failed };
}
