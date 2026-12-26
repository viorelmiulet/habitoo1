import { changedRevisions, staticContentRevisions, type ContentRevision } from "./indexnow";

/** The IndexNow key is public by protocol, but it is never logged: only counts and status codes are. */
/** `send` is an injected HTTP transport for tests; without it every request leaves from the database (`seo_indexnow_post`). */
type Deps = { key?: string; db?: any; send?: typeof fetch; now?: () => Date; sleep?: (ms: number) => Promise<void>; staticRevisions?: ContentRevision[] };

/** The protocol shares every submission with all participating engines, so one fallback endpoint is enough. */
export const INDEXNOW_ENDPOINTS = ["https://api.indexnow.org/indexnow", "https://www.bing.com/indexnow"] as const;
export const OFFER_INDEXNOW_BATCH = 200;
export const OFFER_INDEXNOW_ROUNDS = 2;
const HOUR = 3_600_000;
/** The claim holds the lock for 30 s; each attempt renews it so a whole run stays covered. */
export const INDEXNOW_LOCK_MS = 30_000;
export const INDEXNOW_POLL_MS = 1000;
export const INDEXNOW_POLL_ROUNDS = 12;
const accepted = (status: number | null) => status === 200 || status === 202;
const retryable = (status: number | null) => status === null || status === 429 || status >= 500;
const REJECTED = new Set([400, 403, 422]);

/** Pause after a 429 from both endpoints: `Retry-After` (seconds or a date) kept between one hour and 24 hours, six hours without it. */
export function rateLimitPauseMs(retryAfter: string | null, now: Date): number {
  const value = retryAfter?.trim();
  if (!value) return 6 * HOUR;
  const seconds = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now.getTime();
  return Number.isFinite(seconds) ? Math.min(Math.max(seconds, HOUR), 24 * HOUR) : 6 * HOUR;
}

type Delivery = { ok: boolean; status: number | null; pauseMs: number | null };
type Attempt = { status: number | null; retryAfter: string | null };
const NO_RESPONSE: Attempt = { status: null, retryAfter: null };
const clock = (deps: Deps) => (deps.now ?? (() => new Date()))();

/**
 * One request through the database: the app hosting's shared egress IP is rate-limited by IndexNow, the database's is not.
 * Queues the request, then reads its response once a second; no response in time counts as a network error.
 */
async function databaseAttempt(db: any, endpoint: string, payload: Record<string, unknown>, deps: Deps): Promise<Attempt> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  try {
    const { data: id, error } = await db.rpc("seo_indexnow_post", { _endpoint: endpoint, _body: payload });
    if (error || id === null || id === undefined) return NO_RESPONSE;
    for (let round = 0; round < INDEXNOW_POLL_ROUNDS; round++) {
      await sleep(INDEXNOW_POLL_MS);
      const { data, error: readError } = await db.rpc("seo_indexnow_response", { _id: id });
      const row = (Array.isArray(data) ? data[0] : data) as { arrived?: boolean; status?: number | null; retry_after?: string | null } | null | undefined;
      if (!readError && row?.arrived) return { status: row.status ?? null, retryAfter: row.retry_after ?? null };
    }
  } catch {
    return NO_RESPONSE;
  }
  return NO_RESPONSE;
}

/**
 * The only place that sends to IndexNow. One attempt at the main endpoint; on 429, 5xx or a network error one more at the fallback, same body.
 * A 429 from both, or a rejected key/URL (400, 403, 422), returns a pause the caller keeps on the shared lock.
 */
async function deliver(db: any, urls: string[], key: string, deps: Deps): Promise<Delivery> {
  const payload = { host: "www.habitoo.ro", key, keyLocation: `https://www.habitoo.ro/${key}.txt`, urlList: urls };
  const body = JSON.stringify(payload);
  const send = deps.send;
  const attempt = async (endpoint: string): Promise<Attempt> => {
    try {
      await db.from("seo_indexnow_lock").update({ held_until: new Date(clock(deps).getTime() + INDEXNOW_LOCK_MS).toISOString() }).eq("id", true);
    } catch {
      console.warn("[indexnow] lock renewal failed");
    }
    if (!send) return databaseAttempt(db, endpoint, payload, deps);
    try {
      const response = await send(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000), body });
      return { status: response.status, retryAfter: response.headers.get("Retry-After") };
    } catch {
      return NO_RESPONSE;
    }
  };
  let result = await attempt(INDEXNOW_ENDPOINTS[0]);
  const fellBack = retryable(result.status);
  if (fellBack) result = await attempt(INDEXNOW_ENDPOINTS[1]);
  const { status } = result;
  if (accepted(status)) return { ok: true, status, pauseMs: null };
  if (status !== null && REJECTED.has(status)) {
    console.warn(`[indexnow] submission rejected, status ${status}; paused 24h`);
    return { ok: false, status, pauseMs: 24 * HOUR };
  }
  if (fellBack && status === 429) return { ok: false, status, pauseMs: rateLimitPauseMs(result.retryAfter, clock(deps)) };
  return { ok: false, status, pauseMs: null };
}

