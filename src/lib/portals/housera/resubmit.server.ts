/**
 * HS5e — Retrimiterea la moderare a ciornelor rămase din cauza cozii pline.
 *
 * Rulează doar pentru agențiile marcate „are loc în coadă” (un anunț `pending` a primit
 * `listing.published`, `listing.rejected` sau `listing.withdrawn`). Singura scriere către
 * Housera este `PATCH listings/{code}` cu `title` și `description` din maparea curentă.
 */
import { readPortalRows } from "../paginated-read.server";
import { parsePortalOffers, type PortalOffer } from "../imobiliare/offer-links";
import { HouseraError } from "./client.server";
import { splitHouseraOffers, type HouseraEnv } from "./config";
import { houseraListingStatus } from "./events";
import type { HouseraMapResult } from "./mapper";
import type { HouseraClientLike } from "./publish";
import { HOUSERA_RESUBMIT_MAX_REFUSALS, houseraResubmitWarning } from "./status-view";
import { applyHouseraOfferRead, houseraWaitingFor } from "./sync";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

/** Cel mult atâtea PATCH-uri pe agenție și rulare. */
export const HOUSERA_RESUBMIT_LIMIT = 20;
/** Cel mult atâtea ciorne cercetate pe rulare (cele cu mapare invalidă nu consumă din limita de PATCH-uri). */
const SCAN_LIMIT = 60;
/** Cel mult atâtea rânduri verificate pe rulare (cele mai vechi), ca interogările de eligibilitate să rămână mici. */
const ROW_LIMIT = 200;

export type HouseraResubmit = {
  sent: number; moved: number; refused: number; failed: number; skipped: number;
  /** Housera a răspuns `pending_limit_reached`: oprit până la următorul loc eliberat. */
  queueFull: boolean;
  /** Marcajul agenției rămâne: au rămas ciorne neîncercate sau a fost o eroare trecătoare. */
  keepMark: boolean;
  aborted?: string;
};

type Row = { id: string; property_id: string; status: string; portal_offers: unknown; created_at?: string | null };
type Candidate = { rowId: string; propertyId: string; code: string; reference: string; etag: string | null; createdAt: string };

const text = (v: unknown) => (typeof v === "string" && v ? v : null);

