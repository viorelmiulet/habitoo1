/**
 * Republicarea anunțurilor DEJA publicate: alegerea perechilor proprietate–portal.
 * Pur, fără rețea; aceeași regulă la previzualizare, la pornire și în worker.
 */

/** Portalurile care își preiau singure ofertele: nu primesc trimiteri. */
import { getPortalDefinition } from "./registry";
export const AUTO_PULL_PORTALS = new Set(["imove", "properstar", "clickimob", "imobli", "imobiliaremilitari", "locuit", "imobiliareplus", "bazaruldecase", "facebook_catalog"]);
export function isAutoPullPortal(id: string) { return AUTO_PULL_PORTALS.has(id) || getPortalDefinition(id)?.dynamic_feed === true; }
export const AUTO_PULL_MESSAGE = "Se actualizează automat la următoarea preluare.";
export const EXCLUDED_PROPERTY_STATUSES = new Set(["sold", "rented", "archived"]);
/** Pauza dintre două trimiteri pe același portal. */
export const REPUBLISH_PORTAL_SPACING_MS = 3_000;

export type RepublishScope = "mine" | "all";
export type RepublishProperty = { id: string; status: string | null; deleted_at: string | null; assigned_to: string | null };
export type RepublishListing = { property_id: string; portal: string; status: string | null; external_id: string | null };
export type RepublishPublication = { property_id: string; portal_key: string; enabled: boolean | null; status?: string | null; withdrawn_at?: string | null };
export type RepublishPair = { propertyId: string; portalId: string };

/** Agentul simplu nu are altă opțiune decât propriile anunțuri. */
export function effectiveRepublishScope(requested: RepublishScope, agentOnly: boolean): RepublishScope {
  return agentOnly ? "mine" : requested;
}

export function isPublishedPair(listing: RepublishListing | undefined, publication: RepublishPublication | undefined): boolean {
  return Boolean(
    listing && listing.external_id && (listing.status === "published" || listing.status === "updated") && publication?.enabled === true,
  );
}

/**
 * Selected for the portal, last publish attempt failed, never went live and not withdrawn by the agent.
 * Retried as a fresh publish (create), never as an update.
 */
export function isRetryFailedPair(listing: RepublishListing | undefined, publication: RepublishPublication | undefined): boolean {
  if (isPendingRetryPair(listing, publication)) return true;
  if (!publication || publication.enabled !== true || publication.status !== "error" || publication.withdrawn_at) return false;
  if (!listing) return true;
  return !listing.external_id && listing.status !== "withdrawn" && listing.status !== "published" && listing.status !== "updated";
}

/** Live on the portal (has an external ID), still selected, last update failed temporarily. */
export function isResumableFailedPublishedPair(listing: RepublishListing | undefined, publication: RepublishPublication | undefined): boolean {
  if (!listing?.external_id || listing.status === "withdrawn") return false;
  return Boolean(publication && publication.enabled === true && !publication.withdrawn_at
    && (publication.status === "error" || publication.status === "pending"));
}

/** Selected and failed (or retrying) without ever going live. */
function isPendingRetryPair(listing: RepublishListing | undefined, publication: RepublishPublication | undefined): boolean {
  return Boolean(publication && publication.enabled === true && publication.status === "pending" && !publication.withdrawn_at
    && (!listing || (!listing.external_id && listing.status !== "withdrawn")));
}

export function isRepublishableProperty(property: RepublishProperty | undefined): boolean {
  return Boolean(property && !property.deleted_at && !EXCLUDED_PROPERTY_STATUSES.has(property.status ?? ""));
}

