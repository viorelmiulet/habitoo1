/**
 * PR1 — promovările pe contul de dezvoltator Storia: legătura cu baza de date și cu Storia.
 * Drepturile, limitele și consumul se hotărăsc în `storia_promo_*` (baza de date); aici se citește lista tipurilor,
 * se pornește și se rulează coada și se aplică evenimentele `vas_lifecycle` ale unităților din ansambluri.
 * Niciun token nu ajunge în jurnal, în răspunsuri sau în mesaje.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import {
  STORIA_PROMO_FORBIDDEN, STORIA_PROMO_MAX_UNITS, STORIA_PROMO_PORTAL, STORIA_PROMO_STATE_LABEL, STORIA_PROMO_TYPES_KEY, STORIA_PROMO_TYPES_PATH,
  STORIA_PROMO_TYPES_UNAVAILABLE, checkStoriaPromotionChoice, parseStoriaPromotionTypes, readStoriaPromotionTypesCache, storiaPromotionLabel,
  storiaPromotionTypesFresh, storiaScopeAllowsPromotion, storiaUnitPromotionState, storiaVasEventKind,
  type StoriaPromotionType, type StoriaPromotionTypesCache,
} from "./promotions";
import { STORIA_PROMO_NOT_CONNECTED, STORIA_PROMO_NOT_RESPONSIBLE, storiaUnitBlockedReason, type StoriaPromotionUnitView } from "./promotions-view";
import { runStoriaPromotionWorker, type StoriaPromotionEventInput, type StoriaPromotionQueue, type StoriaPromotionRow } from "./promotions-worker";
import { readVasRecord } from "./vas";

type Db = SupabaseClient<Database>;
export type PromotionContext = { supabase: Db; userId: string };
const adminDb = async (): Promise<Db> => (await import("@/integrations/supabase/client.server")).supabaseAdmin;

// ---------------------------------------------------------------- lista tipurilor (cel mult 24 de ore)

export type PromotionTypesStore = { read: () => Promise<unknown>; write: (value: StoriaPromotionTypesCache) => Promise<void> };
type Fetch = (path: string) => Promise<{ status: number; body: unknown }>;

/**
 * Lista promovărilor contului de dezvoltator. Cea păstrată se folosește cel mult 24 de ore; apoi se citește din nou
 * de la Storia. `stale: true` = citirea nouă a eșuat și se arată lista veche (numai pentru afișare, niciodată la trimitere).
 */
export async function loadStoriaPromotionTypes(store: PromotionTypesStore, fetchTypes: Fetch | null, now: number,
): Promise<{ types: StoriaPromotionType[]; fetchedAt: string | null; stale: boolean }> {
  const cached = readStoriaPromotionTypesCache(await store.read());
  if (storiaPromotionTypesFresh(cached, now)) return { types: cached!.types, fetchedAt: cached!.fetchedAt, stale: false };
  if (fetchTypes) {
    try {
      const res = await fetchTypes(STORIA_PROMO_TYPES_PATH);
      if (res.status >= 200 && res.status < 300) {
        const types = parseStoriaPromotionTypes(res.body);
        if (types.length) {
          const fresh = { fetchedAt: new Date(now).toISOString(), types };
          await store.write(fresh);
          return { ...fresh, stale: false };
        }
      }
    } catch { /* lista veche rămâne numai pentru afișare */ }
  }
  return { types: cached?.types ?? [], fetchedAt: cached?.fetchedAt ?? null, stale: true };
}

function typesStore(db: Db): PromotionTypesStore {
  return {
    read: async () => (await db.from("platform_settings").select("value").eq("key", STORIA_PROMO_TYPES_KEY).maybeSingle()).data?.value ?? null,
    write: async (value) => { await db.from("platform_settings").upsert({ key: STORIA_PROMO_TYPES_KEY, value: value as never, updated_at: new Date().toISOString() }, { onConflict: "key" }); },
  };
}
const developerFetch = (organizationId: string): Fetch => async (path) => {
  const { olxAuthorizedRequest } = await import("./oauth.server");
  const res = await olxAuthorizedRequest(organizationId, "GET", path, undefined, false, "developer");
  return { status: res.status, body: res.body };
};

