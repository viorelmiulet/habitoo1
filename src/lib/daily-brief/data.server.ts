import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { actionAgentScope, buildHomeActions, selectActions, type ActionData, type ActionKind } from './actions';
import { briefDate } from './brief';
import { checkListing, type CheckImage } from '@/lib/listing-check/rules';
import type { PriceEstimate } from '@/lib/owner-reports/price';

type Db = SupabaseClient<Database>;
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
const PAGE = 500;
/** Citește toate paginile; eroarea reală a bazei de date rămâne în mesaj, pentru jurnal. */
export async function completeRows<T>(query: (a: number, b: number) => Page<T>, signal?: AbortSignal): Promise<T[]> { return allRows(query, signal); }
async function allRows<T>(query: (a: number, b: number) => Page<T>, signal?: AbortSignal): Promise<T[]> {
 const out: T[] = [];
 for (let a = 0; ; a += PAGE) { if (signal?.aborted) throw new BriefStopped(); const r = await query(a, a + PAGE - 1); if (r.error) throw new Error(r.error.message || 'citire eșuată'); out.push(...r.data ?? []); if ((r.data?.length ?? 0) < PAGE) return out; }
}
type Rpc = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };
/** O funcție de citire care întoarce tot rezultatul într-un singur răspuns. */
export async function readSummary<T>(db: unknown, name: string, args: Record<string, unknown>): Promise<T> {
 const r = await (db as Rpc).rpc(name, args);
 if (r.error) throw new Error(r.error.message || 'citire eșuată');
 return (r.data ?? []) as T;
}

/** Cererea a fost oprită (pagina a renunțat sau a trecut limita de timp): nu se mai pornește nicio citire. */
export class BriefStopped extends Error { constructor() { super('Cererea a fost oprită.'); this.name = 'BriefStopped'; } }

/** Părțile din care se compune lista; una căzută nu oprește restul. */
export type BriefPart = 'leads' | 'requests' | 'activities' | 'events' | 'properties' | 'photos' | 'matches' | 'publications' | 'contracts' | 'proposals' | 'map' | 'scores' | 'prices';
/** Tipurile de acțiuni care ar ieși greșite (nu doar mai puține) fără partea respectivă; nu se afișează deloc. */
export const KINDS_NEEDING: Partial<Record<BriefPart, ActionKind[]>> = {
 leads: ['new_lead', 'old_listing'], activities: ['new_lead', 'owner'], events: ['new_lead'],
};
/** Câmpurile anunțului folosite de regulile din „Top acțiuni”; atât întoarce `home_brief_properties`. Din descriere vin primele 300 de caractere. */
export type BriefProperty = Pick<Database['public']['Tables']['properties']['Row'], 'id' | 'assigned_to' | 'owner_contact_id' | 'title' | 'description' | 'property_type' | 'transaction_kind' | 'for_sale' | 'for_rent' | 'status' | 'publish_status' | 'price' | 'sale_price' | 'rent_price' | 'currency' | 'surface' | 'usable_surface' | 'built_surface' | 'land_surface' | 'rooms' | 'bathrooms' | 'floor' | 'floor_label' | 'building_floors' | 'build_year' | 'heating' | 'heating_systems' | 'layout' | 'lat' | 'lng' | 'location_precise' | 'city' | 'district' | 'created_at' | 'updated_at'>;
/** Estimările de preț făcute azi, pe anunț: [data modificării anunțului, mediana sau null când comparabilele nu ajung]. */
export type PriceCache = { scope: string; items: Record<string, [string, number | null]> };
export type LoadedBrief = ActionData & { failed?: BriefPart[]; priceCache?: PriceCache; pricePending?: number };
/**
 * `prices`: `budget` (implicit) face estimările lipsă în limita de timp, în aceeași cerere; `stored` nu estimează
 * nimic, folosește doar estimările de azi deja păstrate (cardul de pe Acasă cere prețurile separat, după listă).
 */
