/**
 * GB2 — postarea unei proprietăți pe profilul Google al agenției (Google Business Profile API v4, `localPosts`).
 * Totul pornește numai dintr-o apăsare a utilizatorului; nimic nu se publică, nu se editează și nu se șterge automat.
 * Funcțiile primesc baza, `fetch` și cheile ca dependențe, ca testele să nu atingă Google. Tokenurile nu ies de aici.
 */
import { decryptPortalCredential } from "@/lib/portals/crypto.server";
import { getCrmUrl } from "@/lib/host";
import { canPostForProperty } from "@/lib/meta/post-core";
import { GoogleBusinessError } from "./core";
import { googleBusinessAvailable, googleBusinessSecrets, refreshGoogleAccess, type GoogleBusinessDeps } from "./google-business.server";
import { GOOGLE_BUSINESS_ERRORS, GOOGLE_BUSINESS_EXPIRED } from "./messages";
import {
  GOOGLE_POST_CALL_NO_PHONE,
  GOOGLE_POST_IN_PROGRESS,
  GOOGLE_POST_NOT_PUBLIC,
  GOOGLE_POST_OWN_ONLY,
  googleLocalPostBody,
  googlePostStatus,
  googlePostTextError,
  type GooglePostInput,
  type GooglePostResult,
  type GooglePostStatus,
  type GooglePostView,
  type GooglePostingContext,
} from "./google-post";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const POSTS = "google_business_posts";
const CONNECTIONS = "google_business_connections";
export const GOOGLE_POSTS_API = "https://mybusiness.googleapis.com/v4";
/** O trimitere rămasă fără răspuns (proces întrerupt) nu blochează proprietatea mai mult de atât. */
export const GOOGLE_POST_STALE_MS = 2 * 60 * 1000;

export type GooglePostCaller = {
  userId: string;
  role: "superadmin" | "agency_admin" | "agent" | null;
  property: { id: string; organization_id: string; assigned_to: string | null };
  /** Linkul public al ofertei; null = oferta nu este publică. */
  offerLink: string | null;
};

/** Refuz cu propoziție pentru om; nimic de la Google în afară de motivul unui refuz de conținut. */
export class GooglePostFailure extends Error {
  constructor(message: string, public kind: "refused" | "disabled" | "expired" | "google" = "refused") {
    super(message);
  }
}

type Conn = { status: string; refresh_token_enc: string | null; account_id: string | null; location_id: string | null; location_name: string | null; location_address: string | null; location_phone: string | null };
type PostRow = { id: string; organization_id: string; property_id: string; google_post_name: string | null; status: GooglePostStatus; summary: string; cta: "learn_more" | "call"; image_id: string | null; search_url: string | null; posted_by: string | null; published_at: string | null; created_at?: string | null };

const nowMs = (deps: GoogleBusinessDeps) => deps.now?.() ?? Date.now();
const iso = (deps: GoogleBusinessDeps) => new Date(nowMs(deps)).toISOString();

async function loadConn(db: Db, organizationId: string): Promise<Conn | null> {
  const { data } = await db.from(CONNECTIONS).select("status, refresh_token_enc, account_id, location_id, location_name, location_address, location_phone").eq("organization_id", organizationId).maybeSingle();
  return (data as Conn | null) ?? null;
}
const connected = (c: Conn | null): c is Conn & { account_id: string; location_id: string; refresh_token_enc: string } =>
  !!c && c.status === "connected" && !!c.account_id && !!c.location_id && !!c.refresh_token_enc;

async function loadPost(db: Db, propertyId: string): Promise<PostRow | null> {
  const { data } = await db.from(POSTS).select("*").eq("property_id", propertyId).maybeSingle();
  return (data as PostRow | null) ?? null;
}
const removePost = (db: Db, id: string) => db.from(POSTS).delete().eq("id", id);

async function markExpired(deps: GoogleBusinessDeps, organizationId: string) {
  await deps.db.from(CONNECTIONS).update({ status: "expired", refresh_token_enc: null, updated_at: iso(deps) }).eq("organization_id", organizationId);
}

