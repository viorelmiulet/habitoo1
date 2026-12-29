/**
 * Salvarea unui anunț la o blocare de scurtă durată în baza de date (alt proces ține rândul sau interogarea a fost
 * oprită la limita de timp). Pur și sigur în browser. Scrierea se reîncearcă singură o dată; o încercare respinsă de
 * baza de date nu a scris nimic, deci a doua nu dublează nimic. Dacă nici a doua nu reușește, agentul vede
 * `PROPERTY_NOT_SAVED_MESSAGE`, iar formularul rămâne cum l-a completat.
 */

export const PROPERTY_NOT_SAVED_MESSAGE = "Anunțul nu a fost salvat. Modificările tale sunt încă pe ecran; apasă din nou Salvează.";
export const PROPERTY_SAVE_RETRY_DELAY_MS = 700;
export const UNSAVED_EDITS_QUESTION = "Ai modificări nesalvate la acest anunț. Părăsești pagina fără să le salvezi?";

/** 55P03 = rând blocat (lock timeout), 57014 = interogare oprită la limita de timp, 40P01 = blocaj reciproc. */
const SHORT_BLOCK_CODES = new Set(["55P03", "57014", "40P01"]);
const SHORT_BLOCK_TEXT = /statement timeout|lock timeout|canceling statement|could not obtain lock|deadlock detected/i;

export function isShortBlockError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === "string") return SHORT_BLOCK_TEXT.test(error);
  if (typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown };
  return (typeof e.code === "string" && SHORT_BLOCK_CODES.has(e.code)) || (typeof e.message === "string" && SHORT_BLOCK_TEXT.test(e.message));
}

export type PropertyWriteOptions = { sleep?: (ms: number) => Promise<void> };

/**
 * Rulează scrierea `write` (răspuns cu câmpul `error`, forma bazei de date, sau eroare aruncată). La o blocare scurtă
 * așteaptă puțin și mai încearcă o singură dată; dacă și a doua se blochează, aruncă `PROPERTY_NOT_SAVED_MESSAGE`.
 * Orice altă eroare trece neschimbată, fără reîncercare.
 */
export async function writePropertyWithRetry<T>(write: () => PromiseLike<T> | T, options: PropertyWriteOptions = {}): Promise<T> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 0; ; attempt += 1) {
    let failure: unknown;
    try {
      const result = await write();
      failure = result && typeof result === "object" ? (result as { error?: unknown }).error : null;
      if (!failure) return result;
    } catch (e) {
      failure = e;
    }
    if (!isShortBlockError(failure)) throw failure;
    if (attempt >= 1) throw new Error(PROPERTY_NOT_SAVED_MESSAGE);
    await sleep(PROPERTY_SAVE_RETRY_DELAY_MS);
  }
}

/** Amprenta formularului de editare: aceleași câmpuri care pleacă la salvare, plus agentul ales. */
export function editFormSnapshot(patch: Record<string, unknown>, agent: string): string {
  const sorted = Object.fromEntries(Object.keys(patch).sort().map((key) => [key, patch[key] ?? null]));
  return JSON.stringify([sorted, agent]);
}

/** Modificări nesalvate: formularul este deschis și nu mai arată ca la deschidere. */
export function hasUnsavedEdits(editing: boolean, opened: string | null, current: string | null): boolean {
  return editing && opened !== null && current !== null && opened !== current;
}

/** „Publică” cu formularul deschis: întâi salvarea câmpurilor; dacă ea eșuează, publicarea nu pornește. */
export async function publishAfterSavingEdits<T>(steps: {
  editing: boolean;
  saveEdits: () => Promise<string[]>;
  publish: () => Promise<T>;
}): Promise<{ warnings: string[]; result: T }> {
  const warnings = steps.editing ? await steps.saveEdits() : [];
  return { warnings, result: await steps.publish() };
}
