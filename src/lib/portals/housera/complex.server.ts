/**
 * Ansamblul pe Housera (`type: complex`), partea cu baza de date: încărcarea datelor pentru
 * mapare, publicarea/retragerea și starea ținută în `development_portal_publications`
 * (`portal = 'housera'`, cu mediul în `portal_env`, ca la ofertele anunțurilor).
 *
 * HC1: se publică doar ansamblul. Unitățile nu se bifează, nu se publică și nu se leagă aici.
 * `desired_active` rămâne mereu `false` pe rândul Housera: îl folosește doar coada Storia.
 */
import { houseraBaseUrl, houseraConfigured, houseraEnv, splitHouseraOffers, type HouseraEnv } from "./config";
import { parsePortalOffers } from "../imobiliare/offer-links";
import { houseraConnectionUsable } from "./environment";
import { createHouseraClient, HouseraError } from "./client.server";
import { houseraComplexDevelopmentId, houseraComplexRef, mapDevelopmentToHouseraComplex, type HouseraComplexDevelopment, type HouseraComplexDraft, type HouseraComplexUnit } from "./complex-mapper";
import { houseraComplexErrorMessage, houseraComplexRetryable, houseraComplexStatus, publishHouseraComplex, type HouseraComplexStored } from "./complex-publish";
import type { HouseraEffect } from "./events";
import { houseraPhotosHash, sortKeysDeep, type HouseraClientLike } from "./publish";
import type { HouseraSchema } from "./schema";
import { withdrawHousera } from "./withdraw";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;
type Env = Record<string, string | undefined>;

export const HOUSERA_COMPLEX_PORTAL = "housera";
export const HOUSERA_COMPLEX_DRY_RUN = "Trimiterile reale către Housera sunt oprite pentru agenție; ansamblul nu a fost trimis.";
export const HOUSERA_COMPLEX_NO_KEY = "Agenția nu are o conexiune Housera activă. Conectează contul Housera.";
export const HOUSERA_COMPLEX_INACTIVE = "Ansamblul trebuie să fie activ pentru a fi publicat pe Housera.";
/** O verificare a modificărilor pe ansamblu, cel mult o dată la atâtea minute. */
export const HOUSERA_COMPLEX_SWEEP_MINUTES = 10;
export const HOUSERA_COMPLEX_SWEEP_LIMIT = 3;

export type HouseraComplexPublication = {
  id: string; development_id: string; organization_id: string; external_uuid: string | null; status: string;
  last_error: string | null; payload_hash: string | null; published_at: string | null; public_url: string | null;
  portal_env: string | null; etag: string | null; photos_hash: string | null; updated_at: string;
};
export type HouseraComplexPhotos = { hash: string | null; urls: () => Promise<string[]>; warnings: string[] };
export type HouseraComplexDeps = {
  admin?: Admin;
  env?: Env;
  now?: () => Date;
  schema?: () => Promise<HouseraSchema>;
  connection?: (organizationId: string) => Promise<{ key: string | null; allowLive: boolean; connectionId: string | null }>;
  client?: (key: string, organizationId: string) => HouseraClientLike;
  photos?: (admin: Admin, development: { id: string; organization_id: string }) => Promise<HouseraComplexPhotos>;
  /** HC2: pune în coada de actualizare existentă unitățile ansamblului deja publicate pe Housera. */
  enqueueUnits?: (input: { organizationId: string; developmentId: string; actorId: string }) => Promise<number>;
};

const COLS = "id, development_id, organization_id, external_uuid, status, last_error, payload_hash, published_at, public_url, portal_env, etag, photos_hash, updated_at";
const UNIT_COLS = "property_type, category, status, deleted_at, for_sale, rooms, usable_surface, surface, built_surface, price, sale_price, currency, sale_currency, building_floors, has_attic, has_basement, has_semi_basement";

