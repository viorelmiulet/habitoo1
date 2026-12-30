import { describe, expect, test } from "bun:test";

import { homeFigures, NO_FIGURE } from "./home";
import type { Viewing } from "./schedule";
import { tickViewing, todayParts, VIEWING_NOT_SAVED, VIEWING_TICKED, VIEWING_UNDO } from "./today";

const NOW = new Date(2026, 11, 29, 12, 0);
const viewing = (id: string, hour: number, done = false, day = 29): Viewing => ({ id, at: new Date(2026, 11, day, hour, 0), title: "Vizionare", done, property: null, person: null });
type Shown = { message: string; kind?: "error"; action?: { label: string; onPress: () => void } };

function deps(fail = false) {
  const calls: [string, boolean][] = [];
  const shown: Shown[] = [];
  return {
    calls,
    shown,
    deps: {
      setViewingDone: (id: string, done: boolean) => {
        calls.push([id, done]);
        return fail ? Promise.reject(new Error("fără internet")) : Promise.resolve();
      },
      show: (toast: Shown) => void shown.push(toast),
      problemText: (_error: unknown, fallback: string) => fallback,
    },
  };
}

describe("ecranul „Astăzi”", () => {
  test("următoarea vizionare stă sus, restul zilei dedesubt", () => {
    const parts = todayParts([viewing("a", 9, true), viewing("b", 14), viewing("c", 16), viewing("d", 10, false, 30)], NOW);
    expect(parts.next?.id).toBe("b");
    expect(parts.rest.map((v) => v.id)).toEqual(["a", "c"]);
    expect(parts.allAhead).toBe(false);
    expect(parts.hasToday).toBe(true);
    expect(parts.count).toBe(3);
  });

  test("când tot ce rămâne e înainte, lista e „Mai târziu azi”; o zi goală nu are nimic", () => {
    expect(todayParts([viewing("b", 14), viewing("c", 16)], NOW)).toMatchObject({ allAhead: true, count: 2 });
    const empty = todayParts([viewing("d", 10, false, 30)], NOW);
    expect(empty).toMatchObject({ rest: [], hasToday: false, count: 0 });
    expect(empty.next?.id).toBe("d");
  });

  test("bifarea salvează pe loc și oferă „Anulează”, care scoate bifa", async () => {
    const t = deps();
    await tickViewing("v1", true, t.deps);
    expect(t.calls).toEqual([["v1", true]]);
    expect(t.shown).toHaveLength(1);
    expect(t.shown[0]?.message).toBe(VIEWING_TICKED);
    expect(t.shown[0]?.action?.label).toBe(VIEWING_UNDO);
    t.shown[0]?.action?.onPress();
    expect(t.calls).toEqual([["v1", true], ["v1", false]]);
  });

  test("scoaterea bifei salvează și nu arată nimic", async () => {
    const t = deps();
    await tickViewing("v1", false, t.deps);
    expect(t.calls).toEqual([["v1", false]]);
    expect(t.shown).toEqual([]);
  });

  test("o salvare eșuată spune asta și nu oferă anulare", async () => {
    const t = deps(true);
    await tickViewing("v1", true, t.deps);
    expect(t.shown).toEqual([{ message: VIEWING_NOT_SAVED, kind: "error" }]);
  });
});

describe("cifrele de pe Acasă", () => {
  const ready = { state: "ready" as const, countsReady: true, newLeads: 4, toSign: 1, viewingsToday: 2 };
  const values = (input: Parameters<typeof homeFigures>[0]) => homeFigures(input).map((figure) => figure.value);

  test("cele trei cifre, în ordinea și cu vorbele din model, fiecare cu ecranul ei", () => {
    expect(homeFigures(ready).map((f) => [f.value, f.label, f.pathname])).toEqual([["4", "lead-uri noi", "/leads"], ["2", "vizionări azi", "/today"], ["1", "de semnat", "/contracts"]]);
    expect(homeFigures(ready)[1]?.said).toBe("2 vizionări azi. Deschide Astăzi");
  });

  test("cât se încarcă, toate arată „–”", () => {
    expect(NO_FIGURE).toBe("–");
    expect(values({ state: "loading", countsReady: false, newLeads: 0, toSign: undefined, viewingsToday: 0 })).toEqual(["–", "–", "–"]);
    // Numărătorile au venit, vizionările încă nu.
    expect(values({ ...ready, state: "loading" })).toEqual(["4", "–", "1"]);
  });

  test("la eroare cifrele arată „–”, dar deschid în continuare ecranele lor", () => {
    const failed = homeFigures({ state: "error", countsReady: false, newLeads: 0, toSign: null, viewingsToday: 0 });
    expect(failed.map((f) => f.value)).toEqual(["–", "–", "–"]);
    expect(failed.map((f) => f.pathname)).toEqual(["/leads", "/today", "/contracts"]);
    expect(values({ ...ready, state: "unavailable" })).toEqual(["4", "–", "1"]);
    expect(values({ ...ready, newLeads: Number.NaN, toSign: -1 })).toEqual(["–", "2", "–"]);
  });

  test("zero este o cifră, nu o lipsă", () => {
    expect(values({ state: "ready", countsReady: true, newLeads: 0, toSign: 0, viewingsToday: 0 })).toEqual(["0", "0", "0"]);
  });

  test("un server vechi nu trimite „de semnat”: cifra arată „–”, celelalte rămân", () => {
    const old = homeFigures({ state: "ready", countsReady: true, newLeads: 3, viewingsToday: 1 });
    expect(old.map((f) => f.value)).toEqual(["3", "1", "–"]);
    expect(old[2]).toMatchObject({ pathname: "/contracts", said: "Număr necunoscut de semnat. Deschide Contracte" });
    expect(values({ ...ready, toSign: null })).toEqual(["4", "2", "–"]);
  });
});
