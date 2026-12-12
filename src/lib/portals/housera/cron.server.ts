import { readPortalRows } from "../paginated-read.server";
/** Cronurile Housera: recuperarea evenimentelor, recitirea ciornelor (doar GET) și retrimiterea la moderare după un loc eliberat (15 min), plus disponibilitatea (zilnic). */
import { houseraBaseUrl, houseraConfigured, houseraEnv, splitHouseraOffers } from "./config";
import { houseraConnectionUsable, reconcileHouseraEnvironment } from "./environment";
import { createHouseraClient, HouseraError } from "./client.server";
import { HOUSERA_QUEUE_ROOM_KEY, houseraAdmin, ingestPulledHouseraEvent, retryHouseraEvents } from "./events.server";
import { resubmitHouseraDrafts, type HouseraResubmit } from "./resubmit.server";
import type { HouseraMapResult } from "./mapper";
import { applyHouseraOfferRead, houseraWaitingFor, pickHouseraDrafts, pullHouseraEvents, runHouseraAvailability, type HouseraAccountListing, type HouseraOfferRead } from "./sync";
import type { HouseraEnv } from "./config";
import { houseraListingStatus } from "./events";
import { parsePortalOffers } from "../imobiliare/offer-links";
import type { HouseraClientLike } from "./publish";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;
type Conn = { id: string; organization_id: string; portal_credentials_encrypted: string | null; settings: Record<string, unknown> | null };

/** Doar conexiunile din mediul activ (`HOUSERA_ENV`), fără reconectare cerută. */
export async function connections(admin: Admin, env = houseraEnv(process.env)): Promise<Conn[]> {
  const { data } = await admin.from("portal_connections").select("id, organization_id, portal_credentials_encrypted, settings")
    .eq("portal", "housera").eq("status", "connected").not("portal_credentials_encrypted", "is", null);
  return ((data ?? []) as Conn[]).filter((c) => houseraConnectionUsable(c.settings, env));
}

async function clientFor(c: Conn) {
  const { decryptPortalCredential } = await import("../crypto.server");
  const key = decryptPortalCredential(c.portal_credentials_encrypted!);
  if (!key) throw new Error("Cheia Housera a agenției nu poate fi citită.");
  return createHouseraClient({
    key, baseUrl: houseraBaseUrl(process.env),
    onUnauthorized: async () => (await import("./store.server")).markHouseraReconnect(c.organization_id),
  });
}

async function log(admin: Admin, orgId: string, operation: string, success: boolean, msg: string | null, extra: { httpStatus?: number | null; externalId?: string | null; response?: unknown; ms?: number } = {}) {
  await admin.from("portal_operation_logs").insert({
    organization_id: orgId, portal: "housera", operation, success,
    error_message: success ? null : msg, http_status: extra.httpStatus ?? null, external_id: extra.externalId ?? null,
    portal_response: extra.response ?? (success && msg ? { note: msg } : null), duration_ms: extra.ms ?? null,
    environment: process.env["HOUSERA_ENV"] === "production" ? "production" : "staging",
  }).then(() => undefined, () => undefined);
}

const text = (v: unknown) => (typeof v === "string" && v ? v : null);

export type HouseraDraftRecheck = { read: number; changed: number; failed: number; aborted?: string };

/**
 * Recitește (doar `GET account/listings/{code}`) ciornele mediului activ cărora
 * Habitoo le-a trimis poze: Housera le mută singură în moderare, fără eveniment.
 * O eroare la o ofertă nu le oprește pe celelalte; doar cheia respinsă sau limita
 * de cereri opresc restul rulării pentru agenție.
 */
