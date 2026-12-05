/**
 * Coada durabilă `watermark_prepare_jobs`: copiile cu watermark se generează în
 * pași mici, cu reluare. Folosită de workerul armat (`/api/public/cron/watermark-prepare`)
 * și de adaptoarele care trimit fișiere sau adrese directe din storage.
 */
import { isImageFeedEligible } from "@/lib/site-feed/mapper";
import { WATERMARK_ORG_COLUMNS, isWatermarkActive, watermarkFromOrg, type WatermarkConfig } from "@/lib/watermark";
import {
  WATERMARK_MAX_PER_INVOCATION,
  WATERMARK_STEP_SIZE,
  galleryForSend,
  runWatermarkStep,
  type GalleryForSend,
  type WatermarkStepDeps,
} from "@/lib/watermark-prepare";

const MEDIA_BUCKET = "property-media";
export const WATERMARK_PREPARE_LEASE_SECONDS = 120;
export const WATERMARK_PREPARE_BUDGET_MS = 20_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

const dirOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/** Copiile existente, citite cu câte o listare pe folder (nu câte o cerere pe poză). */
export async function listWatermarkedCopies(admin: Admin, paths: string[], cfg: WatermarkConfig): Promise<Set<string>> {
  const { watermarkedPath } = await import("@/lib/watermark");
  const dirs = [...new Set(paths.map((p) => dirOf(watermarkedPath(p, cfg))))];
  const found = new Set<string>();
  await Promise.all(dirs.map(async (dir) => {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await admin.storage.from(MEDIA_BUCKET).list(dir, { limit: 1000, offset });
      if (error) throw new Error("Copiile cu watermark nu au putut fi citite din storage.");
      for (const item of data ?? []) if (item?.name) found.add(`${dir}/${item.name}`);
      if ((data ?? []).length < 1000) break;
    }
  }));
  return found;
}

export function realWatermarkStepDeps(admin: Admin): WatermarkStepDeps {
  const cache = {};
  return {
    existing: (paths, cfg) => listWatermarkedCopies(admin, paths, cfg),
    generate: async (path, cfg) => {
      const { generateWatermarkedCopy } = await import("@/lib/watermark.server");
      return generateWatermarkedCopy(admin, path, cfg, cache);
    },
  };
}

async function readUnsupported(admin: Admin, propertyId: string): Promise<string[]> {
  const { data } = await admin.from("watermark_prepare_jobs").select("unsupported_paths").eq("property_id", propertyId).maybeSingle();
  return ((data?.unsupported_paths ?? []) as string[]).filter((p) => typeof p === "string");
}

/**
 * Galeria pentru o trimitere: folosește copiile gata făcute, generează cel mult
 * un pas mic, iar dacă mai lipsesc copii pune proprietatea în coada durabilă și
 * întoarce `pending`. Nu întoarce niciodată originalul când watermark-ul e activ.
 */
export async function prepareGalleryForSend(admin: Admin, input: {
  organizationId: string;
  propertyId: string;
  paths: string[];
  cfg: WatermarkConfig;
  inlineLimit?: number;
}, deps: WatermarkStepDeps = realWatermarkStepDeps(admin)): Promise<GalleryForSend> {
  if (!isWatermarkActive(input.cfg) || !input.cfg.logoPath) return { status: "inactive" };
  const paths = [...new Set(input.paths)];
  if (paths.length === 0) return { status: "ready", targets: {}, omitted: [] };
  const known = await readUnsupported(admin, input.propertyId).catch(() => [] as string[]);
  const step = await runWatermarkStep(deps, {
    paths, cfg: input.cfg, unsupported: known, limit: input.inlineLimit ?? WATERMARK_STEP_SIZE,
  });
  const result = galleryForSend(input.cfg, step, paths.length);
  if (result.status === "pending") {
    const { error } = await admin.rpc("watermark_prepare_enqueue", {
      _organization_id: input.organizationId, _property_ids: [input.propertyId],
    });
    if (error) console.error("[watermark-prepare] înscrierea în coadă a eșuat");
  }
  const fresh = step.unsupported.filter((p) => !known.includes(p));
  if (fresh.length) {
    await admin.from("watermark_prepare_jobs").upsert({
      property_id: input.propertyId, organization_id: input.organizationId,
      unsupported_paths: [...new Set([...known, ...step.unsupported])],
      ...(result.status === "pending" ? {} : { status: "done" }),
      updated_at: new Date().toISOString(),
    }, { onConflict: "property_id" }).then(() => undefined, () => undefined);
  }
  return result;
}

