/**
 * Promovările HomeZZ (pur): tipuri, interpretarea `check-promotions`,
 * `my-ads` și a promovărilor per agent din `agents`. Habitoo nu cumpără
 * nimic: folosește doar promovările existente în contractul agenției.
 */
export const HOMEZZ_PROMOTION_TYPES = [
  { id: 3, label: "Premium" },
  { id: 6, label: "Prima Pagină" },
  { id: 9, label: "Top Listă" },
  { id: 7, label: "Reînnoire instant" },
] as const;
export type HomezzPromotionId = (typeof HOMEZZ_PROMOTION_TYPES)[number]["id"];
export const HOMEZZ_PROMOTION_IDS = HOMEZZ_PROMOTION_TYPES.map((t) => t.id) as number[];
export const HOMEZZ_PROMOTION_CONFIRM = "Se consumă o promovare din pachetul HomeZZ al agenției.";
export const HOMEZZ_PROMOTION_UNKNOWN = "Nu știm dacă promovarea a fost aplicată; verifică din nou peste un minut.";
export const HOMEZZ_PROMO_TTL_MS = 60 * 1000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => { const n = typeof v === "string" && v.trim() ? Number(v) : v; return typeof n === "number" && Number.isFinite(n) ? n : null; };
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);

export const homezzPromotionLabel = (id: number | null) => HOMEZZ_PROMOTION_TYPES.find((t) => t.id === id)?.label ?? (id === null ? null : `Promovare ${id}`);

export type HomezzAvailable = Record<number, { remaining: number; text: string | null }>;

/** Intrări `{ id → număr | { remaining/count/total, text/name } }` sau listă `[{ promotion_id, ... }]`. */
function addEntries(out: HomezzAvailable, v: unknown) {
  const add = (idRaw: unknown, entry: unknown) => {
    const id = num(idRaw);
    if (id === null) return;
    const n = num(entry) ?? (isObj(entry) ? num(entry["remaining"]) ?? num(entry["count"]) ?? num(entry["available"]) ?? num(entry["total"]) ?? 1 : 1);
    const text = isObj(entry) ? str(entry["text"]) ?? str(entry["name"]) : null;
    const cur = out[id] ?? { remaining: 0, text: null };
    out[id] = { remaining: cur.remaining + Math.max(0, n), text: cur.text ?? text };
  };
  if (Array.isArray(v)) for (const e of v) { if (isObj(e)) add(e["promotion_id"] ?? e["id"], e); }
  else if (isObj(v)) for (const [k, e] of Object.entries(v)) add(isObj(e) && e["promotion_id"] !== undefined ? e["promotion_id"] : k, e);
}

/** Disponibile = nealocate + oprite (din nou disponibile). */
export function parseHomezzCheckPromotions(data: unknown): HomezzAvailable {
  const out: HomezzAvailable = {};
  if (!isObj(data)) return out;
  addEntries(out, data["promotions"]);
  addEntries(out, data["cancelled_promotions"]);
  return out;
}

export type HomezzActive = { promotionId: number; label: string; startDate: string | null; endDate: string | null };
export type HomezzActivePromotion = HomezzActive | null;
/** `actives`: toate promovările active ale anunțului (cel mult una pe tip); `active` = prima, pentru mesajele de stare. */
export type HomezzMyAd = { found: boolean; deleted: boolean; active: HomezzActivePromotion; actives: HomezzActive[] };

/**
 * Răspunsul real `my-ads`: `data.ads[]`, fiecare cu `promotion: [{ id, start, end }]`
 * (câte o intrare pe tip activ). Se acceptă și forma veche, cu `promotion_id`,
 * `start_date` și `end_date` direct pe anunț.
 */