export function selectRepublishPairs(input: {
  scope: RepublishScope;
  userId: string;
  portalFilter: string[] | null;
  activePortals: Set<string>;
  properties: RepublishProperty[];
  listings: RepublishListing[];
  publications: RepublishPublication[];
  /** Pairs whose last failure came from our own data check (never reached the portal). */
  locallyBlocked?: Set<string>;
}): { queued: RepublishPair[]; autoPull: RepublishPair[]; retry: RepublishPair[] } {
  const byId = new Map(input.properties.map((p) => [p.id, p]));
  const pubs = new Map(input.publications.map((p) => [`${p.property_id}|${p.portal_key}`, p]));
  const lists = new Map<string, RepublishListing>();
  for (const l of input.listings) { const k = `${l.property_id}|${l.portal}`; if (!lists.has(k)) lists.set(k, l); }
  const queued: RepublishPair[] = [];
  const autoPull: RepublishPair[] = [];
  const retry: RepublishPair[] = [];
  const keys = [...new Set([...lists.keys(), ...pubs.keys()])];
  for (const key of keys) {
    const [propertyId, portalId] = key.split("|") as [string, string];
    const property = byId.get(propertyId);
    if (!isRepublishableProperty(property)) continue;
    if (input.scope === "mine" && property!.assigned_to !== input.userId) continue;
    if (input.portalFilter && !input.portalFilter.includes(portalId)) continue;
    if (!input.activePortals.has(portalId)) continue;
    const listing = lists.get(key);
    const publication = pubs.get(key);
    const pair = { propertyId, portalId };
    if (isPublishedPair(listing, publication)) {
      (isAutoPullPortal(portalId) ? autoPull : queued).push(pair);
    } else if (isAutoPullPortal(portalId) && publication?.enabled && getPortalDefinition(portalId)?.dynamic_feed) {
      autoPull.push(pair);
    } else if (!isAutoPullPortal(portalId) && !input.locallyBlocked?.has(key) && isRetryFailedPair(listing, publication)) {
      retry.push(pair);
    }
  }
  return { queued, autoPull, retry };
}

/** Same text as `HOMEZZ_AGENT_NOT_LINKED` in `homezz/publish.ts`. */
export const HOMEZZ_AGENT_NOT_ACTIVATED_TEXT = "Agentul responsabil nu este activat pe HomeZZ.";