type PrepareJob = { property_id: string; organization_id: string; unsupported_paths: string[] | null };

/** Un pas pentru un job preluat; salvează progresul și eliberează jobul. */
export async function runWatermarkPrepareJob(admin: Admin, job: PrepareJob, deps: WatermarkStepDeps, limit: number): Promise<{ generated: number; remaining: number }> {
  const [{ data: org }, { data: property }, { data: rows }] = await Promise.all([
    admin.from("organizations").select(WATERMARK_ORG_COLUMNS).eq("id", job.organization_id).maybeSingle(),
    admin.from("properties").select("id,deleted_at").eq("id", job.property_id).maybeSingle(),
    admin.from("property_images").select("storage_path,include_in_publish,is_confidential,url")
      .eq("organization_id", job.organization_id).eq("property_id", job.property_id).order("position", { ascending: true }),
  ]);
  const cfg = watermarkFromOrg(org ?? null);
  const finish = async (patch: Record<string, unknown>) => {
    await admin.from("watermark_prepare_jobs")
      .update({ locked_until: null, updated_at: new Date().toISOString(), ...patch })
      .eq("property_id", job.property_id);
  };
  // Watermark oprit între timp sau proprietate ștearsă: nimic de pregătit.
  if (!isWatermarkActive(cfg) || !cfg.logoPath || !property || property.deleted_at) {
    await finish({ status: "done", attempts: 0, last_error: null });
    return { generated: 0, remaining: 0 };
  }
  const paths = ((rows ?? []) as { storage_path: string | null }[])
    .filter((r) => isImageFeedEligible(r as never) && !!r.storage_path)
    .map((r) => r.storage_path as string);
  const step = await runWatermarkStep(deps, { paths, cfg, unsupported: job.unsupported_paths ?? [], limit });
  const remaining = step.missing.length;
  await finish({
    total_count: new Set(paths).size,
    ready_count: Object.keys(step.ready).length,
    unsupported_paths: step.unsupported,
    ...(remaining === 0 ? { status: "done", attempts: 0, last_error: null } : {}),
    // Progres = contorul pașilor fără rezultat pornește de la zero.
    ...(remaining > 0 && step.generated > 0 ? { attempts: 0, last_error: null } : {}),
    ...(remaining > 0 && step.generated === 0 ? { last_error: "Copiile nu au putut fi generate la acest pas." } : {}),
  });
  return { generated: step.generated, remaining };
}

/** Workerul: pași mici, unul după altul, în limita de poze și timp a unei invocări. */
export async function runWatermarkPrepareWorker(admin: Admin, opts: {
  deps?: WatermarkStepDeps; budgetMs?: number; maxPhotos?: number; stepSize?: number; now?: () => number;
} = {}): Promise<{ steps: number; generated: number }> {
  const now = opts.now ?? Date.now;
  const started = now();
  const budget = opts.budgetMs ?? WATERMARK_PREPARE_BUDGET_MS;
  const maxPhotos = opts.maxPhotos ?? WATERMARK_MAX_PER_INVOCATION;
  const stepSize = opts.stepSize ?? WATERMARK_STEP_SIZE;
  const deps = opts.deps ?? realWatermarkStepDeps(admin);
  const stats = { steps: 0, generated: 0 };
  while (now() - started < budget && stats.generated < maxPhotos) {
    const { data, error } = await admin.rpc("claim_watermark_prepare_jobs", { _limit: 1, _lease_seconds: WATERMARK_PREPARE_LEASE_SECONDS });
    if (error) throw new Error("Coada de pregătire a pozelor nu a putut fi citită.");
    const job = ((data ?? []) as PrepareJob[])[0];
    if (!job) break;
    stats.steps += 1;
    try {
      const r = await runWatermarkPrepareJob(admin, job, deps, Math.min(stepSize, maxPhotos - stats.generated));
      stats.generated += r.generated;
      // Un job fără progres rămâne în coadă pentru tick-ul următor; nu îl reluăm în buclă.
      if (r.generated === 0 && r.remaining > 0) break;
    } catch (error) {
      console.error("[watermark-prepare] pas eșuat", String(error).slice(0, 200));
      await admin.from("watermark_prepare_jobs").update({ locked_until: null, last_error: "Pasul de pregătire a eșuat." }).eq("property_id", job.property_id).then(() => undefined, () => undefined);
      break;
    }
  }
  return stats;
}
