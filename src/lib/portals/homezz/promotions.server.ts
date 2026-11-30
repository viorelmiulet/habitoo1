/**
 * Promovări HomeZZ pe anunț: citire (`my-ads` + `check-promotions`, cel mult o
 * dată pe minut per anunț; erorile ajung în card și în jurnal, iar răspunsul brut
 * `my-ads` se jurnalizează la fiecare citire), `promote` și oprire (`replace-ad-promotion` cu
 * `new_internal_id=0`). Acțiunile cer confirmare, nu se reîncearcă niciodată
 * automat; la timeout/rețea se citește `my-ads`. Jurnal fără token/cheie.
 * Promovările nu modifică publicarea. Dependențe injectabile.
 */
import type { HomezzParams, HomezzResult } from "./client";
import { parseHomezzOffers } from "./publish";
import {
  HOMEZZ_PROMO_TTL_MS, HOMEZZ_PROMOTION_IDS, HOMEZZ_PROMOTION_TYPES, HOMEZZ_PROMOTION_UNKNOWN, homezzPromotionButtons, homezzPromotionLabel,
  parseHomezzCheckPromotions, parseHomezzMyAds, type HomezzActive, type HomezzActivePromotion, type HomezzAvailable,
} from "./promotions";

export type HomezzPromoDeps = {
  post: (action: string, params: HomezzParams) => Promise<HomezzResult>;
  agencyKey: (organizationId: string) => Promise<string>;
  /** Token-ul agentului cu acest email (reînnoit o dată la eroare de token). */
  withToken: (organizationId: string, email: string, run: (token: string) => Promise<HomezzResult>) => Promise<HomezzResult>;
  loadListing: (organizationId: string, propertyId: string) => Promise<{ id: string; status: string; portal_offers: unknown } | null>;
  /** Salvează doar starea promovărilor pe ofertele curente ale anunțului. */
  savePromoState: (listingId: string, patches: HomezzPromoPatch[]) => Promise<void>;
  /** Jurnalul unei citiri eșuate (`portal_operation_logs`, operation `promotions_read`), fără token sau cheie. */
  logRead?: (e: { organizationId: string; propertyId: string; externalId: string; message: string }) => Promise<void>;
  /** Răspunsul brut `my-ads` al fiecărei citiri (`promotions_read`), deja fără token. */
  logMyAds?: (e: { organizationId: string; propertyId: string; externalId: string; success: boolean; message: string | null; httpStatus: number | null; response: unknown }) => Promise<void>;
  log: (e: { organizationId: string; propertyId: string; operation: "promote" | "promote_stop"; success: boolean; message: string | null; httpStatus: number | null; externalId: string; response: unknown }) => Promise<void>;
  now: () => Date;
  /** Limita Habitoo a agentului responsabil pentru tipul ales; `null` = promovarea e permisă. */
  checkLimit?: (e: { organizationId: string; propertyId: string; promotionId: number }) => Promise<string | null>;
  /** Pentru card: ce îi mai rămâne agentului responsabil din limita Habitoo, pe tip (`remaining` `null` = nelimitat). */
  limitStatus?: (e: { organizationId: string; propertyId: string }) => Promise<Record<string, { remaining: number | null; blocked: string | null }>>;
  /** Contorul „folosite”: +1 doar după `promote` confirmat, −1 după oprirea confirmată. */
  recordUsage?: (e: { organizationId: string; propertyId: string; promotionId: number; delta: number }) => Promise<void>;
};

