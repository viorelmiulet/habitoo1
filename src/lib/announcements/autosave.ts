/**
 * NW2 — salvarea automată a ciornei: o singură salvare în curs, mereu cu ultima versiune, la scurt timp după
 * ultima modificare. `flush` salvează acum și spune dacă ultima versiune e salvată (testul și trimiterea îl așteaptă).
 */
export type SaveStatus = { state: "saved" | "saving" | "error"; error?: string };
export const SAVE_STATUS_LABELS: Record<SaveStatus["state"], string> = { saved: "salvată", saving: "se salvează…", error: "nu s-a salvat" };

export function createAutosaver<T>(opts: { save: (value: T) => Promise<void>; delay?: number; onStatus?: (s: SaveStatus) => void }) {
  let latest: T | undefined, dirty = false, failed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let status: SaveStatus = { state: "saved" };
  const set = (s: SaveStatus) => { status = s; opts.onStatus?.(s); };
  const stop = () => { if (timer) clearTimeout(timer); timer = null; };

  async function flush(): Promise<boolean> {
    stop();
    if (running) { await running; return dirty ? flush() : !failed; }
    if (!dirty && !failed) return true;
    const value = latest as T;
    dirty = false;
    set({ state: "saving" });
    running = opts.save(value).then(
      () => { failed = false; if (!dirty) set({ state: "saved" }); },
      (e: unknown) => { failed = true; if (!dirty) set({ state: "error", error: e instanceof Error && e.message ? e.message : "Ciorna nu a putut fi salvată." }); },
    ).finally(() => { running = null; });
    await running;
    return dirty ? flush() : !failed;
  }
  return {
    /** O modificare: se salvează după `delay` ms de liniște. */
    change(value: T) {
      latest = value; dirty = true;
      set({ state: "saving" });
      stop();
      timer = setTimeout(() => { void flush(); }, opts.delay ?? 800);
    },
    flush,
    status: () => status,
    /** Mai e ceva nesalvat (în așteptare, în curs sau eșuat). */
    unsaved: () => dirty || failed || running !== null,
    dispose: stop,
  };
}
export type Autosaver<T> = ReturnType<typeof createAutosaver<T>>;
