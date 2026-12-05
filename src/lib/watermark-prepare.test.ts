import { describe, expect, it, vi } from "vitest";
import { watermarkedPath, type WatermarkConfig } from "@/lib/watermark";
import {
  WATERMARK_PENDING_MAX_ATTEMPTS,
  WATERMARK_PENDING_MESSAGE,
  WATERMARK_PENDING_RETRY_MS,
  WATERMARK_STEP_SIZE,
  WatermarkPendingError,
  galleryForSend,
  isWatermarkPending,
  runWatermarkStep,
  splitIntoSteps,
  type WatermarkCopyStatus,
  type WatermarkStepDeps,
} from "@/lib/watermark-prepare";
import { prepareGalleryForSend, runWatermarkPrepareWorker } from "@/lib/watermark-prepare.server";
import { directHomedirectImages } from "@/lib/portals/homedirect/images.server";
import { decideJobResult } from "@/lib/portals/publish-jobs.server";

const cfg: WatermarkConfig = { enabled: true, logoPath: "org/logo.png", position: "center", scalePercent: 35, opacityPercent: 20, marginPercent: 4 };
const off: WatermarkConfig = { ...cfg, enabled: false };
const gallery = (n: number) => Array.from({ length: n }, (_, i) => `org/prop/foto-${String(i + 1).padStart(2, "0")}.jpg`);

/** Storage simulat: copiile salvate supraviețuiesc între pași și invocări. */
function fakeStorage(opts: { unsupported?: string[]; failOnce?: string[]; dieAfter?: number } = {}) {
  const saved = new Set<string>();
  const failed = new Set<string>();
  let running = 0;
  let maxParallel = 0;
  let generatedThisRun = 0;
  const deps: WatermarkStepDeps = {
    existing: async () => new Set(saved),
    generate: async (path, c): Promise<WatermarkCopyStatus> => {
      running += 1; maxParallel = Math.max(maxParallel, running);
      await Promise.resolve();
      running -= 1;
      if (opts.dieAfter !== undefined && generatedThisRun >= opts.dieAfter) throw new Error("worker oprit");
      if (opts.unsupported?.includes(path)) return "unsupported";
      if (opts.failOnce?.includes(path) && !failed.has(path)) { failed.add(path); return "failed"; }
      saved.add(watermarkedPath(path, c)); generatedThisRun += 1;
      return "ready";
    },
  };
  return { deps, saved, parallel: () => maxParallel, newRun: () => { generatedThisRun = 0; } };
}

describe("împărțirea în pași", () => {
  it("împarte o galerie de 30 de poze în pași de câte 4, în ordine", () => {
    const steps = splitIntoSteps(gallery(30));
    expect(steps.map((s) => s.length)).toEqual([4, 4, 4, 4, 4, 4, 4, 2]);
    expect(steps.flat()).toEqual(gallery(30));
  });

  it("un pas generează cel mult 4 copii, una după alta", async () => {
    const s = fakeStorage();
    const r = await runWatermarkStep(s.deps, { paths: gallery(30), cfg });
    expect(r.generated).toBe(WATERMARK_STEP_SIZE);
    expect(r.missing).toHaveLength(26);
    expect(s.saved.size).toBe(4);
    expect(s.parallel()).toBe(1);
  });

  it("galeria de 30 de poze se termină în 8 pași și nu regenerează ce există", async () => {
    const s = fakeStorage();
    const generate = vi.spyOn(s.deps, "generate");
    let steps = 0;
    for (;;) {
      steps += 1;
      const r = await runWatermarkStep(s.deps, { paths: gallery(30), cfg });
      if (r.missing.length === 0) break;
    }
    expect(steps).toBe(8);
    expect(generate).toHaveBeenCalledTimes(30);
    expect(s.saved.size).toBe(30);
  });
});