async function adminOf(deps: HouseraComplexDeps): Promise<Admin> {
  return deps.admin ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
const envOf = (deps: HouseraComplexDeps): Env => deps.env ?? process.env;

/** Conexiunea Housera a agenției poate publica ansambluri: cheie salvată, în mediul activ, fără reconectare cerută. */
export function houseraDevelopmentConnectionActive(row: { portal_credentials_encrypted?: string | null; settings?: Record<string, unknown> | null } | null | undefined, env: HouseraEnv): boolean {
  return !!row?.portal_credentials_encrypted && houseraConnectionUsable(row.settings ?? null, env);
}

export async function houseraDevelopmentsAvailable(organizationId: string, deps: HouseraComplexDeps = {}): Promise<boolean> {
  if (!houseraConfigured(envOf(deps))) return false;
  const admin = await adminOf(deps);
  const { data } = await admin.from("portal_connections").select("portal_credentials_encrypted, settings")
    .eq("organization_id", organizationId).eq("portal", "housera").maybeSingle();
  return houseraDevelopmentConnectionActive(data, houseraEnv(envOf(deps)));
}

async function defaultConnection(admin: Admin, organizationId: string, env: Env) {
  const { data } = await admin.from("portal_connections").select("id, portal_credentials_encrypted, settings")
    .eq("organization_id", organizationId).eq("portal", "housera").maybeSingle();
  if (!houseraDevelopmentConnectionActive(data, houseraEnv(env))) return { key: null, allowLive: false, connectionId: (data?.id as string | undefined) ?? null };
  const { decryptPortalCredential } = await import("../crypto.server");
  return {
    key: decryptPortalCredential(data.portal_credentials_encrypted as string),
    allowLive: (data.settings as Record<string, unknown> | null)?.["allow_live"] === true,
    connectionId: data.id as string,
  };
}

async function defaultSchema(env: Env): Promise<HouseraSchema> {
  const { loadHouseraSchema, refreshHouseraSchema } = await import("./taxonomy.server");
  return ((await loadHouseraSchema(env)) ?? (await refreshHouseraSchema(env, null)).cached).schema;
}

/** Pozele ansamblului: amprenta din rânduri (stabilă), iar adresele semnate 24h doar la trimitere. */
async function defaultPhotos(admin: Admin, d: { id: string; organization_id: string }): Promise<HouseraComplexPhotos> {
  const [{ data: images }, { data: org }] = await Promise.all([
    admin.from("development_images").select("id, url, storage_path, position, is_primary").eq("development_id", d.id).eq("organization_id", d.organization_id).order("position"),
    admin.from("organizations").select("id,logo_path,watermark_enabled,watermark_position,watermark_scale_percent,watermark_opacity_percent,watermark_margin_percent").eq("id", d.organization_id).maybeSingle(),
  ]);
  type Img = { id: string; url: string | null; storage_path: string | null; position: number | null; is_primary: boolean | null };
  const list = ((images ?? []) as Img[]).slice().sort((a, b) => (!!a.is_primary === !!b.is_primary ? (a.position ?? 0) - (b.position ?? 0) : a.is_primary ? -1 : 1));
  if (!list.length) return { hash: null, urls: async () => [], warnings: ["Ansamblul nu are fotografii: Housera îl trimite la moderare abia după prima poză."] };
  const { watermarkFingerprint } = await import("@/lib/watermark");
  const hash = await houseraPhotosHash([`wm:${watermarkFingerprint(org as never) ?? ""}`, ...list.map((i) => `${i.id}:${i.storage_path ?? i.url ?? ""}`)]);
  return {
    hash, warnings: [],
    urls: async () => {
      const { publishableImageTarget } = await import("@/lib/site-feed/property-media.server");
      const urls: string[] = [];
      for (const image of list) {
        // Galeria ansamblului nu are comutatoare de confidențialitate: fiecare poză este publicabilă (ca la Storia).
        const url = await publishableImageTarget(admin, { ...image, include_in_publish: true, is_confidential: false }, { status: "active", publish_status: "published", deleted_at: null } as never, org as never, null, { ttlSeconds: 86_400 });
        if (url?.startsWith("https://")) urls.push(url);
      }
      return urls;
    },
  };
}

async function sha256(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function log(admin: Admin, env: Env, organizationId: string, operation: string, success: boolean, message: string | null, extra: { httpStatus?: number | null; externalId?: string | null } = {}) {
  await Promise.resolve(admin.from("portal_operation_logs").insert({
    organization_id: organizationId, portal: "housera", operation, success,
    error_message: success ? null : message, http_status: extra.httpStatus ?? null, external_id: extra.externalId ?? null,
    portal_response: success && message ? { note: message } : null, environment: houseraEnv(env),
  })).then(() => undefined, () => undefined);
}

async function readPublication(admin: Admin, developmentId: string): Promise<HouseraComplexPublication | null> {
  const { data, error } = await admin.from("development_portal_publications").select(COLS)
    .eq("development_id", developmentId).eq("portal", HOUSERA_COMPLEX_PORTAL).maybeSingle();
  if (error) throw new Error("Starea Housera a ansamblului nu a putut fi citită.");
  return (data as HouseraComplexPublication | null) ?? null;
}

async function savePublication(admin: Admin, row: HouseraComplexPublication | null, d: { id: string; organization_id: string }, patch: Record<string, unknown>, nowIso: string): Promise<void> {
  const { error } = row
    ? await admin.from("development_portal_publications").update({ ...patch, updated_at: nowIso }).eq("id", row.id)
    : await admin.from("development_portal_publications").upsert({ development_id: d.id, organization_id: d.organization_id, portal: HOUSERA_COMPLEX_PORTAL, desired_active: false, status: "draft", ...patch, updated_at: nowIso }, { onConflict: "development_id,portal" });
  if (error) throw new Error("Starea Housera a ansamblului nu a putut fi salvată.");
}

/** Maparea ansamblului din datele curente (ansamblu + unitățile nearhivate și neșterse). */
export async function loadHouseraComplexDraft(admin: Admin, development: HouseraComplexDevelopment & { organization_id: string; assigned_to?: string | null }, deps: HouseraComplexDeps = {}): Promise<HouseraComplexDraft> {
  const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
  const units = await readCompleteRows<HouseraComplexUnit>((from, to) => admin.from("properties").select(UNIT_COLS)
    .eq("organization_id", development.organization_id).eq("development_id", development.id).is("deleted_at", null).neq("status", "archived").order("id").range(from, to));
  const schema = await (deps.schema ?? (() => defaultSchema(envOf(deps))))();
  // HC1b: implicitele de comision și TVA ale agenției (aceeași citire ca la anunțuri) și emailul responsabilului.
  const { data: agency } = await admin.from("organizations").select("default_commission_sale, default_commission_rent, commission_vat").eq("id", development.organization_id).maybeSingle();
  let agentEmail: string | null = null;
  if (development.assigned_to) {
    const { data: prof } = await admin.from("profiles").select("email").eq("id", development.assigned_to).maybeSingle();
    agentEmail = (prof?.email as string | null | undefined) ?? null;
  }
  const now = deps.now?.();
  return mapDevelopmentToHouseraComplex(development, units, schema, { ...(now ? { now } : {}), agency: agency ?? null, agentEmail });
}

/**
 * HC2: unitățile ansamblului care au deja o ofertă Housera în mediul activ intră în coada de actualizare
 * existentă (aceeași ca la schimbarea agentului), ca să primească `complex` și `unit_ref` fără acțiune manuală.
 * Doar perechi deja active: nu publică, nu bifează și nu retrage nimic.
 */
export async function enqueueHouseraUnitLinks(admin: Admin, env: Env, input: { organizationId: string; developmentId: string; actorId: string }): Promise<number> {
  const { readCompleteRows } = await import("@/lib/site-feed/complete-read.server");
  const units = await readCompleteRows<{ id: string }>((from, to) => admin.from("properties").select("id")
    .eq("organization_id", input.organizationId).eq("development_id", input.developmentId).is("deleted_at", null).order("id").range(from, to));
  if (!units.length) return 0;
  const active = houseraEnv(env);
  const published = new Set<string>();
  for (let i = 0; i < units.length; i += 200) {
    const { data, error } = await admin.from("portal_listings").select("property_id, portal_offers")
      .eq("organization_id", input.organizationId).eq("portal", HOUSERA_COMPLEX_PORTAL).in("property_id", units.slice(i, i + 200).map((u) => u.id));
    if (error) throw new Error("Ofertele Housera ale unităților nu au putut fi citite.");
    for (const row of (data ?? []) as Array<{ property_id: string; portal_offers: unknown }>) {
      if (splitHouseraOffers(parsePortalOffers(row.portal_offers), active).active.some((o) => o.id)) published.add(row.property_id);
    }
  }
  if (!published.size) return 0;
  const { loadRepublishCandidates } = await import("../republish.server");
  const { staggerRepublishPairs } = await import("../republish");
  const candidates = await loadRepublishCandidates(admin, { organizationId: input.organizationId, userId: input.actorId, scope: "all", portalFilter: [HOUSERA_COMPLEX_PORTAL], superadmin: false });
  const pairs = candidates.queued.filter((pair) => pair.portalId === HOUSERA_COMPLEX_PORTAL && published.has(pair.propertyId));
  if (!pairs.length) return 0;
  const { error } = await admin.rpc("start_portal_contact_updates", {
    _org: input.organizationId, _actor: input.actorId, _superadmin: false,
    _pairs: staggerRepublishPairs(pairs, Date.now()).map((pair) => ({ property_id: pair.propertyId, portal_key: pair.portalId, next_attempt_at: pair.nextAttemptAt })),
  });
  if (error) throw new Error(error.message);
  return pairs.length;
}

const storedOf = (row: HouseraComplexPublication | null, env: HouseraEnv): HouseraComplexStored => row && row.portal_env === env
  ? { code: row.external_uuid, etag: row.etag, status: row.status, url: row.public_url, photosHash: row.photos_hash }
  : { code: null, etag: null, status: null, url: null, photosHash: null };

export type HouseraComplexOutcome = { ok: boolean; action: "sent" | "unchanged" | "blocked" | "dry_run" | "failed" | "withdrawn" | "skipped"; message: string | null };

/**
 * Trimite ansamblul la Housera. Fără `force`, doar când conținutul sau pozele s-au schimbat față de
 * ultima trimitere (`payload_hash`); un refuz păstrează amprenta, ca același conținut să nu fie retrimis.
 */
export async function publishHouseraDevelopment(developmentId: string, opts: { force?: boolean } = {}, deps: HouseraComplexDeps = {}): Promise<HouseraComplexOutcome> {
  const admin = await adminOf(deps);
  const env = envOf(deps);
  const active = houseraEnv(env);
  const nowIso = (deps.now?.() ?? new Date()).toISOString();
  const { data: d } = await admin.from("developments").select("*").eq("id", developmentId).maybeSingle();
  if (!d) return { ok: false, action: "skipped", message: "Ansamblul nu a fost găsit." };
  const row = await readPublication(admin, developmentId);
  const stored = storedOf(row, active);
  const fail = async (message: string, patch: Record<string, unknown> = {}, action: HouseraComplexOutcome["action"] = "blocked"): Promise<HouseraComplexOutcome> => {
    if (!row || row.last_error !== message || Object.keys(patch).length) {
      await savePublication(admin, row, d, { last_error: message, portal_env: active, ...(stored.code ? {} : { status: "error", external_uuid: null, etag: null, photos_hash: null, public_url: null }), ...patch }, nowIso);
    } else await savePublication(admin, row, d, {}, nowIso);
    return { ok: false, action, message };
  };
  if (d.deleted_at || d.status !== "active") return fail(HOUSERA_COMPLEX_INACTIVE);
  if (!houseraConfigured(env)) return fail("Integrarea Housera nu este configurată la nivel de platformă");
  const draft = await loadHouseraComplexDraft(admin, d, deps);
  if (draft.errors.length) return fail(`Ansamblul nu poate fi trimis la Housera: ${draft.errors.join(" ")}`);
  const photos = await (deps.photos ?? defaultPhotos)(admin, d);
  const hash = await sha256([sortKeysDeep(draft.payload), photos.hash]);
  if (!opts.force && row && row.portal_env === active && row.payload_hash === hash) {
    await savePublication(admin, row, d, {}, nowIso);
    return { ok: true, action: "unchanged", message: null };
  }
  const conn = await (deps.connection ?? ((org: string) => defaultConnection(admin, org, env)))(d.organization_id);
  if (!conn.key) return fail(HOUSERA_COMPLEX_NO_KEY);
  if (!conn.allowLive) return fail(HOUSERA_COMPLEX_DRY_RUN, {}, "dry_run");
  const client = (deps.client ?? ((key: string, org: string) => createHouseraClient({
    key, baseUrl: houseraBaseUrl(env),
    onUnauthorized: async () => (await import("./store.server")).markHouseraReconnect(org),
  })))(conn.key, d.organization_id);
  try {
    const r = await publishHouseraComplex({ draft, stored, photos, client });
    const status = houseraComplexStatus(r.status) ?? "pending";
    await savePublication(admin, row, d, {
      external_uuid: r.code, status, etag: r.etag, public_url: r.url, photos_hash: r.photosHash, payload_hash: hash, portal_env: active,
      connection_id: conn.connectionId, last_error: null,
      ...(status === "published" && !(row?.published_at && stored.code === r.code) ? { published_at: nowIso } : {}),
    }, nowIso);
    const notes = [...draft.warnings, ...photos.warnings, ...r.warnings];
    await log(admin, env, d.organization_id, "development_publish", true, `ansamblu ${r.unchanged ? "neschimbat" : "trimis"}${r.adopted ? ", preluat după duplicate_listing" : ""}${r.photosSent ? ", poze trimise" : ""}${notes.length ? `; ${notes.join(" · ")}` : ""}`, { httpStatus: r.httpStatus, externalId: r.code });
    // HC2: ansamblul a primit cod prima oară sau codul s-a schimbat → unitățile lui deja publicate se leagă singure.
    if (r.code && r.code !== stored.code) {
      const actorId = (d.assigned_to as string | null | undefined) ?? (d.created_by as string | null | undefined) ?? null;
      try {
        if (!actorId) throw new Error("ansamblul nu are responsabil sau autor");
        const queued = await (deps.enqueueUnits ?? ((input) => enqueueHouseraUnitLinks(admin, env, input)))({ organizationId: d.organization_id, developmentId: d.id, actorId });
        if (queued) await log(admin, env, d.organization_id, "development_units_link", true, `${queued} unități puse în coada de actualizare pentru legarea de ansamblu`, { externalId: r.code });
      } catch (linkError) {
        await log(admin, env, d.organization_id, "development_units_link", false, `Unitățile nu au putut fi puse în coada de actualizare: ${linkError instanceof Error ? linkError.message : "eroare necunoscută"}`, { externalId: r.code });
      }
    }
    return { ok: true, action: "sent", message: null };
  } catch (e) {
    const message = houseraComplexErrorMessage(e);
    await log(admin, env, d.organization_id, "development_publish", false, message, { httpStatus: e instanceof HouseraError ? e.status : null, externalId: stored.code });
    return fail(message, houseraComplexRetryable(e) ? {} : { payload_hash: hash }, "failed");
  }
}

/** Retrage ansamblul cu operația de retragere a adaptorului Housera (pauză sau ștergere din moderare). */
export async function withdrawHouseraDevelopment(developmentId: string, deps: HouseraComplexDeps = {}): Promise<HouseraComplexOutcome> {
  const admin = await adminOf(deps);
  const env = envOf(deps);
  const active = houseraEnv(env);
  const nowIso = (deps.now?.() ?? new Date()).toISOString();
  const row = await readPublication(admin, developmentId);
  if (!row) return { ok: true, action: "skipped", message: null };
  const d = { id: row.development_id, organization_id: row.organization_id };
  const stored = storedOf(row, active);
  if (!stored.code) {
    await savePublication(admin, row, d, { status: "withdrawn", last_error: null, payload_hash: null }, nowIso);
    return { ok: true, action: "withdrawn", message: null };
  }
  try {
    const conn = await (deps.connection ?? ((org: string) => defaultConnection(admin, org, env)))(row.organization_id);
    if (!conn.key) throw new HouseraError("refused", HOUSERA_COMPLEX_NO_KEY, null, "housera_no_key");
    if (!conn.allowLive) throw new HouseraError("refused", "Trimiterile reale către Housera sunt oprite pentru agenție; ansamblul nu a fost retras.", null, "dry_run");
    const client = (deps.client ?? ((key: string, org: string) => createHouseraClient({
      key, baseUrl: houseraBaseUrl(env),
      onUnauthorized: async () => (await import("./store.server")).markHouseraReconnect(org),
    })))(conn.key, row.organization_id);
    const ref = houseraComplexRef(row.development_id);
    const r = await withdrawHousera({
      stored: [{ transaction: "sale", reference: ref, id: stored.code, url: stored.url ?? "", ...(stored.etag ? { etag: stored.etag } : {}), env: active }],
      reason: null, client,
    });
    const left = r.offers[0];
    await savePublication(admin, row, d, left
      ? { status: "withdrawn", etag: left.etag ?? stored.etag, last_error: null, payload_hash: null }
      : { status: "withdrawn", external_uuid: null, etag: null, photos_hash: null, public_url: null, last_error: null, payload_hash: null }, nowIso);
    await log(admin, env, row.organization_id, "development_withdraw", true, r.writes ? "ansamblu retras" : "ansamblul era deja retras", { externalId: stored.code });
    return { ok: true, action: "withdrawn", message: null };
  } catch (e) {
    const message = e instanceof HouseraError ? e.message : "Ansamblul nu a putut fi retras de pe Housera.";
    await savePublication(admin, row, d, { last_error: message }, nowIso);
    await log(admin, env, row.organization_id, "development_withdraw", false, message, { httpStatus: e instanceof HouseraError ? e.status : null, externalId: stored.code });
    return { ok: false, action: "failed", message };
  }
}

/** Bifa/debifa Housera a ansamblului, din operația de portaluri a ansamblului. Nu atinge unitățile. */
export async function applyHouseraDevelopmentSelection(developmentId: string, enabled: boolean, deps: HouseraComplexDeps = {}): Promise<HouseraComplexOutcome> {
  try {
    return enabled ? await publishHouseraDevelopment(developmentId, { force: true }, deps) : await withdrawHouseraDevelopment(developmentId, deps);
  } catch (e) {
    return { ok: false, action: "failed", message: e instanceof Error ? e.message : "Operația Housera a ansamblului nu a putut fi finalizată." };
  }
}

/** Recitește (doar GET) starea unui ansamblu aflat în moderare: Housera îl aprobă sau îl respinge fără altă cerere. */
async function refreshPending(admin: Admin, row: HouseraComplexPublication, client: HouseraClientLike, nowIso: string): Promise<void> {
  if (!row.external_uuid) return;
  const r = await client.requestMeta<{ data?: Record<string, unknown> } | null>(`account/listings/${encodeURIComponent(row.external_uuid)}`);
  const data = r.data?.data ?? {};
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  const status = houseraComplexStatus(text(data["status"]));
  if (!status) return;
  const url = text(data["url"]);
  const moderation = data["moderation"] && typeof data["moderation"] === "object" ? data["moderation"] as Record<string, unknown> : {};
  const reason = text(moderation["reason"]) ?? text(moderation["rejection_reason"]);
  await admin.from("development_portal_publications").update({
    status, etag: text(data["etag"]) ?? text(r.headers.get("ETag")) ?? row.etag,
    ...(url?.startsWith("https://") ? { public_url: url } : {}),
    ...(status === "published" && !row.published_at ? { published_at: nowIso } : {}),
    ...(status === "rejected" && !row.last_error ? { last_error: `Housera a respins ansamblul${reason ? `: ${reason}` : ""}.` } : {}),
    ...(status === "published" ? { last_error: null } : {}),
  }).eq("id", row.id);
}

/**
 * Coada ansamblurilor: câteva ansambluri bifate pe Housera pe rulare, cele verificate cel mai demult întâi.
 * Trimite doar când conținutul sau pozele s-au schimbat; un ansamblu inactiv sau șters se retrage.
 */
export async function sweepHouseraDevelopments(deps: HouseraComplexDeps = {}): Promise<{ checked: number; sent: number; withdrawn: number }> {
  const out = { checked: 0, sent: 0, withdrawn: 0 };
  const env = envOf(deps);
  if (!houseraConfigured(env)) return out;
  const admin = await adminOf(deps);
  const active = houseraEnv(env);
  const now = deps.now?.() ?? new Date();
  const before = new Date(now.getTime() - HOUSERA_COMPLEX_SWEEP_MINUTES * 60_000).toISOString();
  const { data: rows } = await admin.from("development_portal_publications").select(COLS)
    .eq("portal", HOUSERA_COMPLEX_PORTAL).neq("status", "withdrawn").lt("updated_at", before).order("updated_at", { ascending: true }).limit(HOUSERA_COMPLEX_SWEEP_LIMIT);
  for (const row of (rows ?? []) as HouseraComplexPublication[]) {
    out.checked++;
    try {
      const [{ data: choice }, { data: d }] = await Promise.all([
        admin.from("development_portal_selections").select("enabled").eq("development_id", row.development_id).eq("portal_key", HOUSERA_COMPLEX_PORTAL).maybeSingle(),
        admin.from("developments").select("id, status, deleted_at").eq("id", row.development_id).maybeSingle(),
      ]);
      const live = !!d && !d.deleted_at && d.status === "active";
      if (!choice?.enabled || !live) {
        // Debifat pe altă cale sau ansamblu inactiv/șters: nu rămâne pe Housera.
        if (row.external_uuid && row.portal_env === active) { if ((await withdrawHouseraDevelopment(row.development_id, deps)).ok) out.withdrawn++; }
        else await savePublication(admin, row, { id: row.development_id, organization_id: row.organization_id }, { status: "withdrawn" }, now.toISOString());
        continue;
      }
      const r = await publishHouseraDevelopment(row.development_id, {}, deps);
      if (r.action === "sent") out.sent++;
      else if (r.action === "unchanged" && row.status === "pending" && row.external_uuid && row.portal_env === active) {
        const conn = await (deps.connection ?? ((org: string) => defaultConnection(admin, org, env)))(row.organization_id);
        if (conn.key && conn.allowLive) {
          const client = (deps.client ?? ((key: string, org: string) => createHouseraClient({ key, baseUrl: houseraBaseUrl(env), onUnauthorized: async () => (await import("./store.server")).markHouseraReconnect(org) })))(conn.key, row.organization_id);
          await refreshPending(admin, row, client, now.toISOString());
        }
      }
    } catch (e) {
      console.warn("[housera complex] verificarea ansamblului a eșuat", row.development_id, e instanceof Error ? e.message : "eroare");
      await Promise.resolve(admin.from("development_portal_publications").update({ updated_at: now.toISOString() }).eq("id", row.id)).then(() => undefined, () => undefined);
    }
  }
  // Bifat, dar încă fără nicio stare salvată (operația de bifare nu a apucat să trimită ansamblul).
  const { data: chosen } = await admin.from("development_portal_selections").select("development_id").eq("portal_key", HOUSERA_COMPLEX_PORTAL).eq("enabled", true).limit(200);
  const ids = ((chosen ?? []) as Array<{ development_id: string }>).map((c) => c.development_id);
  if (ids.length) {
    const { data: have } = await admin.from("development_portal_publications").select("development_id").eq("portal", HOUSERA_COMPLEX_PORTAL).in("development_id", ids);
    const known = new Set(((have ?? []) as Array<{ development_id: string }>).map((h) => h.development_id));
    for (const id of ids.filter((x) => !known.has(x)).slice(0, HOUSERA_COMPLEX_SWEEP_LIMIT)) {
      out.checked++;
      const r = await applyHouseraDevelopmentSelection(id, true, deps);
      if (r.action === "sent") out.sent++;
    }
  }
  return out;
}

/**
 * Un eveniment Housera despre un anunț necunoscut în `portal_listings`: dacă e ansamblul nostru
 * (referința `dev-<id>` sau codul salvat), starea lui se aplică aici. Întoarce agenția sau `null`.
 */
export async function applyHouseraDevelopmentEvent(admin: Admin, orgId: string | null, effect: Extract<HouseraEffect, { kind: "listing" }>, nowIso: string, env: HouseraEnv): Promise<string | null> {
  const developmentId = houseraComplexDevelopmentId(effect.externalRef);
  if (!developmentId && !effect.code) return null;
  let q = admin.from("development_portal_publications").select(COLS).eq("portal", HOUSERA_COMPLEX_PORTAL);
  q = developmentId ? q.eq("development_id", developmentId) : q.eq("external_uuid", effect.code);
  if (orgId) q = q.eq("organization_id", orgId);
  const { data } = await q.limit(1).maybeSingle();
  const row = data as HouseraComplexPublication | null;
  if (!row || row.portal_env !== env) return null;
  if (effect.code && row.external_uuid && row.external_uuid !== effect.code) return null;
  const status = effect.remove ? "withdrawn" : houseraComplexStatus(effect.offerStatus);
  const patch: Record<string, unknown> = { last_event_at: nowIso };
  if (status) patch["status"] = status;
  if (effect.etag) patch["etag"] = effect.etag;
  if (effect.url?.startsWith("https://")) patch["public_url"] = effect.url;
  if (effect.lastError !== undefined) patch["last_error"] = effect.lastError ? effect.lastError.replace("a respins anunțul", "a respins ansamblul") : null;
  if (status === "published" && !row.published_at) patch["published_at"] = nowIso;
  if (effect.remove) Object.assign(patch, { external_uuid: null, etag: null, photos_hash: null, public_url: null, payload_hash: null });
  else if (effect.code && !row.external_uuid) patch["external_uuid"] = effect.code;
  const { error } = await admin.from("development_portal_publications").update(patch).eq("id", row.id);
  if (error) throw new Error("Ansamblul Housera nu a putut fi actualizat.");
  return row.organization_id;
}
