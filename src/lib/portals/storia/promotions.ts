/**
 * PR1 — promovările Storia și OLX pentru unitățile din ansambluri, publicate prin contul de dezvoltator
 * (`storia_developer`). Reguli pure: lista tipurilor, numele în română, citirea răspunsurilor Storia.
 * Drepturile, limitele și consumul se hotărăsc numai în baza de date (`storia_promo_*`).
 */
import { STORIA_SITE_URN } from "./config";
import type { StoriaVasEvent } from "./vas";

/** Cheia de portal a tipurilor permise și a limitelor (`promotion_service_settings`, `promotion_allocations`). */
export const STORIA_PROMO_PORTAL = "storia_developer";
export const STORIA_PROMO_MAX_UNITS = 500;
export const STORIA_PROMO_TYPES_TTL_MS = 24 * 3_600_000;
export const STORIA_PROMO_TYPES_KEY = "storia_developer_promotion_types";
export const STORIA_PROMO_TYPES_PATH = `/taxonomy/v1/promotions/${STORIA_SITE_URN}`;
/** Un lot mic pe rulare, cu pauză între cereri (Storia: cel mult două cereri pe secundă pe cont). */
export const STORIA_PROMO_BATCH = 8;
export const STORIA_PROMO_PAUSE_MS = 700;
export const STORIA_PROMO_BUDGET_MS = 20_000;

export const STORIA_PROMO_FORBIDDEN = "Contul de dezvoltator Storia nu are dreptul de promovare. Reconectează-l din Integrări.";
export const STORIA_PROMO_TYPES_UNAVAILABLE = "Lista promovărilor Storia nu a putut fi citită. Încearcă din nou în câteva minute.";
export const STORIA_PROMO_TYPE_GONE = "Acest tip de promovare nu mai este disponibil la Storia.";
export const STORIA_PROMO_UNCONFIRMED = "Storia nu a confirmat promovarea. Verifică în contul Storia înainte de a o cere din nou.";

/** Numele în română ale tipurilor cunoscute; un cod necunoscut apare cu descrierea Storia. */
export const STORIA_PROMO_NAMES: Record<string, string> = {
  olx: "OLX",
  bump: "Reactualizare",
  megabump: "Reactualizare multiplă",
  top: "Top",
  homepage: "Prima pagină Storia",
};

export type StoriaPromotionType = { code: string; label: string; description: string | null; durations: number[] };
export type StoriaPromotionTypesCache = { fetchedAt: string; types: StoriaPromotionType[] };

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function storiaPromotionLabel(code: string, description?: string | null): string {
  return STORIA_PROMO_NAMES[code] ?? (description?.trim() || code);
}

/** Răspunsul `GET /taxonomy/v1/promotions/{site}`: numai promovările contului de dezvoltator. */
export function parseStoriaPromotionTypes(body: unknown): StoriaPromotionType[] {
  const root = obj(body);
  const data = Array.isArray(body) ? body : Array.isArray(root["data"]) ? root["data"] : Array.isArray(obj(root["data"])["promotions"]) ? obj(root["data"])["promotions"] : root["promotions"];
  const out = new Map<string, StoriaPromotionType>();
  for (const raw of Array.isArray(data) ? data : []) {
    const item = obj(raw);
    const code = text(item["promotion_code"])?.toLowerCase();
    if (!code || !/^[a-z0-9_-]{1,40}$/.test(code)) continue;
    const accounts = (Array.isArray(item["account_type"]) ? item["account_type"] : [item["account_type"]]).map((a) => text(a)?.toLowerCase());
    if (!accounts.includes("developer")) continue;
    const description = text(item["promotion_description"]);
    const days = (Array.isArray(item["duration_days"]) ? item["duration_days"] : [item["duration_days"]])
      .map((d) => Number(d)).filter((d) => Number.isInteger(d) && d > 0);
    const known = out.get(code) ?? { code, label: storiaPromotionLabel(code, description), description, durations: [] };
    for (const d of days) if (!known.durations.includes(d)) known.durations.push(d);
    known.durations.sort((a, b) => a - b);
    out.set(code, known);
  }
  return [...out.values()];
}

export function readStoriaPromotionTypesCache(value: unknown): StoriaPromotionTypesCache | null {
  const v = obj(value);
  const fetchedAt = text(v["fetchedAt"]);
  if (!fetchedAt || !Array.isArray(v["types"])) return null;
  const types = (v["types"] as unknown[]).map(obj).flatMap((t) => {
    const code = text(t["code"]);
    if (!code) return [];
    const description = text(t["description"]);
    const durations = (Array.isArray(t["durations"]) ? t["durations"] : []).map(Number).filter((d) => Number.isInteger(d) && d > 0);
    return [{ code, label: storiaPromotionLabel(code, description), description, durations }];
  });
  return { fetchedAt, types };
}

/** Lista se păstrează cel mult 24 de ore. */
export function storiaPromotionTypesFresh(cache: StoriaPromotionTypesCache | null, now: number): boolean {
  if (!cache) return false;
  const at = Date.parse(cache.fetchedAt);
  return Number.isFinite(at) && now - at >= 0 && now - at < STORIA_PROMO_TYPES_TTL_MS;
}