describe("reluare după întrerupere", () => {
  it("pasul întrerupt la mijloc păstrează copiile salvate; următorul continuă de acolo", async () => {
    const s = fakeStorage({ dieAfter: 2 });
    const first = await runWatermarkStep(s.deps, { paths: gallery(10), cfg });
    expect(first.generated).toBe(2);
    expect(first.failed).toBe(2);
    expect(first.missing).toHaveLength(8);
    s.newRun();
    const generate = vi.spyOn(s.deps, "generate");
    const second = await runWatermarkStep(s.deps, { paths: gallery(10), cfg });
    expect(generate.mock.calls.map((c) => c[0])).toEqual(gallery(10).slice(2, 6));
    // Și al doilea pas e întrerupt după două copii: progresul se adună, nimic nu se reface.
    expect(Object.keys(second.ready)).toEqual(gallery(10).slice(0, 4));
    expect(second.missing).toEqual(gallery(10).slice(4));
  });

  it("workerul reia jobul rămas în coadă până când toate cele 30 de copii există", async () => {
    const s = fakeStorage();
    const paths = gallery(30);
    const job = { property_id: "prop", organization_id: "org", unsupported_paths: [] as string[], status: "pending" };
    const admin = {
      rpc: async () => ({ data: job.status === "pending" ? [job] : [], error: null }),
      from: (table: string) => {
        const read = (data: unknown) => { const q: any = { select: () => q, eq: () => q, order: () => q, maybeSingle: async () => ({ data }), then: (ok: (v: unknown) => unknown) => Promise.resolve({ data }).then(ok) }; return q; };
        if (table === "organizations") return read({ logo_path: cfg.logoPath, watermark_enabled: true, watermark_position: "center", watermark_scale_percent: 35, watermark_opacity_percent: 20, watermark_margin_percent: 4 });
        if (table === "properties") return read({ id: "prop", deleted_at: null });
        if (table === "property_images") return read(paths.map((p) => ({ storage_path: p, include_in_publish: true, is_confidential: false })));
        return { update: (patch: Record<string, unknown>) => ({ eq: async () => { Object.assign(job, patch); return { error: null }; } }) };
      },
    };
    // Prima invocare: cel mult 12 poze, în pași de 4.
    const first = await runWatermarkPrepareWorker(admin, { deps: s.deps });
    expect(first).toEqual({ steps: 3, generated: 12 });
    expect(job.status).toBe("pending");
    await runWatermarkPrepareWorker(admin, { deps: s.deps });
    const last = await runWatermarkPrepareWorker(admin, { deps: s.deps });
    expect(last.generated).toBe(6);
    expect(s.saved.size).toBe(30);
    expect(job).toMatchObject({ status: "done", ready_count: 30, total_count: 30 });
  });
});