export type HomezzPromoOffer = {
  internalId: string; transaction: string | null; agentEmail: string | null;
  active: HomezzActivePromotion; available: HomezzAvailable;
  /** Toate promovările active ale anunțului, câte una pe tip, cu perioada fiecăreia. */
  actives: HomezzActive[];
  buttons: ReturnType<typeof homezzPromotionButtons>;
  /** Cele patru tipuri, mereu: limita Habitoo a agentului și, separat, ce raportează HomeZZ. */
  types: HomezzPromoType[];
  /** Citirea a eșuat: mesajul exact (token, agent, răspuns HomeZZ). */
  error: string | null;
  /** Citirea a reușit, dar agentul nu are nicio promovare disponibilă. */
  notice: string | null;
};
export type HomezzPromoType = {
  id: number; label: string;
  /** Disponibile raportate de HomeZZ; `null` = citirea HomeZZ a eșuat. */
  homezzRemaining: number | null;
  /** Rămase din limita Habitoo; `null` = nelimitat. */
  habitooRemaining: number | null;
  /** Mesajul de limită Habitoo atinsă; doar el dezactivează bifa. */
  blocked: string | null;
};
type Cached = { active: HomezzActivePromotion; actives?: HomezzActive[]; available: HomezzAvailable };
/** Stările salvate înainte de `actives` au doar `active`. */
const activesOf = (state: Cached | null): HomezzActive[] => state?.actives ?? (state?.active ? [state.active] : []);
type Read = { state: Cached; error: null } | { state: null; error: string };

const errText = (r: Extract<HomezzResult, { ok: false }>) => (r.adError ? `${r.message} ${r.adError}` : r.message);
export const homezzNoPromotionsNotice = (email: string) =>
  `Agentul ${email} nu are promovări HomeZZ disponibile. Alocă-le din Portaluri → HomeZZ → Agenți HomeZZ.`;
export const HOMEZZ_PROMO_NO_AGENT = "Anunțul HomeZZ nu are un agent salvat, deci promovările nu pot fi citite. Republică anunțul pe HomeZZ.";

async function readOffer(deps: HomezzPromoDeps, org: string, propertyId: string, internalId: string, email: string): Promise<Read> {
  const call = async (action: "my-ads" | "check-promotions", params: HomezzParams) => {
    try {
      return await deps.withToken(org, email, (token) => deps.post(action, { token, ...params }));
    } catch (e) {
      // `withToken` aruncă atunci când token-ul agentului nu poate fi obținut.
      return `Tokenul HomeZZ al agentului ${email} nu a putut fi obținut: ${e instanceof Error ? e.message : "eroare necunoscută"}`;
    }
  };
  const [ad, promos] = await Promise.all([call("my-ads", { internal_id: internalId }), call("check-promotions", {})]);
  if (typeof ad !== "string") {
    await deps.logMyAds?.({
      organizationId: org, propertyId, externalId: internalId, success: ad.ok, message: ad.ok ? null : errText(ad),
      httpStatus: ad.status, response: { action: "my-ads", body: ad.raw },
    }).catch(() => undefined);
  }
  for (const [action, r] of [["my-ads", ad], ["check-promotions", promos]] as const) {
    if (typeof r === "string") return { state: null, error: r };
    if (!r.ok) return { state: null, error: `HomeZZ a refuzat citirea promovărilor (${action}) pentru agentul ${email}: ${errText(r)}` };
  }
  const okAd = ad as Extract<HomezzResult, { ok: true }>, okPromos = promos as Extract<HomezzResult, { ok: true }>;
  const mine = parseHomezzMyAds(okAd.data, internalId);
  return { state: { active: mine.active, actives: mine.actives, available: parseHomezzCheckPromotions(okPromos.data) }, error: null };
}

async function activeOffers(deps: HomezzPromoDeps, org: string, propertyId: string) {
  const listing = await deps.loadListing(org, propertyId);
  if (!listing || listing.status !== "published") return null;
  const raw = Array.isArray(listing.portal_offers) ? (listing.portal_offers as Record<string, unknown>[]).map((o) => ({ ...o })) : [];
  const live = parseHomezzOffers(raw).filter((o) => !o.deleted);
  return { listing, raw, offers: live.filter((o) => o.agent_email), orphans: live.filter((o) => !o.agent_email) };
}
const rawOf = (raw: Record<string, unknown>[], id: string) => raw.find((r) => String(r["internal_id"] ?? r["reference"] ?? "") === id);

/**
 * Starea pentru card; `null` = anunț nepublicat. Cache pe ofertă, cel mult o
 * citire pe minut; o citire mai veche decât ultima publicare nu se folosește.
 * Erorile nu se ascund: rămân pe ofertă (`promo_error`) și ajung în card.
 */