/** Tipul ales față de lista Storia: un cod care nu mai este în listă nu se trimite; durata numai unde se cere. */
export function checkStoriaPromotionChoice(
  types: StoriaPromotionType[], code: string, durationDays?: number | null,
): { ok: true; type: StoriaPromotionType; durationDays: number | null } | { ok: false; message: string } {
  const type = types.find((t) => t.code === code);
  if (!type) return { ok: false, message: STORIA_PROMO_TYPE_GONE };
  if (!type.durations.length) return { ok: true, type, durationDays: null };
  if (durationDays == null) {
    return type.durations.length === 1 ? { ok: true, type, durationDays: type.durations[0]! } : { ok: false, message: `Alege durata promovării ${type.label}: ${type.durations.join(", ")} zile.` };
  }
  return type.durations.includes(durationDays) ? { ok: true, type, durationDays } : { ok: false, message: `Durata aleasă nu este disponibilă pentru ${type.label}. Durate: ${type.durations.join(", ")} zile.` };
}

export function storiaPromotionPayload(code: string, durationDays: number | null): { promotion_code: string; duration_days?: number } {
  return { promotion_code: code, ...(durationDays ? { duration_days: durationDays } : {}) };
}

/** Drepturile contului, cum le-a întors Storia la conectare; fără informație nu oprim nimic înainte de răspunsul Storia. */
export function storiaScopeAllowsPromotion(scope: string | null | undefined): boolean {
  if (!scope?.trim()) return true;
  return scope.split(/[\s,]+/).includes("write:vas");
}

export type StoriaPromotionSendOutcome = "ok" | "forbidden" | "retry" | "unclear" | "refused";
/** `null` = fără răspuns (timeout, rețea). Un răspuns neclar nu se retrimite orbește. */
export function storiaPromotionSendOutcome(status: number | null): StoriaPromotionSendOutcome {
  if (status === null || status === 408 || status >= 500) return "unclear";
  if (status >= 200 && status < 300) return "ok";
  if (status === 401 || status === 403) return "forbidden";
  if (status === 429) return "retry";
  return "refused";
}

/** Textul refuzului Storia, fără nimic altceva din răspuns. */
export function storiaPromotionRefusal(status: number, body: unknown): string {
  const b = obj(body);
  const first = Array.isArray(b["errors"]) ? obj((b["errors"] as unknown[])[0]) : {};
  const detail = text(b["message"]) ?? text(b["error_message"]) ?? text(obj(b["error"])["message"]) ?? text(b["error"]) ?? text(first["detail"]) ?? text(first["title"]) ?? text(b["detail"]);
  return `Storia a refuzat promovarea (HTTP ${status})${detail ? `: ${detail.slice(0, 300)}` : "."}`;
}

/** Răspunsul la trimitere: identificatorul cererii și al promovării. */
export function readStoriaPromotionResponse(body: unknown): { transactionId: string | null; vasUuid: string | null } {
  const b = obj(body), d = obj(b["data"]);
  return { transactionId: text(b["transaction_id"]), vasUuid: text(d["vas_uuid"]) ?? text(d["uuid"]) };
}

/**
 * După un răspuns neclar: promovarea există deja pe anunț? Se caută codul, în starea cerută sau aplicată; unde Storia
 * dă data creării, numai una creată după cererea noastră (o reactualizare veche nu este cea de acum).
 */
export function findStoriaPromotion(list: StoriaVasEvent[], code: string, requestedAt: string | null): StoriaVasEvent | null {
  const since = requestedAt ? Date.parse(requestedAt) - 120_000 : NaN;
  for (const e of list) {
    if (e.promotionCode !== code) continue;
    if (e.status !== "applied" && e.status !== "requested" && e.status !== "pending") continue;
    const created = e.createdAt ? Date.parse(e.createdAt) : NaN;
    if (Number.isFinite(since) && Number.isFinite(created) && created < since) continue;
    return e;
  }
  return null;
}

export type StoriaUnitPromotionState = "queued" | "requested" | "active" | "expired" | "removed" | "error";
export const STORIA_PROMO_STATE_LABEL: Record<StoriaUnitPromotionState, string> = {
  queued: "În coadă", requested: "Cerută", active: "Activă", expired: "Expirată", removed: "Scoasă", error: "Eroare",
};
/** Starea arătată: o promovare activă cu termenul trecut este expirată, chiar dacă Storia nu a mai anunțat. */
export function storiaUnitPromotionState(row: { status: string; expires_at: string | null }, now: number): StoriaUnitPromotionState | null {
  if (row.status === "cancelled") return null;
  if (row.status === "sending") return "requested";
  if (row.status === "active" && row.expires_at && Date.parse(row.expires_at) <= now) return "expired";
  return row.status as StoriaUnitPromotionState;
}

/** Evenimentul `vas_lifecycle`, în forma cerută de `storia_promo_apply_event`. */
export function storiaVasEventKind(eventType: string | null, status: string | null): "applied" | "error" | "expired" | "removed" | null {
  const t = eventType ?? "";
  if (t.endsWith("applied_success")) return "applied";
  if (t.endsWith("applied_error")) return "error";
  if (t.endsWith("expired")) return "expired";
  if (t.endsWith("removed")) return "removed";
  return status === "applied" || status === "expired" || status === "removed" ? status : null;
}