/** Token de acces proaspăt; un acces retras marchează conexiunea „expirată” și șterge tokenul. */
async function accessToken(deps: GoogleBusinessDeps, organizationId: string, conn: Conn): Promise<string> {
  const secrets = googleBusinessSecrets(deps.env);
  if (!secrets) throw new GooglePostFailure(GOOGLE_BUSINESS_ERRORS.disabled, "disabled");
  try {
    const refresh = decryptPortalCredential(conn.refresh_token_enc);
    if (!refresh) throw new GoogleBusinessError("expired");
    return await refreshGoogleAccess(deps, secrets, refresh);
  } catch (e) {
    if (e instanceof GoogleBusinessError && e.code === "expired") {
      await markExpired(deps, organizationId);
      throw new GooglePostFailure(GOOGLE_BUSINESS_EXPIRED, "expired");
    }
    throw new GooglePostFailure(UNREACHABLE, "google");
  }
}

const UNREACHABLE = "Google nu a răspuns. Încearcă din nou.";
type Reply = { status: number; body: { name?: string; state?: string; searchUrl?: string; error?: { message?: string } } };

async function call(deps: GoogleBusinessDeps, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, token: string, body?: unknown): Promise<Reply> {
  try {
    const res = await deps.fetch(url, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const parsed = (await res.json().catch(() => ({}))) as Reply["body"] | null;
    return { status: res.status, body: parsed ?? {} };
  } catch {
    return { status: 0, body: {} };
  }
}
const ok = (r: Reply) => r.status >= 200 && r.status < 300;

function failureText(r: Reply): string {
  if (r.status === 400 && r.body.error?.message) return `Google a refuzat postarea: ${r.body.error.message.slice(0, 200)}`;
  if (r.status === 403) return "Google nu permite postarea pe acest profil. Verifică profilul în contul Google al agenției.";
  if (r.status === 429) return "Google a primit prea multe cereri. Încearcă din nou peste câteva minute.";
  return UNREACHABLE;
}

async function audit(deps: GoogleBusinessDeps, caller: GooglePostCaller, action: string, details: Record<string, unknown>) {
  try {
    await deps.db.from("audit_logs").insert({ organization_id: caller.property.organization_id, actor_id: caller.userId, action, entity: "property", entity_id: caller.property.id, new_values: details });
  } catch {
    /* jurnalul nu oprește acțiunea */
  }
}

const view = (row: PostRow, postedByName: string | null): GooglePostView => ({
  status: row.status,
  text: row.summary,
  cta: row.cta,
  imageId: row.image_id,
  searchUrl: row.status === "live" ? row.search_url : null,
  postedAt: row.published_at,
  postedByName,
});

async function nameOf(db: Db, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data } = await db.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  return (data?.full_name as string | null | undefined)?.trim() || null;
}

const allowed = (caller: GooglePostCaller) => canPostForProperty({ role: caller.role, userId: caller.userId, assignedTo: caller.property.assigned_to });
const stale = (deps: GoogleBusinessDeps, row: PostRow) =>
  row.status === "sending" && !row.google_post_name && (!row.created_at || nowMs(deps) - Date.parse(row.created_at) > GOOGLE_POST_STALE_MS);

/**
 * Ce arată cardul din fila „Promovare”. Starea postării se recitește de la Google la fiecare deschidere a filei (fără cron);
 * o postare care nu mai există acolo întoarce cardul la „nepostat”, fără eroare.
 */
export async function googlePostingContext(deps: GoogleBusinessDeps, caller: GooglePostCaller): Promise<GooglePostingContext> {
  const organizationId = caller.property.organization_id;
  if (!(await googleBusinessAvailable(deps, organizationId))) return { available: false };
  const conn = await loadConn(deps.db, organizationId);
  let connection: "connected" | "expired" | "none" = connected(conn) ? "connected" : conn?.status === "expired" ? "expired" : "none";
  let row = await loadPost(deps.db, caller.property.id);
  if (row && stale(deps, row)) {
    await removePost(deps.db, row.id);
    row = null;
  }
  if (row?.google_post_name && connected(conn)) {
    try {
      const reply = await call(deps, "GET", `${GOOGLE_POSTS_API}/${row.google_post_name}`, await accessToken(deps, organizationId, conn));
      if (reply.status === 404) {
        await removePost(deps.db, row.id);
        row = null;
      } else if (reply.status === 401) {
        await markExpired(deps, organizationId);
        connection = "expired";
      } else if (ok(reply)) {
        const patch = { status: googlePostStatus(reply.body.state), search_url: reply.body.searchUrl ?? row.search_url, checked_at: iso(deps), updated_at: iso(deps) };
        await deps.db.from(POSTS).update(patch).eq("id", row.id);
        row = { ...row, ...patch };
      }
      // Orice alt răspuns: rămâne starea știută; cardul nu arată eroare la o simplă recitire.
    } catch (e) {
      if (e instanceof GooglePostFailure && e.kind === "expired") connection = "expired";
    }
  }
  return {
    available: true,
    connection,
    isAdmin: caller.role === "agency_admin",
    canPost: allowed(caller),
    offerLink: caller.offerLink,
    profile: connection === "connected" && conn ? { name: conn.location_name ?? "", address: conn.location_address ?? "", hasPhone: !!conn.location_phone?.trim() } : null,
    post: row ? view(row, await nameOf(deps.db, row.posted_by)) : null,
  };
}