export async function loadHomezzPromotions(deps: HomezzPromoDeps, org: string, propertyId: string, opts: { force?: boolean } = {}): Promise<HomezzPromoOffer[] | null> {
  const ctx = await activeOffers(deps, org, propertyId);
  if (!ctx) return null;
  const now = deps.now();
  const patches: HomezzPromoPatch[] = [];
  const out: HomezzPromoOffer[] = [];
  const none = homezzPromotionButtons({});
  // Limita Habitoo a agentului responsabil; dacă citirea eșuează, poarta de la trimitere rămâne cea care decide.
  const limits = (await deps.limitStatus?.({ organizationId: org, propertyId }).catch(() => null)) ?? {};
  const typesOf = (available: HomezzAvailable | null): HomezzPromoType[] => HOMEZZ_PROMOTION_TYPES.map((t) => ({
    id: t.id, label: t.label,
    homezzRemaining: available ? available[t.id]?.remaining ?? 0 : null,
    habitooRemaining: limits[String(t.id)]?.remaining ?? null,
    blocked: limits[String(t.id)]?.blocked ?? null,
  }));
  for (const o of ctx.orphans) {
    out.push({ internalId: o.internal_id, transaction: o.transaction ?? null, agentEmail: null, active: null, actives: [], available: {}, buttons: none, types: [], error: HOMEZZ_PROMO_NO_AGENT, notice: null });
  }
  for (const o of ctx.offers) {
    const stored = rawOf(ctx.raw, o.internal_id)!;
    const email = o.agent_email!;
    let state = (stored["promo_state"] as Cached | null | undefined) ?? null;
    let error = typeof stored["promo_error"] === "string" ? (stored["promo_error"] as string) : null;
    const at = Date.parse(String(stored["promo_checked_at"] ?? ""));
    const publishedAt = Date.parse(String(stored["published_at"] ?? ""));
    const fresh = Number.isFinite(at) && now.getTime() - at < HOMEZZ_PROMO_TTL_MS && !(Number.isFinite(publishedAt) && at < publishedAt);
    if (opts.force || !fresh || (!state && !error)) {
      const read = await readOffer(deps, org, propertyId, o.internal_id, email).catch((e: unknown): Read => ({ state: null, error: `Promovările HomeZZ nu au putut fi citite: ${e instanceof Error ? e.message : "eroare necunoscută"}` }));
      state = read.state; error = read.error;
      patches.push({ internalId: o.internal_id, checkedAt: now.toISOString(), state, error });
      if (error) await deps.logRead?.({ organizationId: org, propertyId, externalId: o.internal_id, message: error }).catch(() => undefined);
    }
    const available = state?.available ?? {};
    const buttons = homezzPromotionButtons(available);
    out.push({
      internalId: o.internal_id, transaction: o.transaction ?? null, agentEmail: email,
      active: state?.active ?? null, actives: activesOf(state), available, buttons, types: typesOf(state ? available : null), error: state ? null : error ?? "Promovările HomeZZ nu au putut fi citite.",
      notice: state && !buttons.some((b) => b.enabled) ? homezzNoPromotionsNotice(email) : null,
    });
  }
  if (patches.length) await deps.savePromoState(ctx.listing.id, patches).catch(() => undefined);
  return out;
}

export type HomezzPromoPatch = { internalId: string; checkedAt: string; state: Cached | null; error: string | null };
/** Aplică doar câmpurile `promo_*` pe ofertele curente, fără a rescrie restul (o publicare paralelă rămâne intactă). */
export function applyHomezzPromoPatches(offers: unknown, patches: HomezzPromoPatch[]): Record<string, unknown>[] {
  const rows = Array.isArray(offers) ? (offers as Record<string, unknown>[]).map((o) => ({ ...o })) : [];
  for (const p of patches) {
    const row = rawOf(rows, p.internalId);
    if (row) { row["promo_checked_at"] = p.checkedAt; row["promo_state"] = p.state; row["promo_error"] = p.error; }
  }
  return rows;
}