async function developerConnection(db: Db, organizationId: string): Promise<{ connected: boolean; scope: string | null }> {
  const { data } = await db.from("portal_connections").select("status, settings").eq("organization_id", organizationId).eq("portal", STORIA_PROMO_PORTAL).maybeSingle();
  const oauth = ((data?.settings ?? {}) as Record<string, unknown>)["oauth"];
  const scope = oauth && typeof oauth === "object" ? (oauth as { scope?: unknown }).scope : null;
  return { connected: data?.status === "connected", scope: typeof scope === "string" ? scope : null };
}

// ---------------------------------------------------------------- coada

const outcomeArgs = (id: string, outcome: string, extra: { vasUuid?: string | null; transactionId?: string | null; message?: string | null; delaySeconds?: number } = {}) => ({
  _id: id, _outcome: outcome, ...(extra.vasUuid ? { _vas_uuid: extra.vasUuid } : {}), ...(extra.transactionId ? { _transaction_id: extra.transactionId } : {}),
  ...(extra.message ? { _message: extra.message } : {}), ...(extra.delaySeconds ? { _delay_seconds: extra.delaySeconds } : {}),
});
const eventArgs = (e: StoriaPromotionEventInput) => ({
  _advert_uuid: e.advertUuid as string, _code: e.code as string, _event: e.kind, _vas_uuid: e.vasUuid as string, _transaction_id: e.transactionId as string,
  _event_at: e.eventAt as string, _started_at: e.startedAt as string, _expires_at: e.expiresAt as string, _olx_url: e.olxUrl as string, _olx_id: e.olxId as string, _message: e.message as string,
});

export async function applyStoriaPromotionEvent(db: Db, input: StoriaPromotionEventInput): Promise<string | null> {
  const { data, error } = await db.rpc("storia_promo_apply_event", eventArgs(input));
  if (error) throw new Error(`Starea promovării nu a putut fi salvată: ${error.message}`);
  return typeof data === "string" ? data : null;
}