/** Sends the static revisions not yet acknowledged; null when there was nothing to send or the receipts could not be read. */
async function sendRevisions(db: any, key: string, current: ContentRevision[], deps: Deps): Promise<(Delivery & { count: number }) | null> {
  if (!current.length) return null;
  const { data, error } = await db.from("seo_indexnow_receipts").select("url,revision").in("url", current.map(item => item.url));
  if (error) { console.warn("[indexnow] receipts read failed"); return null; }
  const changed = changedRevisions(current, data ?? []);
  if (!changed.length) return null;
  const delivery = await deliver(db, changed.map(item => item.url), key, deps);
  console.info(`[indexnow] sent ${changed.length} URL(s), status ${delivery.status}`);
  if (delivery.ok) await db.from("seo_indexnow_receipts").upsert(changed.map((item: ContentRevision) => ({ ...item, sent_at: (deps.now ?? (() => new Date()))().toISOString() })));
  return { ...delivery, count: delivery.ok ? changed.length : 0 };
}

/** Frees the shared lock, or keeps it held until the pause ends so later runs leave without any external request. */
async function releaseLock(db: any, deps: Deps, pauseMs: number | null): Promise<string | null> {
  const now = (deps.now ?? (() => new Date()))();
  const until = new Date(now.getTime() + (pauseMs ?? 0)).toISOString();
  await db.from("seo_indexnow_lock").update({ held_until: until }).eq("id", true);
  return pauseMs ? until : null;
}

export async function notifyIndexNow(current: ContentRevision[], deps: Deps = {}): Promise<void> {
  const key = deps.key ?? process.env["INDEXNOW_KEY"];
  if (!key) return;
  const supabaseAdmin = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const { data: claimed, error: claimError } = await supabaseAdmin.rpc("seo_indexnow_claim");
  if (claimError) console.warn("[indexnow] lock claim failed");
  if (claimError || !claimed) return;
  let pauseMs: number | null = null;
  try {
    pauseMs = (await sendRevisions(supabaseAdmin, key, current, deps))?.pauseMs ?? null;
  } catch {
    console.warn("[indexnow] notification failed");
  } finally {
    await releaseLock(supabaseAdmin, deps, pauseMs);
  }
}

export type OfferIndexNowResult = { sent: number; staticSent: number; status: number | null; pausedUntil?: string };
/** While the lock is held far beyond a normal run (30 s claim), the job is paused: report until when. */
async function pausedUntil(db: any, deps: Deps): Promise<string | undefined> {
  try {
    const { data } = await db.from("seo_indexnow_lock").select("held_until").eq("id", true).maybeSingle();
    const until = data?.held_until ? new Date(data.held_until) : null;
    return until && until.getTime() - (deps.now ?? (() => new Date()))().getTime() > 60_000 ? until.toISOString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Cron run: pending static pages first, then queued offer URLs in batches. Rows leave the queue only after 200/202;
 * failures keep them queued and never touch publishing.
 */
export async function flushOfferIndexNow(deps: Deps = {}): Promise<OfferIndexNowResult> {
  const key = deps.key ?? process.env["INDEXNOW_KEY"];
  if (!key) return { sent: 0, staticSent: 0, status: null };
  const db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const { data: claimed, error: claimError } = await db.rpc("seo_indexnow_claim");
  if (claimError || !claimed) {
    const until = claimError ? undefined : await pausedUntil(db, deps);
    return { sent: 0, staticSent: 0, status: null, ...(until ? { pausedUntil: until } : {}) };
  }
  let sent = 0; let staticSent = 0; let status: number | null = null; let pauseMs: number | null = null; let stop = false;
  try {
    const pages = await sendRevisions(db, key, deps.staticRevisions ?? staticContentRevisions(), deps);
    if (pages) { status = pages.status; staticSent = pages.count; pauseMs = pages.pauseMs; stop = !pages.ok; }
    for (let round = 0; round < OFFER_INDEXNOW_ROUNDS && !stop; round++) {
      const { data, error } = await db.from("seo_indexnow_offer_queue").select("url,enqueued_at").order("enqueued_at").limit(OFFER_INDEXNOW_BATCH);
      if (error) { console.warn("[indexnow] offer queue read failed"); break; }
      const rows = (data ?? []) as { url: string; enqueued_at: string }[];
      const urls = rows.map(r => r.url).filter(u => u.startsWith("https://www.habitoo.ro/oferta/") || u.startsWith("https://www.habitoo.ro/agentii/"));
      if (!urls.length) break;
      const delivery = await deliver(db, urls, key, deps);
      status = delivery.status;
      if (!delivery.ok) { pauseMs = delivery.pauseMs; break; }
      // Delete only rows not re-enqueued meanwhile.
      for (const r of rows) await db.from("seo_indexnow_offer_queue").delete().eq("url", r.url).eq("enqueued_at", r.enqueued_at);
      sent += urls.length;
      if (rows.length < OFFER_INDEXNOW_BATCH) break;
    }
    console.info(`[indexnow] static sent ${staticSent}, offers sent ${sent}, status ${status}`);
  } catch {
    console.warn("[indexnow] offer notification failed");
  }
  let until: string | null = null;
  try { until = await releaseLock(db, deps, pauseMs); } catch { console.warn("[indexnow] lock release failed"); }
  return { sent, staticSent, status, ...(until ? { pausedUntil: until } : {}) };
}