export type HomezzPromoActionResult = { ok: boolean; message: string; active: HomezzActivePromotion | undefined };

async function afterUncertain(deps: HomezzPromoDeps, org: string, internalId: string, email: string): Promise<HomezzActive[] | undefined> {
  const r = await deps.withToken(org, email, (token) => deps.post("my-ads", { token, internal_id: internalId })).catch(() => null);
  return r?.ok ? parseHomezzMyAds(r.data, internalId).actives : undefined;
}

async function finish(deps: HomezzPromoDeps, base: { org: string; propertyId: string; internalId: string; email: string; operation: "promote" | "promote_stop"; action: string }, r: HomezzResult, okMessage: string): Promise<HomezzPromoActionResult> {
  await deps.log({
    organizationId: base.org, propertyId: base.propertyId, operation: base.operation, success: r.ok,
    message: r.ok ? null : errText(r), httpStatus: r.status, externalId: base.internalId, response: { action: base.action, body: r.raw },
  }).catch(() => undefined);
  if (r.ok) {
    await loadHomezzPromotions(deps, base.org, base.propertyId, { force: true }).catch(() => null);
    return { ok: true, message: okMessage, active: undefined };
  }
  if (r.kind === "timeout" || r.kind === "network_error") {
    const actives = await afterUncertain(deps, base.org, base.internalId, base.email);
    await loadHomezzPromotions(deps, base.org, base.propertyId, { force: true }).catch(() => null);
    if (actives === undefined) return { ok: false, message: HOMEZZ_PROMOTION_UNKNOWN, active: undefined };
    const real = actives.length === 0 ? "fără promovare activă" : actives.length === 1 ? `${actives[0]!.label} activă` : `promovări active: ${actives.map((x) => x.label).join(", ")}`;
    return { ok: false, message: `HomeZZ nu a răspuns la timp. Starea reală: ${real}.`, active: actives[0] ?? null };
  }
  return { ok: false, message: errText(r), active: undefined };
}

async function target(deps: HomezzPromoDeps, org: string, propertyId: string, internalId: string) {
  const ctx = await activeOffers(deps, org, propertyId);
  const o = ctx?.offers.find((x) => x.internal_id === internalId);
  if (!o) throw new Error("Anunțul nu este publicat pe HomeZZ.");
  return o;
}

export async function promoteHomezzAd(deps: HomezzPromoDeps, input: { organizationId: string; propertyId: string; internalId: string; promotionId: number; confirmed: boolean }): Promise<HomezzPromoActionResult> {
  if (input.confirmed !== true) throw new Error("Confirmă folosirea promovării.");
  if (!HOMEZZ_PROMOTION_IDS.includes(input.promotionId)) throw new Error("Tip de promovare necunoscut.");
  const o = await target(deps, input.organizationId, input.propertyId, input.internalId);
  // Limita agentului responsabil se verifică înaintea oricărui apel către HomeZZ.
  const blocked = await deps.checkLimit?.({ organizationId: input.organizationId, propertyId: input.propertyId, promotionId: input.promotionId });
  if (blocked) return { ok: false, message: blocked, active: undefined };
  // O singură trimitere: `promote` nu este idempotent, fără reîncercare automată.
  const r = await deps.withToken(input.organizationId, o.agent_email!, (token) => deps.post("promote", { token, internal_id: input.internalId, promotion_id: input.promotionId }));
  // Promovările folosite cresc doar la succesul confirmat de HomeZZ.
  if (r.ok) await deps.recordUsage?.({ organizationId: input.organizationId, propertyId: input.propertyId, promotionId: input.promotionId, delta: 1 }).catch(() => undefined);
  return finish(deps, { org: input.organizationId, propertyId: input.propertyId, internalId: input.internalId, email: o.agent_email!, operation: "promote", action: "promote" }, r,
    `${homezzPromotionLabel(input.promotionId)} a fost aplicată pe HomeZZ.`);
}