/** Verificările comune: funcția pornită, drept pe proprietate, ofertă publică, profil conectat, text fără telefon, fotografie publicabilă. */
async function prepare(deps: GoogleBusinessDeps, caller: GooglePostCaller, input: GooglePostInput | null, demo: boolean) {
  const organizationId = caller.property.organization_id;
  if (!(await googleBusinessAvailable(deps, organizationId))) throw new GooglePostFailure(GOOGLE_BUSINESS_ERRORS.disabled, "disabled");
  if (!allowed(caller)) throw new GooglePostFailure(GOOGLE_POST_OWN_ONLY);
  if (demo) await deps.assertDemoAllows?.(organizationId);
  let body: ReturnType<typeof googleLocalPostBody> | null = null;
  if (input) {
    if (!caller.offerLink) throw new GooglePostFailure(GOOGLE_POST_NOT_PUBLIC);
    const textError = googlePostTextError(input.text);
    if (textError) throw new GooglePostFailure(textError);
    const { data: image } = await deps.db.from("property_images").select("id").eq("id", input.imageId).eq("property_id", caller.property.id).eq("include_in_publish", true).eq("is_confidential", false).maybeSingle();
    if (!image) throw new GooglePostFailure("Fotografia aleasă nu poate fi publicată. Alege alta.");
    body = googleLocalPostBody({ text: input.text, cta: input.cta, link: caller.offerLink, photoUrl: getCrmUrl(`/api/public/sites/v1/media/${input.imageId}.jpg`) });
  }
  const conn = await loadConn(deps.db, organizationId);
  if (!connected(conn)) throw new GooglePostFailure(conn?.status === "expired" ? GOOGLE_BUSINESS_EXPIRED : GOOGLE_BUSINESS_ERRORS.not_connected, conn?.status === "expired" ? "expired" : "refused");
  if (input?.cta === "call" && !conn.location_phone?.trim()) throw new GooglePostFailure(GOOGLE_POST_CALL_NO_PHONE);
  return { organizationId, conn, body };
}

async function expired(deps: GoogleBusinessDeps, organizationId: string): Promise<never> {
  await markExpired(deps, organizationId);
  throw new GooglePostFailure(GOOGLE_BUSINESS_EXPIRED, "expired");
}

export async function publishGooglePost(deps: GoogleBusinessDeps, caller: GooglePostCaller, input: GooglePostInput): Promise<GooglePostResult> {
  const { organizationId, conn, body } = await prepare(deps, caller, input, true);
  const text = input.text.trim();
  const draft = { organization_id: organizationId, property_id: caller.property.id, account_id: conn.account_id, location_id: conn.location_id, status: "sending", summary: text, cta: input.cta, image_id: input.imageId, posted_by: caller.userId, created_at: iso(deps), updated_at: iso(deps) };
  // Cheia unică pe proprietate oprește apăsarea dublă: a doua cerere nu ajunge la Google.
  let inserted = await deps.db.from(POSTS).insert(draft).select("*").single();
  if (inserted.error?.code === "23505") {
    const existing = await loadPost(deps.db, caller.property.id);
    if (!existing || !stale(deps, existing)) throw new GooglePostFailure(GOOGLE_POST_IN_PROGRESS);
    await removePost(deps.db, existing.id);
    inserted = await deps.db.from(POSTS).insert(draft).select("*").single();
  }
  const row = inserted.data as PostRow | null;
  if (inserted.error || !row?.id) throw new GooglePostFailure("Postarea nu a putut fi înregistrată. Încearcă din nou.");
  let reply: Reply;
  try {
    reply = await call(deps, "POST", `${GOOGLE_POSTS_API}/accounts/${conn.account_id}/locations/${conn.location_id}/localPosts`, await accessToken(deps, organizationId, conn), body);
  } catch (e) {
    await removePost(deps.db, row.id);
    throw e;
  }
  if (!ok(reply) || !reply.body.name) {
    await removePost(deps.db, row.id);
    if (reply.status === 401) await expired(deps, organizationId);
    throw new GooglePostFailure(failureText(reply), "google");
  }
  const patch = { google_post_name: reply.body.name, status: googlePostStatus(reply.body.state), search_url: reply.body.searchUrl ?? null, published_at: iso(deps), checked_at: iso(deps), updated_at: iso(deps) };
  await deps.db.from(POSTS).update(patch).eq("id", row.id);
  await audit(deps, caller, `Postat pe Google (${conn.location_name ?? "profilul agenției"})`, { cta: input.cta, status: patch.status });
  return { ok: true, gone: false, post: view({ ...row, ...patch }, await nameOf(deps.db, caller.userId)) };
}

