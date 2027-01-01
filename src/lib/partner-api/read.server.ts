/**
 * Partner API v1 read endpoints. All data comes from the per-portal state
 * produced by the sync job, scoped to the key's environment.
 */
import { z } from "zod";
import { apiError, type Environment, type PartnerContext } from "./core.server";
import { LAND_TAXONOMIES, TAXONOMIES, decodeCursor, encodeCursor, mapPartnerAgency, readListingExtras, type OrgRow, type PartnerAgent, type PartnerListing } from "./schema";
import { SANDBOX_AGENCY_ID, SANDBOX_DEVELOPMENT_ID } from "./sandbox";
import { includes } from "./developments";
import type { PartnerDevelopment } from "./schema";
import {selectedDevelopmentIds} from '@/lib/developments/portal-selections.server';

export type StoredListing = { property_id: string; organization_id: string; visible: boolean; payload: PartnerListing; updated_at: string; withdrawn_at: string | null; development_id?: string | null; extras?: unknown };
export type StoredDevelopment = { development_id: string; organization_id: string; visible: boolean; payload: PartnerDevelopment; updated_at: string };
export type DevelopmentQuery = { orgIds: string[]; updatedSince: string | null; after: { u: string; i: string } | null; limit: number };
export type StoredEvent = { seq: number; type: string; entity_type: string; entity_id: string; organization_id: string; occurred_at: string };
export type EnvScope = { known: string[]; active: Map<string, string | null> };
export type ListingQuery = { orgIds: string[]; status: "active" | "withdrawn" | "all"; updatedSince: string | null; after: { u: string; i: string } | null; limit: number };
export type PartnerReadStore = {
  scope: (portal: string, environment: Environment) => Promise<EnvScope>;
  organizations: (ids: string[]) => Promise<OrgRow[]>;
  listings: (portal: string, q: ListingQuery) => Promise<StoredListing[]>;
  listing: (portal: string, id: string) => Promise<StoredListing | null>;
  agents: (portal: string, orgIds: string[]) => Promise<PartnerAgent[]>;
  /** Development events are excluded unless includeDevelopments is true. */
  events: (portal: string, orgIds: string[], afterSeq: number, limit: number, includeDevelopments?: boolean) => Promise<StoredEvent[]>;
  developments: (portal: string, q: DevelopmentQuery) => Promise<StoredDevelopment[]>;
  development: (portal: string, id: string) => Promise<StoredDevelopment | null>;
  maxSeq: (portal: string) => Promise<number>;
};

const uuid = z.string().uuid();
const WITHDRAWN_RETENTION_MS = 30 * 86400000;
const present = (l: StoredListing, now = Date.now()) => l.visible || (l.withdrawn_at !== null && Date.parse(l.withdrawn_at) > now - WITHDRAWN_RETENTION_MS);
export function listingResponse(l: StoredListing): PartnerListing {
  return { ...l.payload, status: l.visible ? l.payload.status : "withdrawn", updated_at: l.updated_at, withdrawn_at: l.visible ? null : l.withdrawn_at };
}
const invalid = (ctx: PartnerContext, field: string, message: string) => apiError(400, "INVALID_PARAMETER", message, ctx.requestId, [{ field }]);
const notFound = (ctx: PartnerContext, what: string) => apiError(404, "NOT_FOUND", `${what} nu există pentru acest portal.`, ctx.requestId);
const json = (body: unknown) => Response.json(body);

export async function handleAgencies(ctx: PartnerContext, store: PartnerReadStore, id?: string) {
  const scope = await store.scope(ctx.portal.slug, ctx.identity.environment);
  if (id !== undefined) {
    if (!uuid.safeParse(id).success || !scope.active.has(id)) return notFound(ctx, "Agenția");
    const [org] = await store.organizations([id]); if (!org) return notFound(ctx, "Agenția");
    return json(mapPartnerAgency(org, scope.active.get(id) ?? null));
  }
  const ids = [...scope.active.keys()];
  const orgs = ids.length ? await store.organizations(ids) : [];
  return json({ data: orgs.sort((a, b) => a.id.localeCompare(b.id)).map(o => mapPartnerAgency(o, scope.active.get(o.id) ?? null)) });
}