export type BriefOptions = { refresh?: boolean; priceBudgetMs?: number; prices?: 'budget' | 'stored'; signal?: AbortSignal };
/** Timpul lăsat estimărilor de preț la o încărcare; ce nu încape se face la următoarea. */
export const PRICE_BUDGET_MS = 1500;
const DAY = 86400000;
/** Pentru regulile obligatorii contează doar dacă anunțul are sau nu poze. */
const ONE_IMAGE: CheckImage = { isPrimary: true, isConfidential: false, includeInPublish: true, storagePath: null, sourceUrl: null, url: null };
const estimateOf = (median: number | null): PriceEstimate => median === null ? { status: 'insufficient', comparables: [], criteria: [] } : { status: 'ready', min: median, max: median, median, currency: '', comparables: [], criteria: [] };

export async function loadDailyBrief(db: Db, organizationId: string, userId: string, now = new Date(), agentId?: string, options: BriefOptions = {}): Promise<LoadedBrief> {
 const live = () => { if (options.signal?.aborted) throw new BriefStopped(); };
 const completeRows = <T,>(query: (a: number, b: number) => Page<T>) => allRows<T>(query, options.signal);
 live();
 const admin = await db.rpc('is_org_admin'); if (admin.error) throw new Error('Accesul nu a putut fi verificat.');
 const scope = actionAgentScope(userId, admin.data === true, agentId);
 const { isAiFeatureEnabled } = await import('@/lib/ai/features/features.server');
 const failed: BriefPart[] = [];
 const part = async <T,>(name: BriefPart, read: () => Promise<T>, fallback: T): Promise<T> => {
  live();
  const started = Date.now();
  try { return await read(); } catch (error) {
   if (error instanceof BriefStopped || options.signal?.aborted) throw new BriefStopped();
   failed.push(name);
   // În jurnal: numele părții, durata și eroarea bazei de date; niciodată rânduri sau date despre clienți.
   console.error(`[daily-brief] partea „${name}” nu s-a încărcat după ${Date.now() - started} ms: ${error instanceof Error ? error.message : String(error)}`);
   return fallback;
  }
 };
 const fatal = async <T,>(read: () => Promise<T>): Promise<T> => { try { return await read(); } catch (error) { if (error instanceof BriefStopped) throw error; console.error(`[daily-brief] citire obligatorie eșuată: ${error instanceof Error ? error.message : String(error)}`); throw new Error('Acțiunile nu au putut fi încărcate.'); } };
 const scoped = (q: any) => scope ? q.eq('assigned_to', scope) : q;
 const [leadAiEnabled, acpEnabled, profiles, leads, requests, activities, events, ps, noPhotos, matches, publications, contracts, proposals, preferences, cachedPrices] = await Promise.all([
  isAiFeatureEnabled(organizationId, 'ai_lead_assist'),
  isAiFeatureEnabled(organizationId, 'acp_ai'),
  fatal(() => admin.data === true ? completeRows((a, b) => db.from('profiles').select('id,full_name').eq('organization_id', organizationId).eq('is_active', true).order('id').range(a, b)) : Promise.resolve([])),
  part('leads', () => completeRows<any>((a, b) => scoped(db.from('leads').select('id,stage,source,created_at,last_interaction_at,next_followup_at,assigned_to,contact_id,property_id,request_id').eq('organization_id', organizationId).is('deleted_at', null)).order('id').range(a, b)), []),
  part('requests', () => completeRows<any>((a, b) => scoped(db.from('requests').select('id,title,status,source,created_at,assigned_to,contact_id').eq('organization_id', organizationId).eq('status', 'active')).order('id').range(a, b)), []),
  part('activities', () => completeRows<any>((a, b) => db.from('activities').select('id,title,kind,starts_at,done,status,created_at,updated_at,assigned_to,lead_id,request_id,contact_id,property_id').eq('organization_id', organizationId).neq('status', 'cancelled').order('id').range(a, b)), []),
  // Pe lead, doar ultimul eveniment făcut de un om: atât folosește regula „necontactat”.
  part('events', async () => (await readSummary<[string, string][]>(db, 'home_lead_event_summary', { _org: organizationId })).map(([lead_id, created_at]) => ({ lead_id, created_at, actor_id: 'summary' })), []),
  // Trei citiri separate (TA4), fiecare cu partea ei: anunțurile active cu câmpurile folosite de reguli, id-urile
  // celor fără nicio poză și, mai jos, rezumatul publicărilor. Una căzută nu le oprește pe celelalte.
  part('properties', () => readSummary<BriefProperty[]>(db, 'home_brief_properties', { _org: organizationId, _agent: scope }), []),
  part('photos', () => readSummary<string[]>(db, 'home_brief_properties_without_photos', { _org: organizationId, _agent: scope }), []),
  part('matches', () => completeRows<any>((a, b) => { let q = db.from('active_match_alerts').select('id,property_id,request_id,score,created_at,agent_id,status,sent_at').eq('organization_id', organizationId).eq('status', 'new').is('sent_at', null); if (scope) q = q.eq('agent_id', scope); return q.order('id').range(a, b); }), []),
  // Pe anunț: prima publicare (orice stare) și prima publicare a unui anunț încă publicat.
  part('publications', () => readSummary<[string, string, string | null][]>(db, 'home_brief_publications', { _org: organizationId }), []),
  part('contracts', () => completeRows<any>((a, b) => scoped(db.from('contracts').select('id,title,kind,status,sent_at,signed_at,duration_days,assigned_to').eq('organization_id', organizationId)).order('id').range(a, b)), []),
  part('proposals', () => completeRows<any>((a, b) => db.from('collaboration_proposals').select('id,property_id,status,created_at').eq('owner_organization_id', organizationId).neq('requester_organization_id', organizationId).eq('status', 'pending').order('id').range(a, b)), []),
  fatal(() => completeRows((a, b) => db.from('home_action_preferences').select('action_key,ignored,snoozed_until').eq('user_id', userId).eq('organization_id', organizationId).order('action_key').range(a, b))),
  // Estimările de preț deja făcute azi pentru lista proprie; lipsa lor nu e o eroare.
  agentId ? Promise.resolve(null) : readPriceCache(db, organizationId, userId, now, scope),
 ]);
 if (scope && admin.data === true && !profiles.some(p => p.id === scope)) throw new Error('Agentul nu aparține agenției.');
 const properties = ps;
 // Fără partea „photos”, semnul „fără poze” lipsește, dar celelalte reguli ale anunțurilor se aplică în continuare.
 const withoutImages = new Set(noPhotos);
 const cities = [...new Set(ps.map(p => p.city).filter(Boolean))] as string[];
 const cityChunks: string[][] = []; for (let i = 0; i < cities.length; i += 100) cityChunks.push(cities.slice(i, i + 100));
 const since = new Date(now.getTime() - DAY).toISOString();
 const listings: { property_id: string; status: string; published_at: string }[] = [];
 const firstPublished = new Map<string, string>();
 for (const [property_id, any, live] of publications) {
  firstPublished.set(property_id, any);
  listings.push({ property_id, status: 'summary', published_at: any });
  if (live) listings.push({ property_id, status: 'published', published_at: live });
 }
 live();
 const [map, scoreRows, prices] = await Promise.all([
  part('map', async () => (await Promise.all(cityChunks.map(chunk => completeRows<any>((a, b) => db.from('listings').select('id,title,city,zone,is_owner,first_seen_at,source').in('city', chunk).eq('is_owner', true).neq('source', 'facebook').gte('first_seen_at', since).order('id').range(a, b))))).flat(), []),
  part('scores', () => leadAiEnabled ? completeRows((a, b) => db.from('lead_ai_insights').select('lead_id,score,score_reason,updated_at').eq('organization_id', organizationId).eq('status', 'done').order('updated_at', { ascending: false }).order('id').range(a, b)) : Promise.resolve([]), []),
  part('prices', () => acpEnabled ? priceEstimates(db, organizationId, ps, firstPublished, scope, now, cachedPrices, options) : Promise.resolve({ estimates: [], cache: undefined, pending: 0 }), { estimates: [], cache: cachedPrices ?? undefined, pending: 0 }),
 ]);
 // Shared listing rules; portal-specific failures/requirements deliberately never enter Home.
 const checks = ps.map(p => ({ propertyId: p.id, issues: checkListing({ property: p, images: withoutImages.has(p.id) ? [] : [ONE_IMAGE], publications: [], portalReports: [], zoneMedianPerSqm: null, duplicateDescription: false }).issues }));
 const seenLead = new Set<string>();
 const leadScores = scoreRows.filter(row => !seenLead.has(row.lead_id) && !!seenLead.add(row.lead_id));
 const dropped = new Set(failed.flatMap(name => KINDS_NEEDING[name] ?? []));
 const actions = buildHomeActions({ now, scope, leads, requests, activities, events, properties, matches, listings, contracts, proposals, checks, map, leadScores, priceEstimates: prices.estimates }).filter(a => !dropped.has(a.kind));
 return {
  version: 2, actions: selectActions(actions, preferences, now), computedAt: now.toISOString(), agents: profiles.map(p => ({ id: p.id, name: p.full_name })), isAdmin: admin.data === true,
  ...(failed.length ? { partial: true, failed: [...failed] } : {}), ...(prices.cache ? { priceCache: prices.cache } : {}), ...(prices.pending ? { pricePending: prices.pending } : {}),
 };
}