export async function recheckHouseraDrafts(admin: Admin, organizationId: string, client: HouseraClientLike, env: HouseraEnv, nowIso: string): Promise<HouseraDraftRecheck> {
  const res: HouseraDraftRecheck = { read: 0, changed: 0, failed: 0 };
  const { data: rows } = await readPortalRows(() => admin.from("portal_listings").select("id, property_id, status, portal_offers")
    .eq("organization_id", organizationId).eq("portal", "housera").contains("portal_offers", JSON.stringify([{ status: "draft" }])));
  const candidates = pickHouseraDrafts(((rows ?? []) as Row[]).flatMap((row) =>
    splitHouseraOffers(parsePortalOffers(row.portal_offers), env).active
      .filter((o) => o.status === "draft" && !!o.photos_hash)
      .map((o) => ({ rowId: row.id, code: o.id, checkedAt: o.draft_checked_at ?? null }))));
  for (const cand of candidates) {
    let read: HouseraOfferRead | null = null;
    try {
      const r = await client.requestMeta<{ data?: Record<string, unknown> } | null>(`account/listings/${encodeURIComponent(cand.code)}`);
      const d = r.data?.data ?? {};
      read = { status: text(d["status"]), etag: text(d["etag"]) ?? text(r.headers.get("ETag")), waitingFor: houseraWaitingFor(d["moderation"]) };
      res.read++;
    } catch (e) {
      res.failed++;
      if (e instanceof HouseraError && (e.kind === "unauthorized" || e.kind === "rate_limited")) { res.aborted = e.message; break; }
    }
    try {
      // Rândul se recitește înainte de scriere: o publicare între timp nu este suprascrisă.
      const { data: fresh } = await admin.from("portal_listings").select("id, status, portal_offers").eq("id", cand.rowId).maybeSingle();
      if (!fresh) continue;
      const offers = parsePortalOffers(fresh.portal_offers);
      const o = splitHouseraOffers(offers, env).active.find((x) => x.id === cand.code);
      if (!o) continue;
      const changed = read ? applyHouseraOfferRead(o, read) : false;
      if (o.status === "draft") o.draft_checked_at = nowIso; else delete o.draft_checked_at;
      await admin.from("portal_listings").update(changed
        ? { portal_offers: offers, status: houseraListingStatus(offers, fresh.status as string), last_sync_at: nowIso }
        : { portal_offers: offers }).eq("id", fresh.id);
      if (changed) res.changed++;
    } catch {
      if (read) { res.read--; res.failed++; }
    }
  }
  return res;
}

