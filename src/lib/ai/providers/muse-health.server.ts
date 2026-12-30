/**
 * MU3 — ce se întâmplă când Meta refuză cheia sau se termină creditul (401, 402, 403) cu Muse pornit.
 *
 * Cererea refuzată trece pe Gemini prin `withAiProviderFallback` (o singură dată, ca la erorile trecătoare). După
 * `MUSE_REFUSALS_BEFORE_PAUSE` refuzuri la rând, cererile merg direct la Gemini `MUSE_PAUSE_MS`, apoi Muse se încearcă
 * din nou. Setarea salvată (`ai_model_settings.text_provider`) nu se schimbă niciodată de aici.
 *
 * Starea stă în `ai_provider_health` (funcțiile `ai_muse_refusal` / `ai_muse_success`), fiindcă serverul rulează în mai
 * multe instanțe; notificarea zilnică a superadminului se face tot acolo. Dacă baza nu răspunde, numărătoarea
 * continuă în memorie, deci cererea nu cade niciodată din cauza acestei evidențe. Nu se păstrează chei sau texte.
 */
import { MUSE_PAUSE_MS, MUSE_REFUSALS_BEFORE_PAUSE, type MuseRefusalStatus } from "./models";

export type MuseHealth = { refusals: number; pausedUntil: number | null; lastStatus: number | null; lastRefusedAt: number | null };
export type MuseHealthStore = {
  read(): Promise<MuseHealth | null>;
  refusal(status: MuseRefusalStatus): Promise<MuseHealth>;
  success(): Promise<void>;
};

export const MUSE_HEALTH_TTL_MS = 30_000;
const EMPTY: MuseHealth = { refusals: 0, pausedUntil: null, lastStatus: null, lastRefusedAt: null };

const at = (value: unknown): number | null => {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};
const fromRow = (row: Record<string, unknown> | null | undefined): MuseHealth | null =>
  row
    ? { refusals: Number(row["refusals"]) || 0, pausedUntil: at(row["paused_until"]), lastStatus: typeof row["last_status"] === "number" ? row["last_status"] : null, lastRefusedAt: at(row["last_refused_at"]) }
    : null;

type Db = {
  from(table: string): { select(columns: string): { eq(column: string, value: string): { maybeSingle(): Promise<{ data: Record<string, unknown> | null; error: unknown }> } } };
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
};
async function db(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

const defaultStore: MuseHealthStore = {
  async read() {
    const { data, error } = await (await db()).from("ai_provider_health").select("refusals,paused_until,last_status,last_refused_at").eq("provider", "muse").maybeSingle();
    if (error) throw error;
    return fromRow(data);
  },
  async refusal(status) {
    const { data, error } = await (await db()).rpc("ai_muse_refusal", { _status: status });
    if (error) throw error;
    const health = fromRow(data as Record<string, unknown> | null);
    if (!health) throw new Error("ai_muse_refusal: răspuns gol");
    return health;
  },
  async success() {
    const { error } = await (await db()).rpc("ai_muse_success");
    if (error) throw error;
  },
};

let store: MuseHealthStore = defaultStore;
let state: MuseHealth = { ...EMPTY };
let readAt = 0;

/** Doar pentru teste: înlocuiește evidența din baza de date și șterge starea din memorie. */
export function setMuseHealthStore(next: MuseHealthStore | null): void {
  store = next ?? defaultStore;
  state = { ...EMPTY };
  readAt = 0;
}

const failed = (what: string, error: unknown) => console.error(`[ai] muse: ${what} nu a putut fi înregistrat`, (error as Error)?.message ?? "");

/** Starea curentă, recitită din bază cel mult o dată la `MUSE_HEALTH_TTL_MS`. Nu aruncă niciodată. */
export async function museHealthNow(): Promise<MuseHealth> {
  if (!readAt || Date.now() - readAt >= MUSE_HEALTH_TTL_MS) {
    readAt = Date.now();
    try {
      state = (await store.read()) ?? { ...EMPTY };
    } catch (error) {
      failed("starea", error);
    }
  }
  return state;
}

/** Pauza este încă în curs: cererile merg direct la Gemini. */
export const museIsPaused = (health: MuseHealth, now = Date.now()): boolean => health.pausedUntil !== null && health.pausedUntil > now;

/** Un refuz de la Meta (401, 402, 403). Întoarce starea de după el. */
export async function recordMuseRefusal(status: MuseRefusalStatus): Promise<MuseHealth> {
  const now = Date.now();
  const refusals = state.refusals + 1;
  state = {
    refusals,
    lastStatus: status,
    lastRefusedAt: now,
    pausedUntil: refusals >= MUSE_REFUSALS_BEFORE_PAUSE ? (museIsPaused(state, now) ? state.pausedUntil : now + MUSE_PAUSE_MS) : state.pausedUntil,
  };
  try {
    state = await store.refusal(status);
    readAt = now;
  } catch (error) {
    failed("refuzul", error);
  }
  return state;
}

/** Un răspuns reușit de la Muse șterge numărătoarea; fără refuzuri cunoscute nu scrie nimic. */
export async function recordMuseSuccess(): Promise<void> {
  if (state.refusals === 0 && state.pausedUntil === null) return;
  await clearMuseRefusals();
}

/** Șterge numărătoarea și pauza (răspuns reușit sau test reușit din SuperAdmin). */
export async function clearMuseRefusals(): Promise<void> {
  state = { ...state, refusals: 0, pausedUntil: null };
  try {
    await store.success();
    readAt = Date.now();
  } catch (error) {
    failed("răspunsul reușit", error);
  }
}