async function readPriceCache(db: Db, organizationId: string, userId: string, now: Date, scope: string | null): Promise<PriceCache | null> {
 try {
  const { data, error } = await db.from('daily_briefs').select('data').eq('user_id', userId).eq('organization_id', organizationId).eq('brief_date', briefDate(now)).maybeSingle();
  if (error) throw new Error(error.message);
  const cache = (data?.data as { priceCache?: PriceCache } | null)?.priceCache;
  return cache && cache.scope === (scope ?? 'all') && cache.items && typeof cache.items === 'object' ? cache : null;
 } catch (error) {
  console.error(`[daily-brief] estimările de preț păstrate nu au putut fi citite: ${error instanceof Error ? error.message : String(error)}`);
  return null;
 }
}

type PriceInput = NonNullable<Parameters<typeof buildHomeActions>[0]['priceEstimates']>;
/**
 * Estimări numai pentru anunțurile publicate de peste 30 de zile și fără niciun lead în ultimele 30 de zile.
 * Lead-urile se numără într-o singură cerere, pentru toți agenții (absența trebuie să fie reală), fără date despre clienți.
 * Estimările de azi se refolosesc cât timp anunțul nu s-a schimbat; cele noi se fac în limita de timp, restul data viitoare.
 */
async function priceEstimates(db: Db, organizationId: string, ps: BriefProperty[], firstPublished: Map<string, string>, scope: string | null, now: Date, cached: PriceCache | null, options: BriefOptions): Promise<{ estimates: PriceInput; cache: PriceCache | undefined; pending: number }> {
 const from = now.getTime() - 30 * DAY;
 const old = ps.filter(p => { const published = firstPublished.get(p.id); return !!published && Date.parse(published) <= from; });
 if (!old.length) return { estimates: [], cache: undefined, pending: 0 };
 const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
 const withLeads = new Set(await readSummary<string[]>(supabaseAdmin, 'home_properties_with_recent_leads', { _org: organizationId, _since: new Date(from).toISOString() }));
 const candidates = old.filter(p => !withLeads.has(p.id)).sort((a, b) => (firstPublished.get(a.id) ?? '').localeCompare(firstPublished.get(b.id) ?? '') || a.id.localeCompare(b.id));
 const known = (p: { id: string; updated_at: string }) => { const hit = cached?.items[p.id]; return hit && hit[0] === p.updated_at ? hit : null; };
 const todo = options.prices === 'stored' ? [] : options.refresh ? candidates : candidates.filter(p => !known(p));
 const { loadPriceEstimates } = await import('@/lib/owner-reports/price.server');
 const batch = todo.length
  ? await loadPriceEstimates(db, organizationId, todo, ps, { deadline: Date.now() + (options.priceBudgetMs ?? PRICE_BUDGET_MS), ...(options.signal ? { signal: options.signal } : {}) })
  : { estimates: new Map<string, PriceEstimate>(), pending: [] };
 const cache: PriceCache = { scope: scope ?? 'all', items: {} };
 const estimates: PriceInput = [];
 let pending = 0;
 for (const p of candidates) {
  const fresh = batch.estimates.get(p.id);
  const entry: [string, number | null] | null = fresh ? [p.updated_at, fresh.status === 'ready' ? fresh.median : null] : known(p);
  if (!entry) { pending += 1; continue; }
  cache.items[p.id] = entry;
  estimates.push({ propertyId: p.id, estimate: estimateOf(entry[1]), leadDates: [] });
 }
 return { estimates, cache, pending };
}