const listingQuery = z.object({
  agency_id: uuid.optional(), updated_since: z.string().datetime({ offset: true }).optional(),
  status: z.enum(["active", "withdrawn", "all"]).default("all"), limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.string().max(400).optional(),
});
export async function handleListings(ctx: PartnerContext, store: PartnerReadStore, url: URL) {
  const parsed = listingQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) return invalid(ctx, String(parsed.error.issues[0]?.path[0] ?? "query"), "Parametri invalizi: agency_id (UUID), updated_since (ISO 8601), status (active|withdrawn|all), limit (1–100).");
  const q = parsed.data;
  const filterKey = [q.agency_id ?? "", q.updated_since ?? "", q.status].join("|");
  let after: { u: string; i: string } | null = null;
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    if (!c || typeof c.u !== "string" || typeof c.i !== "string" || c.f !== filterKey) return invalid(ctx, "cursor", "Cursor invalid sau folosit cu alte filtre.");
    after = { u: c.u, i: c.i };
  }
  const scope = await store.scope(ctx.portal.slug, ctx.identity.environment);
  const orgIds = q.agency_id ? scope.known.filter(o => o === q.agency_id) : scope.known;
  if (!orgIds.length) return json({ data: [], next_cursor: null });
  const rows = await store.listings(ctx.portal.slug, { orgIds, status: q.status, updatedSince: q.updated_since ?? null, after, limit: q.limit + 1 });
  const page = rows.slice(0, q.limit); const last = page[page.length - 1];
  return json({ data: page.filter(r => present(r)).map(r => listingView(r, url)), next_cursor: rows.length > q.limit && last ? encodeCursor({ u: last.updated_at, i: last.property_id, f: filterKey }) : null });
}
/**
 * Opt-in fields, each only with its own `include` value (comma-separated, unknown values ignored):
 * `development` adds development_id, `location_sector` adds location.sector (PI1), `land` adds land_type and
 * land_classification (PI1). Without any of them the response is the legacy object; tombstones carry nulls.
 */
function listingView(l: StoredListing, url?: URL) {
  const base = listingResponse(l);
  if (!url) return base;
  const dev = includes(url, "development"), sector = includes(url, "location_sector"), land = includes(url, "land");
  if (!dev && !sector && !land) return base;
  const extras = readListingExtras(l.visible ? l.extras : null);
  return {
    ...(sector ? { ...base, location: { ...base.location, sector: extras.sector } } : base),
    ...(land ? { land_type: extras.land_type, land_classification: extras.land_classification } : {}),
    ...(dev ? { development_id: l.visible ? l.development_id ?? null : null } : {}),
  };
}
export async function handleListing(ctx: PartnerContext, store: PartnerReadStore, id: string, url?: URL) {
  if (!uuid.safeParse(id).success) return notFound(ctx, "Anunțul");
  const [scope, row] = await Promise.all([store.scope(ctx.portal.slug, ctx.identity.environment), store.listing(ctx.portal.slug, id)]);
  if (!row || !scope.known.includes(row.organization_id) || !present(row)) return notFound(ctx, "Anunțul");
  return json(listingView(row, url));
}

const developmentQuery = z.object({
  agency_id: uuid.optional(), updated_since: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.string().max(400).optional(),
});
const developmentResponse = (d: StoredDevelopment): PartnerDevelopment => ({ ...d.payload, updated_at: d.updated_at });
export async function handleDevelopments(ctx: PartnerContext, store: PartnerReadStore, url: URL) {
  const parsed = developmentQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) return invalid(ctx, String(parsed.error.issues[0]?.path[0] ?? "query"), "Parametri invalizi: agency_id (UUID), updated_since (ISO 8601), limit (1–100).");
  const q = parsed.data;
  const filterKey = ["developments", q.agency_id ?? "", q.updated_since ?? ""].join("|");
  let after: { u: string; i: string } | null = null;
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    if (!c || typeof c.u !== "string" || typeof c.i !== "string" || c.f !== filterKey) return invalid(ctx, "cursor", "Cursor invalid sau folosit cu alte filtre.");
    after = { u: c.u, i: c.i };
  }
  const scope = await store.scope(ctx.portal.slug, ctx.identity.environment);
  const orgIds = q.agency_id ? scope.known.filter(o => o === q.agency_id) : scope.known;
  if (!orgIds.length) return json({ data: [], next_cursor: null });
  const rows = await store.developments(ctx.portal.slug, { orgIds, updatedSince: q.updated_since ?? null, after, limit: q.limit + 1 });
  const page = rows.slice(0, q.limit); const last = page[page.length - 1];
  return json({ data: page.filter(r => r.visible && orgIds.includes(r.organization_id)).map(developmentResponse), next_cursor: rows.length > q.limit && last ? encodeCursor({ u: last.updated_at, i: last.development_id, f: filterKey }) : null });
}
export async function handleDevelopment(ctx: PartnerContext, store: PartnerReadStore, id: string) {
  if (!uuid.safeParse(id).success) return notFound(ctx, "Ansamblul");
  const [scope, row] = await Promise.all([store.scope(ctx.portal.slug, ctx.identity.environment), store.development(ctx.portal.slug, id)]);
  if (!row || !row.visible || !scope.known.includes(row.organization_id)) return notFound(ctx, "Ansamblul");
  return json(developmentResponse(row));
}