export function parseHomezzMyAds(data: unknown, internalId: string): HomezzMyAd {
  const candidates: unknown[] = Array.isArray(data) ? data : isObj(data) ? (Array.isArray(data["ads"]) ? data["ads"] as unknown[] : isObj(data["ad"]) ? [data["ad"]] : [data]) : [];
  const ads = candidates.filter(isObj);
  const ad = ads.find((c) => str(c["internal_id"]) === internalId) ?? ads.find((c) => str(c["internal_id"]) === null);
  if (!ad) return { found: false, deleted: false, active: null, actives: [] };
  const deleted = ad["deleted"] === true || ad["deleted"] === 1 || ad["deleted"] === "1";
  const byId = new Map<number, HomezzActive>();
  const add = (idRaw: unknown, e: Obj) => {
    const id = num(idRaw);
    if (id === null || id <= 0 || byId.has(id)) return;
    byId.set(id, { promotionId: id, label: homezzPromotionLabel(id)!, startDate: str(e["start"]) ?? str(e["start_date"]), endDate: str(e["end"]) ?? str(e["end_date"]) });
  };
  for (const list of [ad["promotion"], ad["promotions"]]) {
    if (Array.isArray(list)) for (const e of list) { if (isObj(e)) add(e["id"] ?? e["promotion_id"] ?? e["type"], e); }
    else if (isObj(list)) {
      if (list["id"] !== undefined || list["promotion_id"] !== undefined) add(list["id"] ?? list["promotion_id"], list);
      else for (const [k, e] of Object.entries(list)) { if (isObj(e)) add(e["id"] ?? e["promotion_id"] ?? k, e); }
    }
  }
  add(ad["promotion_id"], ad);
  const order = (id: number) => { const i = HOMEZZ_PROMOTION_IDS.indexOf(id); return i < 0 ? HOMEZZ_PROMOTION_IDS.length : i; };
  const actives = [...byId.values()].sort((x, y) => order(x.promotionId) - order(y.promotionId));
  return { found: true, deleted, active: actives[0] ?? null, actives };
}

/** `2026-11-30 09:41:37` → `30.11.2026 09:41`; orice altă formă rămâne cum a venit. */
export function formatHomezzDate(value: string | null): string {
  if (!value) return "?";
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(value);
  if (!m) return value;
  return `${m[3]}.${m[2]}.${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ""}`;
}

/** Butoane: active doar pentru tipurile cu cel puțin o promovare disponibilă. */
export function homezzPromotionButtons(available: HomezzAvailable) {
  return HOMEZZ_PROMOTION_TYPES.map((t) => ({ id: t.id, label: t.label, enabled: (available[t.id]?.remaining ?? 0) > 0, remaining: available[t.id]?.remaining ?? 0 }));
}

export type HomezzAgentPromotion = { id: number; label: string; total: number | null; remaining: number | null; text: string | null };
/** `promotions` din `agents`: pe tip `{ total, remaining, text }`. */
export function parseHomezzAgentPromotions(v: unknown): HomezzAgentPromotion[] {
  const rows: HomezzAgentPromotion[] = [];
  const push = (idRaw: unknown, e: unknown) => {
    const id = num(idRaw);
    if (id === null || !isObj(e)) return;
    rows.push({ id, label: homezzPromotionLabel(id)!, total: num(e["total"]), remaining: num(e["remaining"]), text: str(e["text"]) });
  };
  if (Array.isArray(v)) for (const e of v) { if (isObj(e)) push(e["promotion_id"] ?? e["id"] ?? e["type"], e); }
  else if (isObj(v)) for (const [k, e] of Object.entries(v)) push(k, e);
  return rows.sort((a, b) => HOMEZZ_PROMOTION_IDS.indexOf(a.id) - HOMEZZ_PROMOTION_IDS.indexOf(b.id));
}

/** Agentul activ are câte un câmp pentru fiecare tip canonic; doar tipurile absente primesc zero. */
export function completeHomezzAgentPromotions(v: unknown): HomezzAgentPromotion[] {
  const received = parseHomezzAgentPromotions(v);
  return HOMEZZ_PROMOTION_TYPES.map((type) => received.find((p) => p.id === type.id) ?? {
    id: type.id, label: type.label, total: 0, remaining: 0, text: null,
  });
}

export type HomezzContractPromotion = { id: number; label: string; total: number; allocated: number; remaining: number };
/** Rezumatul `details-agency` → `contract.promos`, în ordinea canonică; forma absentă nu inventează un contract. */
export function parseHomezzContractPromotions(data: unknown): HomezzContractPromotion[] {
  if (!isObj(data) || !isObj(data["contract"]) || !isObj(data["contract"]["promos"])) return [];
  const promos = data["contract"]["promos"];
  return HOMEZZ_PROMOTION_TYPES.map((type) => {
    const entry = promos[String(type.id)];
    return {
      id: type.id,
      label: type.label,
      total: isObj(entry) ? num(entry["total"]) ?? 0 : 0,
      allocated: isObj(entry) ? num(entry["allocated"]) ?? 0 : 0,
      remaining: isObj(entry) ? num(entry["remaining"]) ?? 0 : 0,
    };
  });
}
