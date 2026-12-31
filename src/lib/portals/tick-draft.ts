/**
 * BF1 — bifele schimbate de agent și încă netrimise (ciorna), separate de valorile de pe server.
 *
 * Valoarea afișată și cea trimisă = ciorna, dacă există; altfel valoarea trimisă și încă neconfirmată;
 * altfel valoarea de pe server. Recitirea listei nu șterge niciodată ciorna: o intrare iese din ea doar
 * când serverul are aceeași valoare, când agentul o anulează sau când a fost trimisă și acceptată.
 * Pur, fără I/O: cardul de portaluri doar îl aplică.
 */
export type SentTick<V> = {
  value: V;
  /** Momentul trimiterii acceptate; `Infinity` cât cererea este încă pe drum. */
  sentAt: number;
  /** De când o citire mai nouă a serverului are voie să înlocuiască valoarea trimisă. */
  releasedAt?: number;
};
export type TickDraft<V> = { draft: Readonly<Record<string, V>>; sent: Readonly<Record<string, SentTick<V>>> };

export const EMPTY_TICK_DRAFT: TickDraft<never> = { draft: {}, sent: {} };
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const without = <T>(o: Readonly<Record<string, T>>, keys: readonly string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** Valoarea de pe ecran pentru o cheie. */
export function tickValue<V>(state: TickDraft<V>, key: string, server: V): V {
  if (has(state.draft, key)) return state.draft[key] as V;
  if (has(state.sent, key)) return (state.sent[key] as SentTick<V>).value;
  return server;
}

/** Toate valorile ținute local (ciorna peste cele trimise); cheile lipsă urmează serverul. */
export function tickView<V>(state: TickDraft<V>): Record<string, V> {
  return { ...Object.fromEntries(Object.entries(state.sent).map(([k, s]) => [k, s.value])), ...state.draft };
}

/** Agentul schimbă o bifă. */
export function setTick<V>(state: TickDraft<V>, key: string, value: V): TickDraft<V> {
  if (has(state.draft, key) && state.draft[key] === value) return state;
  return { ...state, draft: { ...state.draft, [key]: value } };
}

/** Agentul anulează schimbarea. */
export function clearTick<V>(state: TickDraft<V>, key: string): TickDraft<V> {
  return has(state.draft, key) ? { ...state, draft: without(state.draft, [key]) } : state;
}

/**
 * Valori trimise și acceptate: ies din ciornă (dacă agentul nu le-a schimbat între timp) și rămân
 * afișate până le confirmă serverul. `release` = orice citire mai nouă le poate înlocui imediat.
 */
export function acceptTicks<V>(state: TickDraft<V>, values: Readonly<Record<string, V>>, now: number, release = false): TickDraft<V> {
  const keys = Object.keys(values);
  if (keys.length === 0) return state;
  const done = keys.filter((k) => !has(state.draft, k) || state.draft[k] === values[k]);
  const sent = { ...state.sent };
  for (const k of keys) sent[k] = { value: values[k] as V, sentAt: now, ...(release ? { releasedAt: now } : {}) };
  return { draft: without(state.draft, done), sent };
}

/** Operațiunea s-a încheiat: următoarea citire a serverului înlocuiește valoarea trimisă. */
export function releaseTicks<V>(state: TickDraft<V>, keys: readonly string[], now: number): TickDraft<V> {
  const open = keys.filter((k) => has(state.sent, k) && (state.sent[k] as SentTick<V>).releasedAt === undefined);
  if (open.length === 0) return state;
  const sent = { ...state.sent };
  for (const k of open) sent[k] = { ...(sent[k] as SentTick<V>), releasedAt: now };
  return { ...state, sent };
}

/** Trimiterea a fost refuzată: valoarea trimisă dispare pe loc. */
export function dropSentTicks<V>(state: TickDraft<V>, keys: readonly string[]): TickDraft<V> {
  return keys.some((k) => has(state.sent, k)) ? { ...state, sent: without(state.sent, keys) } : state;
}

/** Chei trimise, neeliberate, a căror operațiune nu mai este activă după o citire a cozii făcută după trimitere. */
export function idleSentTicks<V>(state: TickDraft<V>, jobsReadAt: number, active: ReadonlySet<string>): string[] {
  return Object.entries(state.sent)
    .filter(([k, s]) => s.releasedAt === undefined && jobsReadAt > s.sentAt && !active.has(k))
    .map(([k]) => k);
}

/**
 * O citire nouă a serverului (`serverAt` = momentul ei). Atinge numai cheile din `server`:
 * scoate din ciornă ce este deja la fel pe server și din cele trimise ce a fost confirmat sau eliberat.
 * Întoarce aceeași stare când nu se schimbă nimic.
 */
export function reconcileTicks<V>(state: TickDraft<V>, server: Readonly<Record<string, V>>, serverAt: number): TickDraft<V> {
  const same = Object.keys(state.draft).filter((k) => has(server, k) && state.draft[k] === server[k]);
  const settled = Object.entries(state.sent)
    .filter(([k, s]) => has(server, k) && (s.value === server[k] || (s.releasedAt !== undefined && serverAt > s.releasedAt)))
    .map(([k]) => k);
  if (same.length === 0 && settled.length === 0) return state;
  return { draft: without(state.draft, same), sent: without(state.sent, settled) };
}