export async function editGooglePost(deps: GoogleBusinessDeps, caller: GooglePostCaller, input: GooglePostInput): Promise<GooglePostResult> {
  const { organizationId, conn, body } = await prepare(deps, caller, input, true);
  const row = await loadPost(deps.db, caller.property.id);
  if (!row) return { ok: true, gone: true, post: null };
  if (!row.google_post_name) throw new GooglePostFailure(GOOGLE_POST_IN_PROGRESS);
  const reply = await call(deps, "PATCH", `${GOOGLE_POSTS_API}/${row.google_post_name}?updateMask=summary,callToAction,media`, await accessToken(deps, organizationId, conn), body);
  if (reply.status === 404) {
    // Ștearsă direct la Google: cardul revine la „nepostat”, fără eroare.
    await removePost(deps.db, row.id);
    return { ok: true, gone: true, post: null };
  }
  if (reply.status === 401) await expired(deps, organizationId);
  if (!ok(reply)) throw new GooglePostFailure(failureText(reply), "google");
  const patch = { summary: input.text.trim(), cta: input.cta, image_id: input.imageId, status: googlePostStatus(reply.body.state), search_url: reply.body.searchUrl ?? row.search_url, checked_at: iso(deps), updated_at: iso(deps) };
  await deps.db.from(POSTS).update(patch).eq("id", row.id);
  await audit(deps, caller, "Postare Google editată", { cta: input.cta, status: patch.status });
  return { ok: true, gone: false, post: view({ ...row, ...patch }, await nameOf(deps.db, row.posted_by)) };
}

export async function deleteGooglePost(deps: GoogleBusinessDeps, caller: GooglePostCaller): Promise<GooglePostResult> {
  // Ștergerea merge și la agenția demonstrativă: nu trimite nimic nou în afara platformei.
  const organizationId = caller.property.organization_id;
  if (!(await googleBusinessAvailable(deps, organizationId))) throw new GooglePostFailure(GOOGLE_BUSINESS_ERRORS.disabled, "disabled");
  if (!allowed(caller)) throw new GooglePostFailure(GOOGLE_POST_OWN_ONLY);
  const row = await loadPost(deps.db, caller.property.id);
  if (!row) return { ok: true, gone: true, post: null };
  if (row.google_post_name) {
    const conn = await loadConn(deps.db, organizationId);
    if (!connected(conn)) throw new GooglePostFailure(conn?.status === "expired" ? GOOGLE_BUSINESS_EXPIRED : GOOGLE_BUSINESS_ERRORS.not_connected, conn?.status === "expired" ? "expired" : "refused");
    const reply = await call(deps, "DELETE", `${GOOGLE_POSTS_API}/${row.google_post_name}`, await accessToken(deps, organizationId, conn));
    if (reply.status === 401) await expired(deps, organizationId);
    if (!ok(reply) && reply.status !== 404) throw new GooglePostFailure(failureText(reply), "google");
  } else if (!stale(deps, row)) {
    throw new GooglePostFailure(GOOGLE_POST_IN_PROGRESS);
  }
  await removePost(deps.db, row.id);
  await audit(deps, caller, "Postare Google ștearsă", {});
  return { ok: true, gone: false, post: null };
}
