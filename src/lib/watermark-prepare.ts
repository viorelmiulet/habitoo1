/**
 * Pregătirea copiilor cu watermark în pași mici și durabili (reguli pure).
 *
 * Generarea unei copii costă CPU și memorie (decodare + codare JPEG în JS pur),
 * deci o galerie întreagă nu se generează niciodată într-o singură invocare:
 * fiecare pas face cel mult `WATERMARK_STEP_SIZE` poze, una după alta, iar
 * progresul este însăși copia salvată în storage (reluarea sare ce există).
 *
 * La trimitere nu se folosește niciodată originalul când watermark-ul e activ:
 * poza negenerată amână anunțul („poze în pregătire”), iar poza care nu poate
 * primi watermark (format/dimensiune) se omite cu avertisment.
 */
import { isWatermarkActive, watermarkedPath, type WatermarkConfig } from "@/lib/watermark";

/** Poze generate într-un pas (secvențial). */
export const WATERMARK_STEP_SIZE = 4;
/** Poze generate cel mult într-o invocare a workerului de pregătire. */
export const WATERMARK_MAX_PER_INVOCATION = 12;
/** Pași consecutivi fără progres după care jobul de pregătire se închide cu eroare. */
export const WATERMARK_MAX_STALLED_STEPS = 5;
/** Pauza până la reluarea automată a publicării amânate. */
export const WATERMARK_PENDING_RETRY_MS = 120_000;
/** Reluări automate ale unei publicări amânate (≈ 40 de minute). */
export const WATERMARK_PENDING_MAX_ATTEMPTS = 20;

export const WATERMARK_PENDING_CODE = "WATERMARK_PENDING";
export const WATERMARK_PENDING_LABEL = "Poze în pregătire";
export const WATERMARK_PENDING_MESSAGE =
  `${WATERMARK_PENDING_LABEL}: copiile cu watermark se generează în fundal, iar publicarea se reia automat.`;
export const WATERMARK_PENDING_FINAL_MESSAGE =
  "Copiile cu watermark ale fotografiilor nu au putut fi pregătite; anunțul nu a fost trimis. Reia actualizarea.";

/** Aruncată de pregătirea galeriei când mai lipsesc copii: anunțul se amână. */
export class WatermarkPendingError extends Error {
  constructor() { super(WATERMARK_PENDING_MESSAGE); this.name = "WatermarkPendingError"; }
}

export function isWatermarkPending(input: { code?: string | null; message?: string | null }): boolean {
  return input.code === WATERMARK_PENDING_CODE || (input.message ?? "").includes(WATERMARK_PENDING_LABEL);
}

export function watermarkOmittedWarning(count: number): string {
  return count === 1
    ? "O fotografie nu poate primi watermark (format sau dimensiune) și nu a fost trimisă."
    : `${count} fotografii nu pot primi watermark (format sau dimensiune) și nu au fost trimise.`;
}

/** Împarte galeria în pași de câte `size` poze, în ordinea primită. */
export function splitIntoSteps<T>(items: readonly T[], size: number = WATERMARK_STEP_SIZE): T[][] {
  const n = Math.max(1, Math.floor(size));
  const steps: T[][] = [];
  for (let i = 0; i < items.length; i += n) steps.push(items.slice(i, i + n));
  return steps;
}

export type WatermarkPlan = {
  /** Sursă → copia existentă. */
  ready: Record<string, string>;
  /** Sursele care nu pot primi watermark: se omit, nu se trimit ca original. */
  unsupported: string[];
  /** Sursele fără copie, în ordinea galeriei. */
  missing: string[];
};

/** Starea galeriei față de copiile existente; fără efecte. */
export function planWatermarkGallery(input: {
  paths: readonly string[];
  cfg: WatermarkConfig;
  existing: ReadonlySet<string>;
  unsupported?: ReadonlySet<string> | readonly string[];
}): WatermarkPlan {
  const skip = new Set(input.unsupported ?? []);
  const plan: WatermarkPlan = { ready: {}, unsupported: [], missing: [] };
  for (const path of [...new Set(input.paths)]) {
    const target = watermarkedPath(path, input.cfg);
    if (input.existing.has(target)) plan.ready[path] = target;
    else if (skip.has(path)) plan.unsupported.push(path);
    else plan.missing.push(path);
  }
  return plan;
}

export type WatermarkCopyStatus = "ready" | "unsupported" | "failed";

export type WatermarkStepDeps = {
  /** Copiile existente (căi `watermarked/...`) pentru sursele date. */
  existing: (paths: string[], cfg: WatermarkConfig) => Promise<Set<string>>;
  /** Generează și salvează o copie; `failed` = temporar, se reia. */
  generate: (path: string, cfg: WatermarkConfig) => Promise<WatermarkCopyStatus>;
};

export type WatermarkStepResult = WatermarkPlan & {
  generated: number;
  failed: number;
};

/**
 * Un pas: cel mult `limit` copii lipsă, una după alta. Întoarce planul după pas
 * (`missing` = ce a rămas pentru pașii următori). Întrerupt la mijloc, pasul
 * următor pleacă de la copiile deja salvate.
 */
export async function runWatermarkStep(deps: WatermarkStepDeps, input: {
  paths: readonly string[];
  cfg: WatermarkConfig;
  unsupported?: readonly string[];
  limit?: number;
}): Promise<WatermarkStepResult> {
  const paths = [...new Set(input.paths)];
  const plan = planWatermarkGallery({
    paths, cfg: input.cfg,
    existing: await deps.existing(paths, input.cfg),
    unsupported: input.unsupported ?? [],
  });
  const limit = Math.max(0, input.limit ?? WATERMARK_STEP_SIZE);
  const todo = plan.missing.slice(0, limit);
  const left = plan.missing.slice(limit);
  let generated = 0;
  let failed = 0;
  const stillMissing: string[] = [];
  for (const path of todo) {
    let status: WatermarkCopyStatus;
    try { status = await deps.generate(path, input.cfg); } catch { status = "failed"; }
    if (status === "ready") { plan.ready[path] = watermarkedPath(path, input.cfg); generated += 1; }
    else if (status === "unsupported") plan.unsupported.push(path);
    else { stillMissing.push(path); failed += 1; }
  }
  return { ...plan, missing: [...stillMissing, ...left], generated, failed };
}

export type GalleryForSend =
  /** Watermark oprit sau inaplicabil: se trimit originalele, ca până acum. */
  | { status: "inactive" }
  /** Toate copiile sunt gata: `targets` sursă → copie; `omitted` nu se trimit. */
  | { status: "ready"; targets: Record<string, string>; omitted: string[] }
  /** Lipsesc copii: anunțul se amână; nu se trimite nimic. */
  | { status: "pending"; ready: number; total: number };

/** Decizia la trimitere: niciodată originalul când watermark-ul e activ. */
export function galleryForSend(cfg: WatermarkConfig, step: WatermarkPlan | null, total: number): GalleryForSend {
  if (!isWatermarkActive(cfg) || !cfg.logoPath) return { status: "inactive" };
  if (!step) return { status: "pending", ready: 0, total };
  if (step.missing.length > 0) return { status: "pending", ready: Object.keys(step.ready).length, total };
  return { status: "ready", targets: step.ready, omitted: step.unsupported };
}