/**
 * Doar acțiunile de preț, pentru pasul al doilea al cardului: aceleași reguli (`buildHomeActions`, `priceAlert`) și
 * aceleași preferințe ca în lista completă, dar citește numai anunțurile, publicările și comparabilele. Estimările
 * lipsă se fac în limita de timp; `pending` spune câte au rămas pentru cererea următoare.
 */
export async function loadPriceActions(db: Db, organizationId: string, userId: string, now = new Date(), agentId?: string, options: BriefOptions = {}): Promise<{ actions: ReturnType<typeof selectActions>; cache: PriceCache | undefined; pending: number }> {
 const live = () => { if (options.signal?.aborted) throw new BriefStopped(); };
 live();
 const admin = await db.rpc('is_org_admin'); if (admin.error) throw new Error('Accesul nu a putut fi verificat.');
 const scope = actionAgentScope(userId, admin.data === true, agentId);
 const { isAiFeatureEnabled } = await import('@/lib/ai/features/features.server');
 if (!(await isAiFeatureEnabled(organizationId, 'acp_ai'))) return { actions: [], cache: undefined, pending: 0 };
 const [member, ps, publications, preferences, cachedPrices] = await Promise.all([
  scope && admin.data === true ? db.from('profiles').select('id').eq('organization_id', organizationId).eq('is_active', true).eq('id', scope).maybeSingle() : Promise.resolve({ data: { id: scope }, error: null }),
  readSummary<BriefProperty[]>(db, 'home_brief_properties', { _org: organizationId, _agent: scope }),
  readSummary<[string, string, string | null][]>(db, 'home_brief_publications', { _org: organizationId }),
  allRows((a, b) => db.from('home_action_preferences').select('action_key,ignored,snoozed_until').eq('user_id', userId).eq('organization_id', organizationId).order('action_key').range(a, b), options.signal),
  agentId ? Promise.resolve(null) : readPriceCache(db, organizationId, userId, now, scope),
 ]);
 if (member.error) throw new Error('Accesul nu a putut fi verificat.');
 if (scope && admin.data === true && !member.data) throw new Error('Agentul nu aparține agenției.');
 live();
 const listings: { property_id: string; status: string; published_at: string }[] = [];
 const firstPublished = new Map<string, string>();
 for (const [property_id, any, published] of publications) {
  firstPublished.set(property_id, any);
  if (published) listings.push({ property_id, status: 'published', published_at: published });
 }
 const prices = await priceEstimates(db, organizationId, ps, firstPublished, scope, now, cachedPrices, { ...options, prices: 'budget' });
 const built = buildHomeActions({ now, scope, leads: [], requests: [], activities: [], events: [], properties: ps, matches: [], listings, contracts: [], proposals: [], checks: [], map: [], priceEstimates: prices.estimates }).filter(a => a.kind === 'price_review');
 return { actions: selectActions(built, preferences, now), cache: prices.cache, pending: prices.pending };
}