describe("la trimitere nu pleacă niciodată originalul când watermark-ul e activ", () => {
  const adminFor = (enqueue = vi.fn(async () => ({ data: 1, error: null }))) => ({
    enqueue,
    rpc: enqueue,
    from: () => { const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null }), upsert: () => Promise.resolve({ error: null }) }; return q; },
  });

  it("galerie de 30 de poze negenerate: amânată, pusă în coadă, nimic de trimis", async () => {
    const s = fakeStorage();
    const admin = adminFor();
    const r = await prepareGalleryForSend(admin, { organizationId: "org", propertyId: "prop", paths: gallery(30), cfg }, s.deps);
    expect(r).toEqual({ status: "pending", ready: 4, total: 30 });
    expect(admin.enqueue).toHaveBeenCalledWith("watermark_prepare_enqueue", { _organization_id: "org", _property_ids: ["prop"] });
    expect(s.saved.size).toBe(4);
  });

  it("toate copiile gata: se trimit doar căi `watermarked/`", async () => {
    const s = fakeStorage();
    for (const p of gallery(30)) s.saved.add(watermarkedPath(p, cfg));
    const admin = adminFor();
    const r = await prepareGalleryForSend(admin, { organizationId: "org", propertyId: "prop", paths: gallery(30), cfg }, s.deps);
    expect(r.status).toBe("ready");
    if (r.status !== "ready") return;
    expect(Object.keys(r.targets)).toHaveLength(30);
    expect(Object.values(r.targets).every((t) => t.startsWith("watermarked/"))).toBe(true);
    expect(admin.enqueue).not.toHaveBeenCalled();
  });

  it("poza care nu poate primi watermark se omite, nu se trimite ca original", async () => {
    const paths = gallery(3);
    const s = fakeStorage({ unsupported: [paths[1]!] });
    const r = await prepareGalleryForSend(adminFor(), { organizationId: "org", propertyId: "prop", paths, cfg }, s.deps);
    expect(r).toMatchObject({ status: "ready", omitted: [paths[1]] });
    if (r.status === "ready") expect(Object.keys(r.targets)).toEqual([paths[0], paths[2]]);
  });

  it("eșec temporar la generare: rămâne în pregătire", async () => {
    const paths = gallery(2);
    const s = fakeStorage({ failOnce: [paths[0]!] });
    const r = await prepareGalleryForSend(adminFor(), { organizationId: "org", propertyId: "prop", paths, cfg }, s.deps);
    expect(r.status).toBe("pending");
  });

  it("watermark oprit: originalele, ca până acum, fără coadă", async () => {
    const admin = adminFor();
    expect(await prepareGalleryForSend(admin, { organizationId: "org", propertyId: "prop", paths: gallery(30), cfg: off })).toEqual({ status: "inactive" });
    expect(admin.enqueue).not.toHaveBeenCalled();
    expect(galleryForSend(off, null, 30)).toEqual({ status: "inactive" });
  });

  it("HomeDirect: cu copii lipsă aruncă „poze în pregătire” și nu semnează nicio adresă", async () => {
    const images = gallery(30).map((p, i) => ({ id: `860209f3-0000-4111-8111-${String(i).padStart(12, "0")}`, storage_path: p, url: null, include_in_publish: true, is_confidential: false }));
    const urls = images.map((i) => `https://crm.habitoo.ro/api/public/sites/v1/media/${i.id}.jpg`);
    const target = vi.fn(async () => "https://media.example/original.jpg");
    const org = { logo_path: cfg.logoPath, watermark_enabled: true, watermark_position: "center" };
    const property = { publish_status: "published", status: "active", deleted_at: null } as never;
    await expect(directHomedirectImages({} as never, urls, images, property, org, { organizationId: "org", propertyId: "prop" }, {
      prepare: async () => ({ status: "pending", ready: 20, total: 30 }), target: target as never,
    })).rejects.toBeInstanceOf(WatermarkPendingError);
    expect(target).not.toHaveBeenCalled();
  });

  it("HomeDirect: poza fără watermark posibil lipsește din galeria trimisă, cu avertisment", async () => {
    const images = gallery(3).map((p, i) => ({ id: `860209f3-0000-4111-8111-${String(i).padStart(12, "0")}`, storage_path: p, url: null, include_in_publish: true, is_confidential: false }));
    const urls = images.map((i) => `https://crm.habitoo.ro/api/public/sites/v1/media/${i.id}.jpg`);
    const target = vi.fn(async (_db: unknown, image: { storage_path: string | null }) => `https://media.example/${image.storage_path}`);
    const r = await directHomedirectImages({} as never, urls, images, { publish_status: "published", status: "active", deleted_at: null } as never, { logo_path: cfg.logoPath, watermark_enabled: true }, { organizationId: "org", propertyId: "prop" }, {
      prepare: async () => ({ status: "ready", targets: {}, omitted: [images[1]!.storage_path] }), target: target as never,
    });
    expect(r.urls).toEqual([`https://media.example/${images[0]!.storage_path}`, `https://media.example/${images[2]!.storage_path}`]);
    expect(r.warnings[0]).toContain("nu a fost trimisă");
  });
});

describe("amânarea publicării", () => {
  it("„poze în pregătire” reprogramează jobul, nu îl închide cu eroare", () => {
    const outcome = { portalId: "homedirect", ok: false, message: WATERMARK_PENDING_MESSAGE, code: "WATERMARK_PENDING" };
    expect(decideJobResult({ attempts: 1, portal_key: "homedirect" }, outcome, undefined)).toEqual({ status: "queued", retryInMs: WATERMARK_PENDING_RETRY_MS, message: WATERMARK_PENDING_MESSAGE });
    // Și după ce reîncercările obișnuite (6) s-ar fi terminat.
    expect(decideJobResult({ attempts: 8, portal_key: "homedirect" }, outcome, undefined).status).toBe("queued");
    expect(decideJobResult({ attempts: WATERMARK_PENDING_MAX_ATTEMPTS, portal_key: "homedirect" }, outcome, undefined).status).toBe("error");
    expect(isWatermarkPending({ message: `HomeDirect: ${WATERMARK_PENDING_MESSAGE}` })).toBe(true);
    expect(isWatermarkPending({ message: "Portalul a returnat o eroare." })).toBe(false);
  });
});