export async function resubmitHouseraDrafts(
  admin: Admin, organizationId: string, client: HouseraClientLike, env: HouseraEnv, nowIso: string,
  mapping: (organizationId: string, propertyId: string) => Promise<HouseraMapResult>,
): Promise<HouseraResubmit> {
  const res: HouseraResubmit = { sent: 0, moved: 0, refused: 0, failed: 0, skipped: 0, queueFull: false, keepMark: false };
  const { data: rows } = await readPortalRows(() => admin.from("portal_listings").select("id, property_id, status, portal_offers, created_at")
    .eq("organization_id", organizationId).eq("portal", "housera").contains("portal_offers", JSON.stringify([{ status: "draft", waiting_for: "queue_room" }])));
  // Anunțurile retrase de pe Housera nu se retrimit.
  const all = ((rows ?? []) as Row[]).filter((r) => r.status !== "withdrawn")
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id));
  const live = all.slice(0, ROW_LIMIT);
  const propIds = [...new Set(live.map((r) => r.property_id))];
  if (!propIds.length) return res;
  const [{ data: pubs }, { data: props }] = await Promise.all([
    readPortalRows(() => admin.from("portal_publications").select("property_id").eq("organization_id", organizationId).eq("portal_key", "housera").eq("enabled", true).in("property_id", propIds)),
    readPortalRows(() => admin.from("properties").select("id").in("id", propIds).eq("organization_id", organizationId).eq("status", "active").eq("publish_status", "published").is("deleted_at", null)),
  ]);
  // Doar anunțuri încă bifate pe Housera, active, publicate și neșterse în Habitoo.
  const enabled = new Set(((pubs ?? []) as Array<{ property_id: string }>).map((p) => p.property_id));
  const publishable = new Set(((props ?? []) as Array<{ id: string }>).map((p) => p.id));
  const candidates: Candidate[] = live
    .filter((r) => enabled.has(r.property_id) && publishable.has(r.property_id))
    .flatMap((r) => splitHouseraOffers(parsePortalOffers(r.portal_offers), env).active
      .filter((o) => o.status === "draft" && o.waiting_for === "queue_room" && (o.resubmit_refusals ?? 0) < HOUSERA_RESUBMIT_MAX_REFUSALS)
      .map((o) => ({ rowId: r.id, propertyId: r.property_id, code: o.id, reference: o.reference, etag: o.etag ?? null, createdAt: r.created_at ?? "" })))
    // Cele mai vechi întâi.
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.rowId.localeCompare(b.rowId));

  /** Rândul se recitește înainte de scriere: o publicare între timp nu este suprascrisă. */
  const save = async (cand: Candidate, mutate: (o: PortalOffer) => string | void) => {
    const { data: fresh } = await admin.from("portal_listings").select("id, status, portal_offers").eq("id", cand.rowId).maybeSingle();
    if (!fresh) return;
    const offers = parsePortalOffers(fresh.portal_offers);
    const o = splitHouseraOffers(offers, env).active.find((x) => x.id === cand.code);
    if (!o) return;
    const warning = mutate(o);
    await admin.from("portal_listings").update({
      portal_offers: offers, status: houseraListingStatus(offers, fresh.status as string), last_sync_at: nowIso,
      ...(warning ? { last_warning: warning } : {}),
    }).eq("id", fresh.id);
  };
  const journal = async (cand: Candidate, e: unknown) => {
    await admin.from("portal_operation_logs").insert({
      organization_id: organizationId, portal: "housera", operation: "resubmit_moderation", success: false,
      error_message: e instanceof Error ? e.message : "eroare", http_status: e instanceof HouseraError ? e.status : null,
      external_id: cand.code, property_id: cand.propertyId, portal_response: null, environment: env,
    }).then(() => undefined, () => undefined);
  };

  const mapped = new Map<string, HouseraMapResult | null>();
  let retry = false;
  let examined = 0;
  for (const cand of candidates.slice(0, SCAN_LIMIT)) {
    if (res.sent >= HOUSERA_RESUBMIT_LIMIT) break;
    examined++;
    if (!mapped.has(cand.propertyId)) mapped.set(cand.propertyId, await mapping(organizationId, cand.propertyId).catch(() => null));
    const map = mapped.get(cand.propertyId);
    const draft = map && !map.errors.length ? map.listings.find((l) => l.externalRef === cand.reference) : undefined;
    const payload = (draft && !draft.errors.length ? draft.payload : {}) as Record<string, unknown>;
    const title = text(payload["title"]);
    const description = text(payload["description"]);
    // Maparea are erori sau tranzacția nu mai există: nu se retrimite.
    if (!title || !description) { res.skipped++; continue; }
    res.sent++;
    try {
      const r = await client.requestMeta<{ data?: Record<string, unknown> } | null>(`listings/${encodeURIComponent(cand.code)}`, {
        method: "PATCH", body: { title, description }, ...(cand.etag ? { headers: { "If-Match": cand.etag } } : {}),
      });
      const d = r.data?.data ?? {};
      const status = text(d["status"]);
      await save(cand, (o) => {
        delete o.resubmit_refusals;
        applyHouseraOfferRead(o, { status, etag: text(d["etag"]) ?? text(r.headers.get("ETag")), ...("moderation" in d ? { waitingFor: houseraWaitingFor(d["moderation"]) } : {}) });
      });
      if (status === "pending") res.moved++;
    } catch (e) {
      const he = e instanceof HouseraError ? e : null;
      // Coada e încă plină: nu e eroare; așteptăm următorul loc eliberat.
      if (he?.status === 422 && he.codes.includes("pending_limit_reached")) { res.queueFull = true; break; }
      if (he && (he.kind === "unauthorized" || he.kind === "rate_limited")) { res.aborted = he.message; retry = he.kind === "rate_limited"; break; }
      await journal(cand, e);
      // Indisponibilitate trecătoare: nu e refuz; se reia la rularea următoare.
      if (!he || he.kind === "temporary" || he.kind === "busy") { res.failed++; retry = true; continue; }
      res.refused++;
      await save(cand, (o) => {
        o.resubmit_refusals = (o.resubmit_refusals ?? 0) + 1;
        // Al treilea refuz la rând: Habitoo nu mai încearcă singur și spune agentului de ce.
        return o.resubmit_refusals >= HOUSERA_RESUBMIT_MAX_REFUSALS ? houseraResubmitWarning(he.message) : undefined;
      }).catch(() => undefined);
    }
  }
  const more = examined < candidates.length || all.length > live.length;
  res.keepMark = !res.queueFull && (retry || (more && !res.aborted));
  return res;
}