export async function stopHomezzPromotion(deps: HomezzPromoDeps, input: { organizationId: string; propertyId: string; internalId: string; promotionId: number; confirmed: boolean }): Promise<HomezzPromoActionResult> {
  if (input.confirmed !== true) throw new Error("Confirmă oprirea promovării.");
  const o = await target(deps, input.organizationId, input.propertyId, input.internalId);
  const key = await deps.agencyKey(input.organizationId);
  const r = await deps.post("replace-ad-promotion", { key, old_internal_id: input.internalId, new_internal_id: 0, promotion_id: input.promotionId });
  // HomeZZ face promovarea oprită din nou disponibilă, deci se scade din cele folosite.
  if (r.ok) await deps.recordUsage?.({ organizationId: input.organizationId, propertyId: input.propertyId, promotionId: input.promotionId, delta: -1 }).catch(() => undefined);
  return finish(deps, { org: input.organizationId, propertyId: input.propertyId, internalId: input.internalId, email: o.agent_email!, operation: "promote_stop", action: "replace-ad-promotion" }, r,
    "Promovarea a fost oprită pe HomeZZ.");
}

export async function homezzPromoDeps(): Promise<HomezzPromoDeps> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const a = await import("./agents.server");
  const agents = await a.homezzAgentDeps();
  const limits = await import("@/lib/portals/promotions/limits.server");
  const limitDeps = await limits.promotionLimitDeps();
  return {
    now: () => new Date(),
    checkLimit: (e) => limits.ensurePromotionWithinLimit(limitDeps, {
      organizationId: e.organizationId, propertyId: e.propertyId, portalKey: "homezz", portalName: "HomeZZ",
      serviceKey: String(e.promotionId), typeLabel: homezzPromotionLabel(e.promotionId) ?? String(e.promotionId),
    }),
    limitStatus: (e) => limits.promotionLimitStatus(limitDeps, {
      organizationId: e.organizationId, propertyId: e.propertyId, portalKey: "homezz", portalName: "HomeZZ",
      types: HOMEZZ_PROMOTION_TYPES.map((t) => ({ key: String(t.id), label: t.label })),
    }),
    recordUsage: (e) => limits.recordPromotionUsage(limitDeps, {
      organizationId: e.organizationId, propertyId: e.propertyId, portalKey: "homezz", serviceKey: String(e.promotionId), delta: e.delta,
    }),
    post: agents.post,
    agencyKey: agents.agencyKey,
    withToken: (org, email, run) => a.withHomezzEmailToken(org, email, agents, run),
    async loadListing(org, propertyId) {
      const { data } = await db.from("portal_listings").select("id, status, portal_offers").eq("organization_id", org).eq("property_id", propertyId).eq("portal", "homezz").maybeSingle();
      return (data as never) ?? null;
    },
    async savePromoState(id, patches) {
      const { data, error } = await db.from("portal_listings").select("portal_offers").eq("id", id).maybeSingle();
      if (error || !data) throw new Error("Anunțul HomeZZ nu a putut fi recitit.");
      const next = applyHomezzPromoPatches((data as { portal_offers: unknown }).portal_offers, patches);
      const saved = await db.from("portal_listings").update({ portal_offers: next as never } as never).eq("id", id);
      if (saved.error) throw new Error("Starea promovărilor HomeZZ nu a putut fi salvată.");
    },
    async logRead(e) {
      await db.from("portal_operation_logs").insert({
        organization_id: e.organizationId, property_id: e.propertyId, portal: "homezz", operation: "promotions_read", success: false,
        error_message: e.message, external_id: e.externalId,
      } as never);
    },
    async logMyAds(e) {
      await db.from("portal_operation_logs").insert({
        organization_id: e.organizationId, property_id: e.propertyId, portal: "homezz", operation: "promotions_read", success: e.success,
        error_message: e.message, http_status: e.httpStatus, external_id: e.externalId, portal_response: e.response as never,
      } as never);
    },
    async log(e) {
      await db.from("portal_operation_logs").insert({
        organization_id: e.organizationId, property_id: e.propertyId, portal: "homezz", operation: e.operation, success: e.success,
        error_message: e.message, http_status: e.httpStatus, external_id: e.externalId, portal_response: e.response as never,
      } as never);
    },
  };
}