export async function handleAgents(ctx: PartnerContext, store: PartnerReadStore, url: URL, id?: string) {
  const scope = await store.scope(ctx.portal.slug, ctx.identity.environment);
  const active = [...scope.active.keys()];
  if (id !== undefined) {
    if (!uuid.safeParse(id).success) return notFound(ctx, "Agentul");
    const agent = active.length ? (await store.agents(ctx.portal.slug, active)).find(a => a.id === id) : undefined;
    return agent ? json(agent) : notFound(ctx, "Agentul");
  }
  const agency = url.searchParams.get("agency_id");
  if (agency !== null && !uuid.safeParse(agency).success) return invalid(ctx, "agency_id", "agency_id trebuie să fie UUID.");
  const orgIds = agency ? active.filter(o => o === agency) : active;
  const agents = orgIds.length ? await store.agents(ctx.portal.slug, orgIds) : [];
  return json({ data: agents.sort((a, b) => a.id.localeCompare(b.id)) });
}

/** `?include=land` (PI1) appends land_type and land_classification; the default body is unchanged. */
export function handleTaxonomies(url?: URL) { return json(url && includes(url, "land") ? { ...TAXONOMIES, ...LAND_TAXONOMIES } : TAXONOMIES); }

const changesQuery = z.object({ cursor: z.string().max(400).optional(), limit: z.coerce.number().int().min(1).max(500).default(100) });
export async function handleChanges(ctx: PartnerContext, store: PartnerReadStore, url: URL) {
  const parsed = changesQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) return invalid(ctx, String(parsed.error.issues[0]?.path[0] ?? "query"), "Parametri invalizi: cursor, limit (1–500).");
  if (!parsed.data.cursor) return json({ data: [], next_cursor: encodeCursor({ s: await store.maxSeq(ctx.portal.slug) }), has_more: false });
  const c = decodeCursor(parsed.data.cursor);
  if (!c || typeof c.s !== "number" || !Number.isSafeInteger(c.s) || c.s < 0) return invalid(ctx, "cursor", "Cursor invalid.");
  const scope = await store.scope(ctx.portal.slug, ctx.identity.environment);
  if (!scope.known.length) return json({ data: [], next_cursor: parsed.data.cursor, has_more: false });
  const withDev = includes(url, "developments");
  const rows = (await store.events(ctx.portal.slug, scope.known, c.s, parsed.data.limit + 1, withDev)).filter(e => withDev || e.entity_type !== "development");
  const page = rows.slice(0, parsed.data.limit); const last = page[page.length - 1];
  return json({
    data: page.map(e => ({ seq: e.seq, type: e.type, entity_type: e.entity_type, entity_id: e.entity_id, agency_id: e.organization_id, occurred_at: e.occurred_at })),
    next_cursor: encodeCursor({ s: last ? last.seq : c.s }), has_more: rows.length > parsed.data.limit,
  });
}