/** Coada reală: baza de date prin funcțiile `storia_promo_*`, Storia prin contul de dezvoltator al agenției. */
export function storiaPromotionQueue(db: Db): StoriaPromotionQueue {
  const store = typesStore(db);
  return {
    claim: async () => {
      const { data, error } = await db.rpc("storia_promo_claim");
      if (error) throw new Error(error.message);
      return ((data ?? [])[0] as StoriaPromotionRow | undefined) ?? null;
    },
    result: async (id, outcome, extra) => {
      const { error } = await db.rpc("storia_promo_result", outcomeArgs(id, outcome, extra));
      if (error) throw new Error(error.message);
    },
    applyEvent: (input) => applyStoriaPromotionEvent(db, input),
    types: async (organizationId) => {
      const loaded = await loadStoriaPromotionTypes(store, developerFetch(organizationId), Date.now());
      return loaded.stale ? null : loaded.types;
    },
    scope: async (organizationId) => (await developerConnection(db, organizationId)).scope,
    request: async (organizationId, method, path, payload) => {
      const { olxAuthorizedRequest } = await import("./oauth.server");
      const res = await olxAuthorizedRequest(organizationId, method, path, payload, false, "developer");
      return { status: res.status, body: res.body };
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  };
}

/** Pornit de lucrătorul existent al portalurilor, după operațiile ansamblurilor. */
export async function runStoriaPromotions(db: Db) {
  return runStoriaPromotionWorker(storiaPromotionQueue(db));
}

// ---------------------------------------------------------------- evenimentele vas_lifecycle

const iso = (value: string | null | undefined): string | null => {
  const at = value ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
};

/** Evenimentul primit, în forma funcției din baza de date; `null` = nu este un eveniment de promovare recunoscut. */
export function storiaPromotionEventInput(parsed: unknown): StoriaPromotionEventInput | null {
  const root = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  const data = root["data"] && typeof root["data"] === "object" ? (root["data"] as Record<string, unknown>) : {};
  const record = readVasRecord(data);
  const kind = storiaVasEventKind(typeof root["event_type"] === "string" ? root["event_type"] : null, record.status);
  if (!kind) return null;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const stamp = Number(root["event_timestamp"] ?? root["timestamp"]);
  return {
    advertUuid: record.advertUuid, code: record.promotionCode, kind, vasUuid: str(root["object_id"]), transactionId: str(root["transaction_id"]),
    eventAt: iso(str(data["updated_at"])) ?? (Number.isFinite(stamp) && stamp > 0 ? new Date(stamp).toISOString() : null),
    startedAt: iso(record.createdAt), expiresAt: iso(record.expiresAt), olxUrl: record.olxUrl, olxId: record.olxId,
    message: kind === "error" ? (str(root["error_message"]) ?? str(data["detail"]) ?? str(data["title"])) : null,
  };
}

/** Nota de procesare pentru o unitate de ansamblu; `null` = nu este o unitate de ansamblu (rămâne regula anunțurilor de agenție). */
export async function applyDevelopmentVasEvent(db: Db, parsed: unknown): Promise<string | null> {
  const input = storiaPromotionEventInput(parsed);
  if (!input) return null;
  if (!input.advertUuid && input.kind !== "error") return null;
  return applyStoriaPromotionEvent(db, input);
}

// ---------------------------------------------------------------- operațiile cerute din aplicație

/** DU1: baza de date ia în seamă rolul de platformă al unui cont care are și agenție numai când serverul îi spune că cererea vine din spațiul platformei. */
async function spaced<B extends { setHeader(name: string, value: string): B }>(call: B, platform: boolean): Promise<B> {
  const { inPlatformSpace } = await import("@/lib/workspace.server");
  return inPlatformSpace(call, platform);
}

async function actorOrg(context: PromotionContext, organizationId?: string) {
  const { resolvePublishingOrg } = await import("@/lib/portals.functions");
  return resolvePublishingOrg(context as never, organizationId);
}

const startResult = z.object({
  requestId: z.string().uuid(), duplicate: z.boolean(), total: z.number().int().nonnegative(), status: z.string(),
  skipped: z.array(z.object({ unitId: z.string(), reason: z.string() })),
});

/** Pornește o cerere de promovare. Toate verificările de drept și de limită se fac în baza de date, într-un singur pas. */
export async function startStoriaPromotionCore(context: PromotionContext, input: { organizationId?: string | undefined; unitIds: string[]; code: string; durationDays?: number | null | undefined; key: string }) {
  if (input.unitIds.length > STORIA_PROMO_MAX_UNITS) throw new Error(`O cerere poate avea cel mult ${STORIA_PROMO_MAX_UNITS} de unități.`);
  const actor = await actorOrg(context, input.organizationId);
  const db = await adminDb();
  const connection = await developerConnection(db, actor.organizationId);
  if (!connection.connected) throw new Error(STORIA_PROMO_NOT_CONNECTED);
  if (!storiaScopeAllowsPromotion(connection.scope)) throw new Error(STORIA_PROMO_FORBIDDEN);
  const loaded = await loadStoriaPromotionTypes(typesStore(db), developerFetch(actor.organizationId), Date.now());
  if (loaded.stale) throw new Error(STORIA_PROMO_TYPES_UNAVAILABLE);
  const choice = checkStoriaPromotionChoice(loaded.types, input.code, input.durationDays);
  if (!choice.ok) throw new Error(choice.message);
  const { data, error } = await (await spaced(db.rpc("storia_promo_start", {
    _actor: context.userId, _organization_id: actor.organizationId, _code: choice.type.code, _duration: choice.durationDays as number,
    _unit_ids: input.unitIds, _key: input.key, _label: choice.type.label,
  }), actor.superadmin));
  if (error) throw new Error(error.message);
  return startResult.parse(data);
}

export async function stopStoriaPromotionCore(context: PromotionContext, input: { requestId: string }) {
  const db = await adminDb();
  const { data: platform } = await (context as unknown as { supabase: { rpc(name: "is_superadmin"): PromiseLike<{ data: unknown }> } }).supabase.rpc("is_superadmin");
  const { data, error } = await (await spaced(db.rpc("storia_promo_stop", { _actor: context.userId, _request: input.requestId }), platform === true));
  if (error) throw new Error(error.message);
  return z.object({ requestId: z.string().uuid(), status: z.string(), cancelled: z.number().int().nonnegative() }).parse(data);
}

/** Starea unei cereri, citită cu drepturile celui care întreabă. */
export async function getStoriaPromotionRequestCore(context: PromotionContext, input: { requestId: string }) {
  const { data: request, error } = await context.supabase.from("storia_promotion_requests").select("*").eq("id", input.requestId).maybeSingle();
  if (error || !request) throw new Error("Cererea nu a fost găsită.");
  const { data: rows, error: rowsError } = await context.supabase.from("storia_unit_promotions")
    .select("unit_id, property_id, status, message, expires_at").eq("request_id", request.id).order("created_at").limit(STORIA_PROMO_MAX_UNITS);
  if (rowsError) throw new Error("Starea cererii nu a putut fi citită.");
  const now = Date.now();
  const count = (...statuses: string[]) => (rows ?? []).filter((r) => statuses.includes(r.status)).length;
  return {
    requestId: request.id, code: request.promotion_code, label: storiaPromotionLabel(request.promotion_code), durationDays: request.duration_days,
    status: request.status, stopReason: request.stop_reason, createdAt: request.created_at, finishedAt: request.finished_at,
    total: request.total, waiting: count("queued", "sending"), requested: count("requested"), active: count("active", "expired", "removed"),
    failed: count("error"), notSent: count("cancelled"),
    skipped: z.array(z.object({ unitId: z.string(), reason: z.string() })).catch([]).parse(request.skipped),
    items: (rows ?? []).map((r) => ({ unitId: r.unit_id, propertyId: r.property_id, state: storiaUnitPromotionState(r, now), sent: r.status !== "cancelled", message: r.message })),
  };
}

/** Ultima stare pe unitate și tip, citită cu drepturile celui care întreabă, în grupuri de câte 200 de proprietăți. */
async function latestUnitPromotions(context: PromotionContext, propertyIds: string[]) {
  type Row = Pick<Database["public"]["Tables"]["storia_unit_promotions"]["Row"],
    "id" | "unit_id" | "property_id" | "promotion_code" | "duration_days" | "status" | "started_at" | "expires_at" | "olx_url" | "message" | "requested_by" | "created_at">;
  const latest = new Map<string, Row>();
  for (let at = 0; at < propertyIds.length; at += 200) {
    const { data, error } = await context.supabase.from("storia_unit_promotions")
      .select("id, unit_id, property_id, promotion_code, duration_days, status, started_at, expires_at, olx_url, message, requested_by, created_at")
      .in("property_id", propertyIds.slice(at, at + 200)).neq("status", "cancelled").order("created_at", { ascending: false }).limit(5000);
    if (error) throw new Error("Promovările nu au putut fi citite.");
    for (const row of data ?? []) { const key = `${row.unit_id}:${row.promotion_code}`; if (!latest.has(key)) latest.set(key, row); }
  }
  return latest;
}

/** Promovările unităților date (cel mult 500 de proprietăți), cu drepturile celui care întreabă: ultima stare pe unitate și tip. */
export async function listStoriaUnitPromotionsCore(context: PromotionContext, input: { propertyIds: string[] }) {
  if (!input.propertyIds.length) return { promotions: [] };
  const latest = await latestUnitPromotions(context, input.propertyIds.slice(0, STORIA_PROMO_MAX_UNITS));
  const people = [...new Set([...latest.values()].map((r) => r.requested_by).filter((v): v is string => Boolean(v)))];
  const names = new Map<string, string>();
  if (people.length) {
    const { data: profiles } = await context.supabase.from("profiles").select("id, full_name, email").in("id", people);
    for (const p of profiles ?? []) names.set(p.id, p.full_name || p.email || "");
  }
  const now = Date.now();
  return {
    promotions: [...latest.values()].flatMap((r) => {
      const state = storiaUnitPromotionState(r, now);
      if (!state) return [];
      return [{
        id: r.id, unitId: r.unit_id, propertyId: r.property_id, code: r.promotion_code, label: storiaPromotionLabel(r.promotion_code), durationDays: r.duration_days,
        state, stateLabel: STORIA_PROMO_STATE_LABEL[state], startedAt: r.started_at, expiresAt: r.expires_at, olxUrl: r.olx_url,
        message: state === "error" ? r.message : null, requestedBy: r.requested_by ? (names.get(r.requested_by) || null) : null,
      }];
    }),
  };
}

const ONLY_ADMIN = "Numai administratorul agenției poate schimba promovările.";

/** Setarea agenției, tipurile permise și numerele. Agentul primește numai ce îl privește. */
export async function getStoriaPromotionSettingsCore(context: PromotionContext, input: { organizationId?: string | undefined }) {
  const actor = await actorOrg(context, input.organizationId);
  const db = await adminDb();
  const org = actor.organizationId, canManage = !actor.agentOnly;
  const connection = await developerConnection(db, org);
  const loaded = await loadStoriaPromotionTypes(typesStore(db), connection.connected ? developerFetch(org) : null, Date.now());
  const [{ data: setting }, { data: services }, { data: allocations }] = await Promise.all([
    db.from("storia_promotion_settings").select("agents_can_promote").eq("organization_id", org).maybeSingle(),
    db.from("promotion_service_settings").select("service_key, enabled, agency_cap").eq("organization_id", org).eq("portal_key", STORIA_PROMO_PORTAL),
    db.from("promotion_allocations").select("service_key, user_id, amount, used").eq("organization_id", org).eq("portal_key", STORIA_PROMO_PORTAL).limit(5000),
  ]);
  const usedTotal = (code: string) => (allocations ?? []).filter((a) => a.service_key === code).reduce((sum, a) => sum + (a.used ?? 0), 0);
  const known = new Map(loaded.types.map((t) => [t.code, t]));
  const codes = [...new Set([...loaded.types.map((t) => t.code), ...(services ?? []).filter((s) => s.enabled).map((s) => s.service_key)])];
  const types = codes.map((code) => {
    const service = (services ?? []).find((s) => s.service_key === code), type = known.get(code);
    const total = service?.agency_cap ?? null, used = usedTotal(code);
    const own = (allocations ?? []).find((a) => a.service_key === code && a.user_id === context.userId);
    const ownLeft = canManage || own?.amount == null ? null : Math.max(own.amount - (own.used ?? 0), 0);
    const agencyLeft = total === null ? null : Math.max(total - used, 0);
    const left = [ownLeft, agencyLeft].filter((v): v is number => v !== null);
    return {
      code, label: type?.label ?? storiaPromotionLabel(code), description: type?.description ?? null, durations: type?.durations ?? [],
      /** `false` = Storia nu mai are acest tip în listă: nu se poate trimite. */
      available: Boolean(type), enabled: service?.enabled === true,
      /** Câte mai poate cere cel care întreabă; `null` = nelimitat. */
      remaining: left.length ? Math.min(...left) : null,
      ...(canManage ? { agencyTotal: total, agencyUsed: used } : {}),
    };
  });
  const base = {
    organizationId: org, canManage, connected: connection.connected, hasPromotionRight: storiaScopeAllowsPromotion(connection.scope),
    agentsCanPromote: setting?.agents_can_promote === true, typesFetchedAt: loaded.fetchedAt, typesStale: loaded.stale,
    /** Agentul vede numai tipurile permise în agenție și alocate lui (0 = nealocat). */
    types: canManage ? types : types.filter((t) => t.enabled && (allocations ?? []).find((a) => a.service_key === t.code && a.user_id === context.userId)?.amount !== 0),
  };
  const [{ data: profiles }, { data: roles }] = await Promise.all([
    db.from("profiles").select("id, full_name, email").eq("organization_id", org).eq("is_active", true).order("full_name").limit(2000),
    db.from("user_roles").select("user_id").eq("organization_id", org).eq("role", "agency_admin"),
  ]);
  const admins = new Set((roles ?? []).map((r) => r.user_id));
  /** Cui se adresează agentul: administratorii activi ai agenției, numai cu numele. */
  const contacts = (profiles ?? []).filter((p) => admins.has(p.id)).map((p) => p.full_name || p.email || "").filter(Boolean);
  if (!canManage) return { ...base, contacts, agents: [] };
  return {
    ...base, contacts,
    agents: (profiles ?? []).map((p) => ({
      userId: p.id, name: p.full_name || p.email || "", isAdmin: admins.has(p.id),
      cells: Object.fromEntries(codes.map((code) => {
        const row = (allocations ?? []).find((a) => a.service_key === code && a.user_id === p.id);
        return [code, { amount: row?.amount ?? null, used: row?.used ?? 0 }];
      })),
    })),
  };
}

export type StoriaPromotionSettingsInput = {
  organizationId?: string | undefined;
  agentsCanPromote: boolean;
  types: { code: string; enabled: boolean; agencyTotal: number | null }[];
  allocations: { userId: string; code: string; amount: number | null }[];
};

/** Salvarea se face cu drepturile celui care salvează: baza de date refuză pe oricine nu este administratorul agenției. */
export async function saveStoriaPromotionSettingsCore(context: PromotionContext, input: StoriaPromotionSettingsInput) {
  const actor = await actorOrg(context, input.organizationId);
  if (actor.agentOnly) throw new Error(ONLY_ADMIN);
  const db = await adminDb();
  const org = actor.organizationId;
  const { data: current } = await db.from("promotion_service_settings").select("service_key, enabled").eq("organization_id", org).eq("portal_key", STORIA_PROMO_PORTAL);
  const already = new Set((current ?? []).filter((s) => s.enabled).map((s) => s.service_key));
  const newlyEnabled = input.types.filter((t) => t.enabled && !already.has(t.code));
  if (newlyEnabled.length) {
    const connection = await developerConnection(db, org);
    const loaded = await loadStoriaPromotionTypes(typesStore(db), connection.connected ? developerFetch(org) : null, Date.now());
    if (loaded.stale) throw new Error(STORIA_PROMO_TYPES_UNAVAILABLE);
    for (const t of newlyEnabled) {
      const choice = loaded.types.find((x) => x.code === t.code);
      if (!choice) throw new Error(`${storiaPromotionLabel(t.code)}: tipul nu mai este disponibil la Storia.`);
    }
  }
  if (input.allocations.length) {
    const { data: members } = await db.from("profiles").select("id").eq("organization_id", org).in("id", [...new Set(input.allocations.map((a) => a.userId))]);
    const known = new Set((members ?? []).map((m) => m.id));
    if (input.allocations.some((a) => !known.has(a.userId))) throw new Error("Un agent din listă nu face parte din agenție.");
  }
  const refuse = (error: { message: string } | null) => { if (error) throw new Error(/row-level security|permission denied/i.test(error.message) ? ONLY_ADMIN : "Setările de promovare nu au putut fi salvate."); };
  refuse((await context.supabase.from("storia_promotion_settings")
    .upsert({ organization_id: org, agents_can_promote: input.agentsCanPromote, updated_by: context.userId }, { onConflict: "organization_id" })).error);
  if (input.types.length) {
    refuse((await context.supabase.from("promotion_service_settings").upsert(
      input.types.map((t) => ({ organization_id: org, portal_key: STORIA_PROMO_PORTAL, service_key: t.code, enabled: t.enabled, agency_cap: t.agencyTotal, updated_by: context.userId })),
      { onConflict: "organization_id,portal_key,service_key" })).error);
  }
  if (input.allocations.length) {
    refuse((await context.supabase.from("promotion_allocations").upsert(
      input.allocations.map((a) => ({ organization_id: org, portal_key: STORIA_PROMO_PORTAL, service_key: a.code, user_id: a.userId, amount: a.amount, updated_by: context.userId })),
      { onConflict: "organization_id,portal_key,service_key,user_id" })).error);
  }
  await db.from("audit_logs").insert({
    organization_id: org, actor_id: context.userId, action: "storia_promotion.settings_changed", entity: "organization", entity_id: org,
    new_values: { agents_can_promote: input.agentsCanPromote, types: input.types, allocations: input.allocations.length } as never,
  });
  return { ok: true as const };
}

export async function resetStoriaPromotionUsageCore(context: PromotionContext, input: { organizationId?: string | undefined; userId: string; code?: string | null | undefined }) {
  const actor = await actorOrg(context, input.organizationId);
  if (actor.agentOnly) throw new Error("Numai administratorul agenției poate reseta consumul.");
  const db = await adminDb();
  const { error } = await (await spaced(db.rpc("storia_promo_reset_usage", { _actor: context.userId, _organization_id: actor.organizationId, _user_id: input.userId, ...(input.code ? { _code: input.code } : {}) }), actor.superadmin));
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

// ---------------------------------------------------------------- PR2: ecranele

/** Citește toate rândurile, în pagini de 1000, ordonate după o cheie unică; o citire eșuată oprește tot. */
async function readEvery<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, failure: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(failure);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

/**
 * Anunțurile Storia ale unui ansamblu (un rând pe anunț: un apartament de vânzare și de închiriat are două), cu
 * promovările lor și cu motivul pentru care un anunț nu se poate promova. Citit cu drepturile celui care întreabă.
 */
export async function listStoriaPromotionUnitsCore(context: PromotionContext, input: { developmentId: string }): Promise<{ agentOnly: boolean; units: StoriaPromotionUnitView[] }> {
  const { data: development } = await context.supabase.from("developments").select("id, organization_id").eq("id", input.developmentId).maybeSingle();
  if (!development) throw new Error("Ansamblul nu a fost găsit.");
  const actor = await actorOrg(context, development.organization_id);
  if (actor.organizationId !== development.organization_id) throw new Error("Ansamblul nu a fost găsit.");
  const [units, properties] = await Promise.all([
    readEvery((from, to) => context.supabase.from("storia_development_units").select("id, property_id, transaction_kind, status, last_error, public_url")
      .eq("development_id", development.id).order("id").range(from, to), "Anunțurile ansamblului nu au putut fi citite."),
    readEvery((from, to) => context.supabase.from("properties").select("id, reference, title, assigned_to")
      .eq("development_id", development.id).is("deleted_at", null).order("id").range(from, to), "Unitățile ansamblului nu au putut fi citite."),
  ]);
  const byProperty = new Map(properties.map((p) => [p.id, p]));
  const visible = units.filter((u) => byProperty.has(u.property_id));
  const latest = await latestUnitPromotions(context, [...new Set(visible.map((u) => u.property_id))]);
  const now = Date.now();
  const rows = visible.map((u): StoriaPromotionUnitView => {
    const p = byProperty.get(u.property_id)!;
    const promotions = [...latest.values()].filter((r) => r.unit_id === u.id).flatMap((r) => {
      const state = storiaUnitPromotionState(r, now);
      if (!state || state === "removed") return [];
      return [{ code: r.promotion_code, label: storiaPromotionLabel(r.promotion_code), state, stateLabel: STORIA_PROMO_STATE_LABEL[state],
        expiresAt: r.expires_at, olxUrl: r.olx_url, message: state === "error" ? r.message : null }];
    });
    return {
      unitId: u.id, propertyId: u.property_id, reference: p.reference ?? "", title: p.title ?? "", transaction: u.transaction_kind === "rent" ? "rent" : "sale",
      published: u.status === "published", publicUrl: u.public_url,
      blockedReason: actor.agentOnly && p.assigned_to !== context.userId ? STORIA_PROMO_NOT_RESPONSIBLE : storiaUnitBlockedReason(u.status, u.last_error),
      promotions, olxExpired: promotions.some((x) => x.code === "olx" && x.state === "expired"),
    };
  });
  rows.sort((a, b) => a.reference.localeCompare(b.reference, "ro", { numeric: true }) || a.transaction.localeCompare(b.transaction) || a.unitId.localeCompare(b.unitId));
  return { agentOnly: actor.agentOnly, units: rows };
}

const previewResult = z.object({
  total: z.number().int().nonnegative(), skipped: z.array(z.object({ unitId: z.string(), reason: z.string() })), blocked: z.string().nullable(),
  remainingBefore: z.number().int().nullable(), remainingAfter: z.number().int().nullable(),
});

/**
 * Pasul de verificare: câte anunțuri s-ar promova, care se sar și de ce, câte promovări rămân după. Nu scrie nimic și
 * nu trimite nimic la Storia; `blocked` este motivul cu care pornirea ar fi refuzată acum.
 */
export async function previewStoriaPromotionCore(context: PromotionContext, input: { organizationId?: string | undefined; unitIds: string[]; code: string; durationDays?: number | null | undefined }) {
  if (input.unitIds.length > STORIA_PROMO_MAX_UNITS) throw new Error(`O cerere poate avea cel mult ${STORIA_PROMO_MAX_UNITS} de unități.`);
  const actor = await actorOrg(context, input.organizationId);
  const db = await adminDb();
  const connection = await developerConnection(db, actor.organizationId);
  let blocked: string | null = null, label = storiaPromotionLabel(input.code), durationDays: number | null = input.durationDays ?? null;
  if (!connection.connected) blocked = STORIA_PROMO_NOT_CONNECTED;
  else if (!storiaScopeAllowsPromotion(connection.scope)) blocked = STORIA_PROMO_FORBIDDEN;
  else {
    const loaded = await loadStoriaPromotionTypes(typesStore(db), developerFetch(actor.organizationId), Date.now());
    if (loaded.stale) blocked = STORIA_PROMO_TYPES_UNAVAILABLE;
    else {
      const choice = checkStoriaPromotionChoice(loaded.types, input.code, input.durationDays);
      if (choice.ok) { label = choice.type.label; durationDays = choice.durationDays; } else blocked = choice.message;
    }
  }
  const { data, error } = await (await spaced(db.rpc("storia_promo_preview", { _actor: context.userId, _organization_id: actor.organizationId, _code: input.code, _unit_ids: input.unitIds, _label: label }), actor.superadmin));
  if (error) throw new Error(error.message);
  const preview = previewResult.parse(data);
  return { code: input.code, label, durationDays, ...preview, blocked: blocked ?? preview.blocked };
}
