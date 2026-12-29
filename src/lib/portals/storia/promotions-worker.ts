/**
 * PR1 — rularea cozii de promovări, fără legătură directă cu baza sau cu Storia: totul vine prin `StoriaPromotionQueue`,
 * ca regulile să poată fi verificate cu o bază de probă și un Storia simulat.
 *
 * Reguli: lot mic, pauză între cereri; 403 oprește cererile agenției; 429 amână și încheie rularea; după un răspuns
 * neclar se citește întâi `GET /vas/v1/advert/{uuid}` și numai dacă promovarea lipsește se mai încearcă o dată.
 */
import {
  STORIA_PROMO_BATCH, STORIA_PROMO_BUDGET_MS, STORIA_PROMO_FORBIDDEN, STORIA_PROMO_PAUSE_MS, STORIA_PROMO_TYPES_UNAVAILABLE, STORIA_PROMO_UNCONFIRMED,
  checkStoriaPromotionChoice, findStoriaPromotion, readStoriaPromotionResponse, storiaPromotionPayload, storiaPromotionRefusal,
  storiaPromotionSendOutcome, storiaScopeAllowsPromotion, type StoriaPromotionType,
} from "./promotions";
import { readVasList } from "./vas";

export type StoriaPromotionRow = {
  id: string; organization_id: string; advert_uuid: string; promotion_code: string; duration_days: number | null;
  verify: boolean; attempts: number; created_at: string;
};
export type StoriaPromotionOutcome = "requested" | "refused" | "unconfirmed" | "unclear" | "retry" | "forbidden";
export type StoriaPromotionEventInput = {
  advertUuid: string | null; code: string | null; kind: "applied" | "error" | "expired" | "removed"; vasUuid: string | null; transactionId: string | null;
  eventAt: string | null; startedAt: string | null; expiresAt: string | null; olxUrl: string | null; olxId: string | null; message: string | null;
};
export type StoriaPromotionQueue = {
  claim: () => Promise<StoriaPromotionRow | null>;
  result: (id: string, outcome: StoriaPromotionOutcome, extra?: { vasUuid?: string | null; transactionId?: string | null; message?: string | null; delaySeconds?: number }) => Promise<void>;
  applyEvent: (input: StoriaPromotionEventInput) => Promise<string | null>;
  /** Lista Storia (cel mult 24 de ore); `null` = nu a putut fi citită. */
  types: (organizationId: string) => Promise<StoriaPromotionType[] | null>;
  /** Drepturile contului de dezvoltator, cum le-a întors Storia la conectare. */
  scope: (organizationId: string) => Promise<string | null>;
  /** Aruncă la timeout sau eroare de rețea. */
  request: (organizationId: string, method: "GET" | "POST", path: string, payload?: unknown) => Promise<{ status: number; body: unknown }>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};
export type StoriaPromotionWorkerResult = { handled: number; calls: number; limited: boolean };

type Step = { calls: number; limited?: boolean };

async function sendOne(q: StoriaPromotionQueue, row: StoriaPromotionRow, pause: () => Promise<void>): Promise<Step> {
  const org = row.organization_id;
  if (!storiaScopeAllowsPromotion(await q.scope(org))) {
    await q.result(row.id, "forbidden", { message: STORIA_PROMO_FORBIDDEN });
    return { calls: 0 };
  }
  const types = await q.types(org);
  if (!types) {
    await q.result(row.id, "retry", { delaySeconds: 300, message: STORIA_PROMO_TYPES_UNAVAILABLE });
    return { calls: 0 };
  }
  const choice = checkStoriaPromotionChoice(types, row.promotion_code, row.duration_days);
  if (!choice.ok) {
    await q.result(row.id, "refused", { message: choice.message });
    return { calls: 0 };
  }
  const path = `/vas/v1/advert/${row.advert_uuid}`;
  let calls = 0;

  if (row.verify) {
    await pause();
    calls++;
    let read: { status: number; body: unknown } | null = null;
    try { read = await q.request(org, "GET", path); } catch { read = null; }
    const outcome = storiaPromotionSendOutcome(read?.status ?? null);
    if (outcome === "forbidden") { await q.result(row.id, "forbidden", { message: STORIA_PROMO_FORBIDDEN }); return { calls }; }
    if (outcome !== "ok" || !read) {
      // Fără o citire reușită nu se retrimite nimic.
      await q.result(row.id, "retry", { delaySeconds: 60 });
      return { calls, limited: outcome === "retry" };
    }
    const found = findStoriaPromotion(readVasList(read.body, row.advert_uuid), row.promotion_code, row.created_at);
    if (found) {
      await q.result(row.id, "requested", { vasUuid: found.vasUuid ?? null });
      if (found.status === "applied") {
        await q.applyEvent({
          advertUuid: row.advert_uuid, code: row.promotion_code, kind: "applied", vasUuid: found.vasUuid ?? null, transactionId: null,
          eventAt: new Date(q.now()).toISOString(), startedAt: found.createdAt ?? null, expiresAt: found.expiresAt, olxUrl: found.olxUrl, olxId: found.olxId, message: null,
        });
      }
      return { calls };
    }
    if (row.attempts >= 2) { await q.result(row.id, "unconfirmed", { message: STORIA_PROMO_UNCONFIRMED }); return { calls }; }
  }

  await pause();
  calls++;
  let sent: { status: number; body: unknown } | null = null;
  try { sent = await q.request(org, "POST", path, storiaPromotionPayload(row.promotion_code, choice.durationDays)); } catch { sent = null; }
  const outcome = storiaPromotionSendOutcome(sent?.status ?? null);
  if (outcome === "ok" && sent) {
    const ids = readStoriaPromotionResponse(sent.body);
    await q.result(row.id, "requested", ids);
  } else if (outcome === "forbidden") {
    await q.result(row.id, "forbidden", { message: STORIA_PROMO_FORBIDDEN });
  } else if (outcome === "retry") {
    await q.result(row.id, "retry", { delaySeconds: 60 });
    return { calls, limited: true };
  } else if (outcome === "unclear" || !sent) {
    await q.result(row.id, "unclear", { delaySeconds: 20 });
  } else {
    await q.result(row.id, "refused", { message: storiaPromotionRefusal(sent.status, sent.body) });
  }
  return { calls };
}

/** O rulare: cel mult `STORIA_PROMO_BATCH` unități, cu pauză între cereri; la 429 se oprește până la rularea următoare. */
export async function runStoriaPromotionWorker(q: StoriaPromotionQueue, opts: { batch?: number; budgetMs?: number; pauseMs?: number } = {}): Promise<StoriaPromotionWorkerResult> {
  const started = q.now(), batch = opts.batch ?? STORIA_PROMO_BATCH, budget = opts.budgetMs ?? STORIA_PROMO_BUDGET_MS, pauseMs = opts.pauseMs ?? STORIA_PROMO_PAUSE_MS;
  const out: StoriaPromotionWorkerResult = { handled: 0, calls: 0, limited: false };
  let called = false;
  const pause = async () => { if (called) await q.sleep(pauseMs); called = true; };
  while (out.handled < batch && q.now() - started < budget) {
    const row = await q.claim();
    if (!row) break;
    const step = await sendOne(q, row, pause);
    out.handled++;
    out.calls += step.calls;
    if (step.limited) { out.limited = true; break; }
  }
  return out;
}