export async function runHouseraEventsCron(deps: HouseraCronDeps = {}) {
  const admin = deps.admin ?? (await houseraAdmin());
  const clientForConn = deps.clientFor ?? clientFor;
  const retried = deps.admin ? { attempted: 0, succeeded: 0 } : await retryHouseraEvents(admin);
  if (!houseraConfigured(process.env)) return { ok: true, skipped: "not_configured", retried };
  const env = houseraEnv(process.env);
  await reconcileHouseraEnvironment(admin, env);
  const out: Array<{ organizationId: string; fetched: number; fresh: number; error?: string; drafts?: HouseraDraftRecheck; resubmit?: HouseraResubmit }> = [];
  for (const c of await connections(admin)) {
    const started = Date.now();
    const cursor = typeof c.settings?.["housera_events_cursor"] === "string" ? (c.settings["housera_events_cursor"] as string) : null;
    let saved = cursor;
    try {
      const client = await clientForConn(c);
      const r = await pullHouseraEvents({
        client, cursor,
        handle: async (e) => { const fresh = await ingestPulledHouseraEvent(admin, c.organization_id, e); saved = e.id; return fresh; },
      });
      saved = r.cursor;
      const { drainHouseraReplies } = await import("./replies.server");
      await drainHouseraReplies(admin, c.organization_id, client).catch(() => 0);
      const { syncHouseraLeadStatuses } = await import("./lead-status.server");
      await syncHouseraLeadStatuses(admin, c.organization_id, client).catch(() => null);
      out.push({ organizationId: c.organization_id, fetched: r.fetched, fresh: r.fresh });
      await log(admin, c.organization_id, "sync_events", true, `evenimente: ${r.fetched}, noi: ${r.fresh}, duplicate: ${r.duplicates}`, { ms: Date.now() - started });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "eroare";
      out.push({ organizationId: c.organization_id, fetched: 0, fresh: 0, error: msg });
      await log(admin, c.organization_id, "sync_events", false, msg, { ms: Date.now() - started });
    }
    // Ciornele cu poze trimise: separat de evenimente, ca niciuna să nu o oprească pe cealaltă.
    const draftsStarted = Date.now();
    try {
      const d = await recheckHouseraDrafts(admin, c.organization_id, await clientForConn(c), env, new Date().toISOString());
      const last = out[out.length - 1];
      if (last) last.drafts = d;
      await log(admin, c.organization_id, "sync_drafts", !d.aborted, `ciorne recitite: ${d.read}, schimbate: ${d.changed}, erori: ${d.failed}${d.aborted ? `; oprit: ${d.aborted}` : ""}`, { ms: Date.now() - draftsStarted });
    } catch (e) {
      await log(admin, c.organization_id, "sync_drafts", false, e instanceof Error ? e.message : "eroare", { ms: Date.now() - draftsStarted });
    }
    // Loc eliberat în coada de moderare: ciornele cu `queue_room` se retrimit (PATCH doar cu titlu și descriere).
    let clearMark: string | null = null;
    const resubmitStarted = Date.now();
    try {
      const { data: marked } = await admin.from("portal_connections").select("settings").eq("id", c.id).maybeSingle();
      const mark = (marked?.settings as Record<string, unknown> | null)?.[HOUSERA_QUEUE_ROOM_KEY];
      if (typeof mark === "string" && mark) {
        const mapping = deps.mapping ?? (async (org: string, propertyId: string) => (await import("./listing.server")).loadHouseraMapping(org, propertyId, null));
        const r = await resubmitHouseraDrafts(admin, c.organization_id, await clientForConn(c), env, new Date().toISOString(), mapping);
        const last = out[out.length - 1];
        if (last) last.resubmit = r;
        if (!r.keepMark) clearMark = mark;
        await log(admin, c.organization_id, "resubmit_moderation", !r.aborted, `ciorne retrimise la moderare: ${r.sent}, intrate în moderare: ${r.moved}, refuzate: ${r.refused}, erori trecătoare: ${r.failed}, sărite: ${r.skipped}${r.queueFull ? "; coada de moderare este încă plină" : ""}${r.aborted ? `; oprit: ${r.aborted}` : ""}`, { ms: Date.now() - resubmitStarted });
      }
    } catch (e) {
      await log(admin, c.organization_id, "resubmit_moderation", false, e instanceof Error ? e.message : "eroare", { ms: Date.now() - resubmitStarted });
    }
    if (saved !== cursor || clearMark) {
      const { data: fresh } = await admin.from("portal_connections").select("settings").eq("id", c.id).maybeSingle();
      const next: Record<string, unknown> = { ...((fresh?.settings as Record<string, unknown>) ?? {}) };
      if (saved !== cursor) next["housera_events_cursor"] = saved;
      // Un loc eliberat în timpul rulării (marcaj nou) rămâne pentru rularea următoare.
      if (clearMark && next[HOUSERA_QUEUE_ROOM_KEY] === clearMark) delete next[HOUSERA_QUEUE_ROOM_KEY];
      await admin.from("portal_connections").update({ settings: next }).eq("id", c.id);
    }
  }
  return { ok: true, retried, agencies: out };
}

type Row = { id: string; property_id: string; status: string; portal_offers: unknown };

/** Doar pentru teste: admin și client injectate. */
export type HouseraCronDeps = { admin?: Admin; clientFor?: (c: Conn) => Promise<HouseraClientLike>; mapping?: (organizationId: string, propertyId: string) => Promise<HouseraMapResult> };