/** Latest log per pair: a failure that never reached the portal (no HTTP status) and was our data check. */
export function locallyBlockedPairs(logs: { property_id: string | null; portal: string; success: boolean; error_code: string | null; http_status: number | null; error_message?: string | null }[]): Set<string> {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const log of logs) { // newest first
    if (!log.property_id) continue;
    const key = `${log.property_id}|${log.portal}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // HomeZZ: an agent that was not activated is activated by the republish itself, so the pair is retried.
    if (log.portal === "homezz" && (log.error_message ?? "").startsWith(HOMEZZ_AGENT_NOT_ACTIVATED_TEXT)) continue;
    if (!log.success && log.http_status == null && log.error_code === "VALIDATION_ERROR") out.add(key);
  }
  return out;
}

export function countByPortal(pairs: RepublishPair[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const pair of pairs) out[pair.portalId] = (out[pair.portalId] ?? 0) + 1;
  return out;
}

/** Ritm limitat: trimiterile pe același portal se eșalonează. */
export function staggerRepublishPairs(pairs: RepublishPair[], nowMs: number) {
  const index: Record<string, number> = {};
  return pairs.map((pair) => {
    const i = index[pair.portalId] ?? 0;
    index[pair.portalId] = i + 1;
    return { ...pair, nextAttemptAt: new Date(nowMs + i * REPUBLISH_PORTAL_SPACING_MS).toISOString() };
  });
}

/** Arguments for the atomic `start_portal_republish_batch` RPC (batch + jobs + arm in one transaction). */
export function republishStartArgs(input: {
  organizationId: string; userId: string; scope: RepublishScope; portalKeys: string[];
  kind: "republish" | "imoradar"; operation: "republish" | "imoradar"; superadmin: boolean; syncExisting: boolean;
  skippedItems: { propertyId: string; portalId: string; message: string }[];
  pairs: { propertyId: string; portalId: string; nextAttemptAt: string }[];
  busyMessage: string;
  /** Developments refreshed first, in the same transaction. */
  developments?: string[];
}) {
  return {
    _org: input.organizationId, _requested_by: input.userId, _scope: input.scope, _portal_keys: input.portalKeys,
    _kind: input.kind, _operation: input.operation, _superadmin: input.superadmin, _sync_existing: input.syncExisting,
    _skipped_items: input.skippedItems,
    _pairs: input.pairs.map((p) => ({ property_id: p.propertyId, portal_key: p.portalId, next_attempt_at: p.nextAttemptAt })),
    _busy_message: input.busyMessage,
    ...(input.developments?.length ? { _developments: input.developments } : {}),
  };
}

/** Republish batch content: feed portals pull changes themselves, so they are left out entirely. */
export function republishBatchPairs(pairs: { queued: RepublishPair[]; retry: RepublishPair[] }) {
  return [...pairs.queued, ...pairs.retry].filter((p) => !isAutoPullPortal(p.portalId));
}

export const REPUBLISH_BUSY_MESSAGE = "Se sincronizează deja; sărit.";
/** Splits stored skipped items: busy ones vs. other (old batches may hold feed-portal items). */
export function splitRepublishSkipped<T extends { message: string }>(items: T[]) {
  const busy = items.filter((i) => i.message === REPUBLISH_BUSY_MESSAGE);
  return { busy, other: items.filter((i) => i.message !== REPUBLISH_BUSY_MESSAGE) };
}


/* ---- Developments: refreshed first, then their listings ---- */

/** Platforms that publish the development itself as a separate entity. Feed/Partner parents are pulled, never pushed. */
export const DEVELOPMENT_PUSH_PORTALS = new Set(["storia"]);
export type RepublishDevelopment = { id: string; status: string | null; deleted_at: string | null; assigned_to: string | null; created_by: string | null };
export type RepublishDevelopmentPublication = { development_id: string; portal: string; status: string | null; external_uuid: string | null; desired_active: boolean | null };
export type RepublishDevelopmentSelection = { development_id: string; portal_key: string; enabled: boolean | null };
export type RepublishDevelopmentPair = { developmentId: string; portalId: string };

/** Only active (not archived, not draft, not deleted) developments already live and still selected on a development platform. */
export function selectRepublishDevelopments(input: {
  scope: RepublishScope;
  userId: string;
  portalFilter: string[] | null;
  /** Development platforms whose account is connected for the agency. */
  connectedPortals: Set<string>;
  developments: RepublishDevelopment[];
  publications: RepublishDevelopmentPublication[];
  selections: RepublishDevelopmentSelection[];
}): RepublishDevelopmentPair[] {
  const byId = new Map(input.developments.map((d) => [d.id, d]));
  const selected = new Set(input.selections.filter((s) => s.enabled === true).map((s) => `${s.development_id}|${s.portal_key}`));
  const seen = new Set<string>();
  const out: RepublishDevelopmentPair[] = [];
  for (const publication of input.publications) {
    const key = `${publication.development_id}|${publication.portal}`;
    if (seen.has(key)) continue;
    const development = byId.get(publication.development_id);
    if (!development || development.deleted_at || development.status !== "active") continue;
    if (input.scope === "mine" && (development.assigned_to ?? development.created_by) !== input.userId) continue;
    if (!DEVELOPMENT_PUSH_PORTALS.has(publication.portal) || !input.connectedPortals.has(publication.portal)) continue;
    if (input.portalFilter && !input.portalFilter.includes(publication.portal)) continue;
    if (publication.status !== "published" || !publication.external_uuid || publication.desired_active !== true) continue;
    if (!selected.has(key)) continue;
    seen.add(key);
    out.push({ developmentId: publication.development_id, portalId: publication.portal });
  }
  return out;
}

/**
 * Batch content with developments: each listing pair once; listings of a refreshed development come
 * right after it; development units never go as separate adverts on a development platform
 * (the parent's confirmed refresh sends them through its own queue).
 */
export function planRepublishWithDevelopments(input: {
  pairs: RepublishPair[];
  developments: RepublishDevelopmentPair[];
  /** propertyId → developmentId, for listings attached to a development. */
  unitDevelopment: Map<string, string>;
}): { developmentIds: string[]; pairs: RepublishPair[] } {
  const developmentIds = [...new Set(input.developments.map((d) => d.developmentId))];
  const order = new Map(developmentIds.map((id, i) => [id, i]));
  const seen = new Set<string>();
  const units: RepublishPair[] = [];
  const rest: RepublishPair[] = [];
  for (const pair of input.pairs) {
    const key = `${pair.propertyId}|${pair.portalId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const developmentId = input.unitDevelopment.get(pair.propertyId);
    if (developmentId && DEVELOPMENT_PUSH_PORTALS.has(pair.portalId)) continue;
    (developmentId && order.has(developmentId) ? units : rest).push(pair);
  }
  const rank = (p: RepublishPair) => order.get(input.unitDevelopment.get(p.propertyId) ?? "") ?? 0;
  units.sort((a, b) => rank(a) - rank(b));
  return { developmentIds, pairs: [...units, ...rest] };
}

/** „1 ansamblu”, „3 ansambluri”, „20 de ansambluri”. */
export function developmentCountText(n: number): string {
  if (n === 1) return "1 ansamblu";
  return `${n} ${(n % 100 === 0 && n > 0) || n % 100 >= 20 ? "de " : ""}ansambluri`;
}
