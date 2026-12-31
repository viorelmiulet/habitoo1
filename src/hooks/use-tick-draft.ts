import { useCallback, useMemo, useState } from "react";
import {
  EMPTY_TICK_DRAFT, acceptTicks, clearTick, dropSentTicks, reconcileTicks, releaseTicks, setTick, tickValue, tickView,
  type TickDraft,
} from "@/lib/portals/tick-draft";

/**
 * BF1 — ciorna bifelor unui card, legată de `scope` (proprietatea): schimbarea lui o golește pe loc,
 * fără un efect care ar lăsa o clipă bifele altei proprietăți pe ecran.
 */
export function useTickDraft<V>(scope: string) {
  const [box, setBox] = useState<{ scope: string; state: TickDraft<V> }>({ scope, state: EMPTY_TICK_DRAFT });
  const state: TickDraft<V> = box.scope === scope ? box.state : EMPTY_TICK_DRAFT;
  const update = useCallback((change: (current: TickDraft<V>) => TickDraft<V>) => {
    setBox((previous) => {
      const base: TickDraft<V> = previous.scope === scope ? previous.state : EMPTY_TICK_DRAFT;
      const next = change(base);
      return next === base && previous.scope === scope ? previous : { scope, state: next };
    });
  }, [scope]);
  const view = useMemo(() => tickView(state), [state]);
  const set = useCallback((key: string, value: V) => update((s) => setTick(s, key, value)), [update]);
  const clear = useCallback((key: string) => update((s) => clearTick(s, key)), [update]);
  const accept = useCallback((values: Record<string, V>, now: number, release = false) => update((s) => acceptTicks(s, values, now, release)), [update]);
  const release = useCallback((keys: readonly string[], now: number) => update((s) => releaseTicks(s, keys, now)), [update]);
  const dropSent = useCallback((keys: readonly string[]) => update((s) => dropSentTicks(s, keys)), [update]);
  const reconcile = useCallback((server: Record<string, V>, serverAt: number) => update((s) => reconcileTicks(s, server, serverAt)), [update]);
  const value = useCallback(<T extends V>(key: string, server: T): T => tickValue<V>(state, key, server) as T, [state]);
  return { state, view, value, set, clear, accept, release, dropSent, reconcile };
}