/** Supabase-backed store; service role, called only after servePartner authenticated the key. */
export async function supabaseReadStore(): Promise<PartnerReadStore> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  return {
    async scope(portal, environment) {
      const [state, test] = await Promise.all([
        db.from("partner_api_agency_state").select("organization_id,active,activated_at").eq("portal", portal),
        db.from("partner_api_test_agencies").select("organization_id"),
      ]);
      if (state.error) throw state.error; if (test.error) throw test.error;
      const testIds = new Set((test.data ?? []).map(r => r.organization_id));
      let rows = state.data ?? [];
      if (environment === "test") rows = rows.filter(r => r.organization_id===SANDBOX_AGENCY_ID && testIds.has(r.organization_id));
      else {
        rows = rows.filter(r => !testIds.has(r.organization_id));
        if (rows.length) {
          // IP4: agențiile demonstrative (`review_demo`) rămân în afara API-ului de partener, ca cele DEMO/QA.
          const demo = await db.from("organizations").select("id").in("id", rows.map(r => r.organization_id)).or("is_demo.eq.true,review_demo.eq.true");
          if (demo.error) throw demo.error; const d = new Set((demo.data ?? []).map(r => r.id)); rows = rows.filter(r => !d.has(r.organization_id));
        }
      }
      return { known: rows.map(r => r.organization_id), active: new Map(rows.filter(r => r.active).map(r => [r.organization_id, r.activated_at])) };
    },
    async organizations(ids) {
      const r = await db.from("organizations").select("id,name,legal_name,cui,email,phone,material_website,logo_path,logo_url,registered_address,city,county").in("id", ids).is("archived_at", null);
      if (r.error) throw r.error; return r.data ?? [];
    },
    async listings(portal, q) {
      let query = db.from("partner_api_listing_state").select("property_id,organization_id,visible,payload,updated_at,withdrawn_at,development_id,extras").eq("portal", portal).in("organization_id", q.orgIds);
      if (q.status === "active") query = query.eq("visible", true);
      if (q.status === "withdrawn") query = query.eq("visible", false);
      query = query.or(`visible.eq.true,withdrawn_at.gt.${new Date(Date.now() - WITHDRAWN_RETENTION_MS).toISOString()}`);
      if (q.updatedSince) query = query.gt("updated_at", q.updatedSince);
      if (q.after) query = query.or(`updated_at.gt.${q.after.u},and(updated_at.eq.${q.after.u},property_id.gt.${q.after.i})`);
      const r = await query.order("updated_at").order("property_id").limit(q.limit);
      if (r.error) throw r.error; return (r.data ?? []) as unknown as StoredListing[];
    },
    async listing(portal, id) {
      const r = await db.from("partner_api_listing_state").select("property_id,organization_id,visible,payload,updated_at,withdrawn_at,development_id,extras").eq("portal", portal).eq("property_id", id).maybeSingle();
      if (r.error) throw r.error; return r.data as unknown as StoredListing | null;
    },
    async agents(portal, orgIds) {
      const r = await db.from("partner_api_agent_state").select("payload").eq("portal", portal).in("organization_id", orgIds).order("agent_id");
      if (r.error) throw r.error; return (r.data ?? []).map(x => x.payload as unknown as PartnerAgent);
    },
    async events(portal, orgIds, afterSeq, limit, includeDevelopments = false) {
      let q = db.from("partner_api_events").select("seq,type,entity_type,entity_id,organization_id,occurred_at").eq("portal", portal).in("organization_id", orgIds).gt("seq", afterSeq);
      if (!includeDevelopments) q = q.neq("entity_type", "development");
      const r = await q.order("seq").limit(limit);
      if (r.error) throw r.error; return (r.data ?? []) as StoredEvent[];
    },
    async developments(portal, q) {
      const allowed=await selectedDevelopmentIds(db,portal);if(q.orgIds.includes(SANDBOX_AGENCY_ID))allowed.push(SANDBOX_DEVELOPMENT_ID);if(!allowed.length)return [];
      let query = db.from("partner_api_development_state").select("development_id,organization_id,visible,payload,updated_at").eq("portal", portal).in("organization_id", q.orgIds).eq("visible", true);
      query=query.in('development_id',allowed);
      if (q.updatedSince) query = query.gt("updated_at", q.updatedSince);
      if (q.after) query = query.or(`updated_at.gt.${q.after.u},and(updated_at.eq.${q.after.u},development_id.gt.${q.after.i})`);
      const r = await query.order("updated_at").order("development_id").limit(q.limit);
      if (r.error) throw r.error; return (r.data ?? []) as unknown as StoredDevelopment[];
    },
    async development(portal, id) {
      if(id!==SANDBOX_DEVELOPMENT_ID&&!(await selectedDevelopmentIds(db,portal,[id])).length)return null;
      const r = await db.from("partner_api_development_state").select("development_id,organization_id,visible,payload,updated_at").eq("portal", portal).eq("development_id", id).maybeSingle();
      if (r.error) throw r.error; return r.data as unknown as StoredDevelopment | null;
    },
    async maxSeq(portal) {
      const r = await db.from("partner_api_events").select("seq").eq("portal", portal).order("seq", { ascending: false }).limit(1);
      if (r.error) throw r.error; return r.data?.[0]?.seq ?? 0;
    },
  };
}