export async function runHouseraAvailabilityCron(nowMs = Date.now(), deps: HouseraCronDeps = {}) {
  if (!houseraConfigured(process.env)) return { ok: true, skipped: "not_configured" };
  const admin = deps.admin ?? (await houseraAdmin());
  const clientForConn = deps.clientFor ?? clientFor;
  const out: Array<Record<string, unknown>> = [];
  const env = houseraEnv(process.env);
  await reconcileHouseraEnvironment(admin, env);
  for (const c of await connections(admin, env)) {
    const org = c.organization_id;
    const [{ data: rows }, { data: pubs }] = await Promise.all([
      readPortalRows(() => admin.from("portal_listings").select("id, property_id, status, portal_offers").eq("organization_id", org).eq("portal", "housera")),
      readPortalRows(() => admin.from("portal_publications").select("property_id").eq("organization_id", org).eq("portal_key", "housera").eq("enabled", true)),
    ]);
    const listings = (rows ?? []) as Row[];
    const enabled = new Set(((pubs ?? []) as Array<{ property_id: string }>).map((p) => p.property_id));
    const propIds = listings.map((l) => l.property_id);
    // Confirmarea se face doar pentru proprietăți active ȘI publicate în Habitoo.
    const { data: props } = propIds.length
      ? await readPortalRows(() => admin.from("properties").select("id").in("id", propIds).eq("status", "active").eq("publish_status", "published").is("deleted_at", null))
      : { data: [] };
    const publishable = new Set(((props ?? []) as Array<{ id: string }>).map((p) => p.id));
    const byCode = new Map<string, Row>();
    const byRef = new Map<string, Row>();
    for (const l of listings) for (const o of splitHouseraOffers(parsePortalOffers(l.portal_offers), env).active) { byCode.set(o.id, l); byRef.set(o.reference, l); }
    const rowOf = (l: HouseraAccountListing) => byCode.get(l.code) ?? (l.externalRef ? byRef.get(l.externalRef) : undefined);
    try {
      const r = await runHouseraAvailability({
        client: await clientForConn(c), nowMs,
        eligible: (l) => { const row = rowOf(l); return !!row && row.status !== "withdrawn" && enabled.has(row.property_id) && publishable.has(row.property_id); },
        reconcile: async (l) => {
          const row = rowOf(l);
          if (!row) return false;
          const offers = parsePortalOffers(row.portal_offers);
          const mine = splitHouseraOffers(offers, env).active;
          const o = mine.find((x) => x.id === l.code) ?? mine.find((x) => x.reference === l.externalRef);
          if (!o) return false;
          if (!applyHouseraOfferRead(o, { status: l.status, etag: l.etag, waitingFor: l.waitingFor })) return true;
          row.portal_offers = offers;
          row.status = houseraListingStatus(offers, row.status);
          await admin.from("portal_listings").update({ portal_offers: offers, status: row.status, last_sync_at: new Date().toISOString() }).eq("id", row.id);
          return true;
        },
        log: async (e) => {
          const row = byCode.get(e.code);
          await admin.from("portal_operation_logs").insert({
            organization_id: org, portal: "housera", operation: "confirm_availability", success: e.success,
            error_message: e.success ? null : e.note, http_status: e.httpStatus, external_id: e.code,
            property_id: row?.property_id ?? null, portal_response: { note: e.note },
          }).then(() => undefined, () => undefined);
        },
      });
      out.push({ organizationId: org, listed: r.listed, confirmed: r.confirmed.length, skipped: r.skipped.length, failed: r.failed.length });
      await log(admin, org, "sync_availability", true, `anunțuri: ${r.listed}, reconciliate: ${r.reconciled}, confirmate: ${r.confirmed.length}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "eroare";
      out.push({ organizationId: org, error: msg });
      await log(admin, org, "sync_availability", false, msg);
    }
  }
  return { ok: true, agencies: out };
}
