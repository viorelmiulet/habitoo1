// MB10 — Studio AI, Floor Planner și „Clipurile mele” pe telefon. Date fictive într-o bază simulată în memorie, cu
// drepturile tabelelor (RLS), rezervarea și restituirea creditelor simulate; furnizorii de imagini și video sunt
// simulați. Fără rețea, AI, servicii video, portaluri sau emailuri.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aiCreditsExhaustedMessage } from "@/lib/ai/credits/credits";
import { aiFeatureDisabledMessage } from "@/lib/ai/features/keys";
import { FLOOR_PLAN_MESSAGES, FLOOR_PLAN_NOTE } from "@/lib/ai/media/floor-plan";
import { JPEG, PDF, PNG, storageFetch } from "@/lib/ai/media/floor-plan.fixture";
import { MediaProviderError } from "@/lib/ai/media/providers.server";
import { STUDIO_KINDS, STUDIO_STARTED } from "@/lib/ai/media/studio";
import { Clips, FloorPlanOne, FloorPlans, FloorPlanStarted, MediaDone, MediaUpload, Studio, StudioOne, StudioStarted } from "@/lib/api-schemas/mobile";
import { MOBILE_MEDIA_ALREADY_DONE, MOBILE_MEDIA_ALREADY_RUNNING, MOBILE_MEDIA_STALE_REQUEST, MOBILE_STUDIO_GONE, MOBILE_STUDIO_NOT_MINE } from "@/lib/mobile-media";

type Row = Record<string, any>;
const mocks = vi.hoisted(() => ({
  active: vi.fn(), studio: vi.fn(), read: vi.fn(), plan: vi.fn(), download: vi.fn(), disabled: new Set<string>(), admin: null as any,
}));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("@/lib/ai/media/providers.server", async (original) => ({
  ...(await original<typeof import("@/lib/ai/media/providers.server")>()),
  startAiMediaPrediction: mocks.studio, readAiMediaPrediction: mocks.read, startFloorPlanPrediction: mocks.plan, downloadAiMedia: mocks.download, mediaConfigured: () => true,
}));
vi.mock("@/lib/ai/media/model-settings.server", async () => { const { AI_MEDIA_MODEL_DEFAULTS } = await import("@/lib/ai/media/models"); return { loadAiMediaModelSettings: async () => ({ ...AI_MEDIA_MODEL_DEFAULTS }) }; });
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: async (org: string, key: string) => !mocks.disabled.has(`${org}:${key}`) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { get storage() { return mocks.admin.storage; }, from: (table: string) => mocks.admin.from(table) } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = { mine: id(900), other: id(901) };
const U = { ana: id(1), bogdan: id(2), stranger: id(3) };
const orgOf: Record<string, string> = { [U.ana]: ORG.mine, [U.bogdan]: ORG.mine, [U.stranger]: ORG.other };
const COST: Record<string, number> = { marketing_image: 10, photo_enhance: 10, photo_video: 45, floor_plan_3d: 20 };
const G = { enhanced: id(10), colleague: id(11), foreign: id(12), plan: id(13), stuck: id(14), fresh: id(15), stuckPlan: id(16), colleaguePlan: id(17), foreignPlan: id(18), video: id(19) };
const SKETCH = `${ORG.mine}/${U.ana}/schita-1.jpg`;
const PHOTO = `${ORG.mine}/${U.ana}/source-1`;

const world = { tables: {} as Record<string, Row[]>, used: {} as Record<string, number>, limit: {} as Record<string, number>, removed: [] as string[], uploaded: [] as string[], inserts: 0 };

/** Un mic PostgREST în memorie. `userId` null = clientul privilegiat (fără RLS). */
function client(userId: string | null) {
  const org = userId ? orgOf[userId] : null;
  const sees = (r: Row) => userId === null || r["organization_id"] === undefined || r["organization_id"] === org;
  const from = (table: string) => {
    const rows = () => (world.tables[table] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    const sorts: [string, boolean][] = [];
    let window: [number, number] | null = null, limit = Infinity, one = false, write: { kind: "insert" | "update"; values: Row } | null = null;
    const get = (r: Row, k: string) => (k.startsWith("extra_info->>") ? r["extra_info"]?.[k.slice(13)] : r[k]);
    const run = () => {
      if (write?.kind === "insert") {
        const row: Row = { id: id(7000 + rows().length), created_at: new Date().toISOString(), deleted_at: null, ...write.values };
        if (table === "ai_media_generations") {
          world.inserts += 1;
          if (userId && (row["organization_id"] !== org || row["created_by"] !== userId)) return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
          if (rows().some((r) => r["id"] === row["id"])) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
          const o = row["organization_id"], cost = COST[row["kind"]]!;
          if ((world.used[o] ?? 0) + cost > (world.limit[o] ?? 0)) return { data: null, error: { code: "P0001", message: `ai_credits_exhausted:${world.used[o] ?? 0}:${world.limit[o] ?? 0}:2027-01-01` } };
          world.used[o] = (world.used[o] ?? 0) + cost;
          row["created_at"] = new Date().toISOString();
        }
        rows().push(row);
        return { data: one ? { ...row } : [{ ...row }], error: null };
      }
      const all = rows().filter((r) => sees(r) && filters.every((f) => f(r)));
      if (write?.kind === "update") {
        const allowed = all.filter((r) => userId === null || table !== "ai_media_generations" || r["created_by"] === userId);
        // Ca triggerul bazei de date: o generare eșuată nu mai poate fi redeschisă.
        if (table === "ai_media_generations" && write.values["status"] && write.values["status"] !== "failed" && allowed.some((r) => r["status"] === "failed")) return { data: null, error: { code: "P0001", message: "Pornește o generare nouă." } };
        for (const r of allowed) {
          // Restituirea creditelor la eșec, ca triggerul bazei de date.
          if (table === "ai_media_generations" && r["status"] === "running" && write.values["status"] === "failed") world.used[r["organization_id"]] = (world.used[r["organization_id"]] ?? 0) - COST[r["kind"]]!;
          Object.assign(r, write.values);
        }
        return { data: one ? (allowed[0] ? { ...allowed[0] } : null) : allowed.map((r) => ({ ...r })), error: null };
      }
      for (const [column, asc] of [...sorts].reverse()) all.sort((a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0) * (asc ? 1 : -1));
      const page = window ? all.slice(window[0], window[1] + 1) : all.slice(0, limit);
      return { data: one ? (page[0] ? { ...page[0] } : null) : page.map((r) => ({ ...r })), error: null, count: all.length };
    };
    const chain: Row = {
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
      select: () => chain,
      insert: (values: Row) => { write = { kind: "insert", values }; return chain; },
      update: (values: Row) => { write = { kind: "update", values }; return chain; },
      order: (column: string, o?: { ascending?: boolean }) => { sorts.push([column, o?.ascending !== false]); return chain; },
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      limit: (n: number) => { limit = n; return chain; },
      eq: (k: string, v: unknown) => { filters.push((r) => get(r, k) === v); return chain; },
      neq: (k: string, v: unknown) => { filters.push((r) => get(r, k) !== v); return chain; },
      in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(get(r, k))); return chain; },
      is: (k: string, v: null) => { filters.push((r) => (get(r, k) ?? null) === v); return chain; },
      maybeSingle: () => { one = true; return chain; },
      single: () => { one = true; return chain; },
    };
    return chain;
  };
  const allowed = (path: string) => userId === null || path.startsWith(`${org}/`);
  const storage = { from: () => ({
    createSignedUrl: async (path: string, _ttl: number, options?: unknown) => (allowed(path) ? { data: { signedUrl: `https://storage.test/${encodeURIComponent(path)}${options ? "?transform=1" : ""}` }, error: null } : { data: null, error: { message: "denied" } }),
    createSignedUploadUrl: async (path: string) => (allowed(path) ? { data: { signedUrl: `https://storage.test/upload/${encodeURIComponent(path)}?token=secret` }, error: null } : { data: null, error: { message: "denied" } }),
    upload: async (path: string) => { world.uploaded.push(path); return { error: null }; },
    remove: async (paths: string[]) => { world.removed.push(...paths); return { error: null }; },
  }) };
  const rpc = (name: string) => Promise.resolve(name === "ai_credit_usage" ? { data: { used: world.used[org ?? ""] ?? 0, limit: world.limit[org ?? ""] ?? 0, resetOn: "2027-01-01" }, error: null } : { data: null, error: null });
  return { from, storage, rpc } as never;
}

const generation = (key: string, extra: Row = {}): Row => ({
  id: key, organization_id: ORG.mine, created_by: U.ana, kind: "photo_enhance", prompt: "", status: "succeeded", model: "fal-ai/flux-pro/kontext", error: null, prediction_id: null,
  created_at: "2026-12-20T10:00:00.000Z", deleted_at: null, output_url: `${ORG.mine}/${U.ana}/${key}.png`, source_url: `${ORG.mine}/${U.ana}/source-${key}`, ...extra,
});
const clip = (n: number, extra: Row = {}): Row => ({
  id: id(300 + n), organization_id: ORG.mine, created_by: U.ana, property_id: id(50), property_title: "Apartament Mărăști", property_reference: "HB-1", file_name: `clip-${n}.mp4`, format: "vertical", duration_sec: 24,
  created_at: `2026-12-${String(n).padStart(2, "0")}T09:00:00.000Z`, music_kind: "track", music_track_id: id(60), music_title: "Seară liniștită", music_style: "Calm", music_artist: "Artist Fictiv", music_license: "Pixabay Content License", ...extra,
});

/** Modulele simulate se încarcă întâi pe rând: două prime încărcări simultane ale aceluiași modul simulat nu primesc aceeași simulare. */
const load = async () => {
  await import("@/lib/org-access.server");
  await import("@/lib/ai/features/features.server");
  await import("@/integrations/supabase/client.server");
  await import("@/lib/ai/media/providers.server");
  await import("@/lib/ai/media/generation.server");
  await import("@/lib/generated-video-clips.server");
  return import("./mobile-media.server");
};
const refused = async (run: Promise<unknown>) => run.then(() => null, (e: { status?: number; message?: string }) => ({ status: e.status, message: e.message }));
const table = (name: string) => world.tables[name]!;
const row = (key: string) => table("ai_media_generations").find((r) => r["id"] === key)!;
const used = () => world.used[ORG.mine] ?? 0;
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
let logs: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  mocks.active.mockReset().mockResolvedValue(undefined);
  mocks.studio.mockReset().mockResolvedValue({ id: null, status: "succeeded", outputUrl: "https://provider.test/image" });
  mocks.read.mockReset().mockResolvedValue({ id: "task-1", status: "running", outputUrl: null });
  mocks.plan.mockReset().mockResolvedValue({ id: null, status: "succeeded", outputUrl: null, inline: PNG });
  mocks.download.mockReset().mockResolvedValue({ bytes: PNG, extension: "png", contentType: "image/png" });
  mocks.disabled.clear();
  mocks.admin = client(null);
  Object.assign(world, { used: { [ORG.mine]: 100, [ORG.other]: 0 }, limit: { [ORG.mine]: 300, [ORG.other]: 300 }, removed: [], uploaded: [], inserts: 0 });
  world.tables = {
    profiles: [{ id: U.ana, organization_id: ORG.mine }, { id: U.bogdan, organization_id: ORG.mine }, { id: U.stranger, organization_id: ORG.other }],
    ai_credit_costs: [{ action: "photo_video", credits: 45 }, { action: "floor_plan_3d", credits: 20 }],
    ai_usage_events: [],
    ai_media_generations: [
      generation(G.enhanced, { prompt: "lumină mai clară" }),
      generation(G.colleague, { created_by: U.bogdan, kind: "marketing_image", source_url: null, created_at: "2026-12-19T10:00:00.000Z" }),
      generation(G.foreign, { organization_id: ORG.other, created_by: U.stranger, output_url: `${ORG.other}/${U.stranger}/x.png`, source_url: `${ORG.other}/${U.stranger}/source-x` }),
      generation(G.plan, { kind: "floor_plan_3d", source_url: SKETCH, created_at: "2026-12-18T10:00:00.000Z" }),
      generation(G.colleaguePlan, { kind: "floor_plan_3d", created_by: U.bogdan, created_at: "2026-12-17T10:00:00.000Z" }),
      generation(G.foreignPlan, { kind: "floor_plan_3d", organization_id: ORG.other, created_by: U.stranger }),
    ],
    generated_video_clips: [
      ...Array.from({ length: 26 }, (_, i) => clip(i + 1)),
      clip(27, { music_kind: "none", music_title: null, music_style: null, music_artist: null, music_license: null, property_reference: null, format: "landscape", duration_sec: 61 }),
      clip(28, { created_by: U.bogdan, file_name: "al-colegului.mp4" }),
      clip(29, { organization_id: ORG.other, created_by: U.stranger, file_name: "strain.mp4" }),
    ],
  };
  vi.stubGlobal("fetch", storageFetch({ [SKETCH]: { head: JPEG, total: 900_000 }, [`${ORG.mine}/${U.ana}/act.pdf`]: { head: PDF }, [`${ORG.mine}/${U.ana}/schita-2.jpg`]: { head: JPEG, total: 900_000 } }));
  logs = (["log", "info", "warn", "error"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined));
});
afterEach(() => {
  // Adresele temporare ale fișierelor nu ajung în jurnale.
  for (const spy of logs) for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toMatch(/storage\.test|token=/);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Studio AI pe telefon", () => {
  it("arată operațiile site-ului cu costul lor, creditele rămase și doar rezultatele agenției, fără planuri 3D", async () => {
    const m = await load();
    const view = Studio.parse(await m.mobileStudio(client(U.ana), U.ana));
    expect(view).toMatchObject({ enabled: true, message: null, configured: true, configuredNote: null, credits: { used: 100, limit: 300, remaining: 200, line: "Credite AI rămase luna aceasta: 200" } });
    expect(view.kinds.map((k) => [k.kind, k.label, k.hint, k.placeholder, k.needsPhoto])).toEqual(STUDIO_KINDS.map((k) => [k.kind, k.label, k.hint, k.placeholder, k.needsPhoto]));
    // Costul vine din tabela din care serverul rezervă creditele; fără rând, cel implicit.
    expect(view.kinds.map((k) => [k.cost, k.button])).toEqual([[10, "Generează · 10 credite"], [45, "Generează · 45 credite"], [10, "Generează · 10 credite"]]);
    expect(view.items.map((i) => i.id)).toEqual([G.enhanced, G.colleague]);
    expect(view.items[0]).toMatchObject({ kindLabel: "Îmbunătățire poză", statusLabel: "Gata", done: true, running: false, mine: true, canDelete: true, compare: true, video: false, prompt: "lumină mai clară" });
    expect(view.items[0]!.outputUrl).toContain("storage.test");
    expect(view.items[1]).toMatchObject({ kindLabel: "Imagine marketing", mine: false, canDelete: false, compare: false, sourceUrl: null });
  });

  it("pornește o imagine, rezervă creditele o singură dată, iar cererea repetată primește aceeași generare", async () => {
    const m = await load();
    const ask = { requestId: id(500), kind: "marketing_image" as const, prompt: "banner cald" };
    const first = StudioStarted.parse(await m.mobileStudioStart(client(U.ana), U.ana, ask));
    expect(first).toMatchObject({ message: STUDIO_STARTED, item: { id: id(500), done: true, statusLabel: "Gata", mine: true } });
    expect(used()).toBe(110);
    expect(mocks.studio).toHaveBeenCalledWith(expect.objectContaining({ kind: "marketing_image", prompt: "banner cald", sourceUrl: null }));
    expect(table("ai_usage_events")).toHaveLength(1);
    expect(table("ai_usage_events")[0]).toMatchObject({ success: true, capability: "ai_media", user_id: U.ana });

    const again = StudioStarted.parse(await m.mobileStudioStart(client(U.ana), U.ana, ask));
    expect(again).toMatchObject({ message: MOBILE_MEDIA_ALREADY_DONE, item: { id: id(500), done: true } });
    expect(mocks.studio).toHaveBeenCalledTimes(1);
    expect(world.inserts).toBe(1);
    expect(used()).toBe(110);
    expect(table("ai_usage_events")).toHaveLength(1);
  });

  it("două apăsări sosite deodată pornesc o singură generare și consumă o singură dată", async () => {
    const m = await load();
    const ask = { requestId: id(501), kind: "photo_enhance" as const, sourcePath: PHOTO };
    const both = await Promise.all([m.mobileStudioStart(client(U.ana), U.ana, ask), m.mobileStudioStart(client(U.ana), U.ana, ask)]);
    expect(both.map((answer) => answer.item.id)).toEqual([id(501), id(501)]);
    expect(mocks.studio).toHaveBeenCalledTimes(1);
    expect(table("ai_media_generations").filter((r) => r["id"] === id(501))).toHaveLength(1);
    expect(used()).toBe(110);
    // Cheia altcuiva sau a unui plan 3D nu se reia.
    expect(await refused(m.mobileStudioStart(client(U.bogdan), U.bogdan, ask))).toEqual({ status: 409, message: MOBILE_MEDIA_STALE_REQUEST });
    expect(await refused(m.mobileStudioStart(client(U.ana), U.ana, { ...ask, requestId: G.plan }))).toEqual({ status: 409, message: MOBILE_MEDIA_STALE_REQUEST });
    expect(used()).toBe(110);
  });

  it("video: pornire, progres și reușită, cu rezultatul salvat și la redeschiderea aplicației", async () => {
    mocks.studio.mockResolvedValue({ id: "task-1", status: "running", outputUrl: null });
    const m = await load();
    const started = await m.mobileStudioStart(client(U.ana), U.ana, { requestId: id(502), kind: "photo_video", prompt: "mișcare lentă", sourcePath: PHOTO });
    expect(started).toMatchObject({ message: STUDIO_STARTED, item: { running: true, done: false, video: true, statusLabel: "În lucru", outputUrl: null, canDelete: false } });
    expect(used()).toBe(145);
    expect(row(id(502))["prediction_id"]).toBe("task-1");

    const waiting = StudioOne.parse(await m.mobileStudioRefresh(client(U.ana), U.ana, id(502)));
    expect(waiting.item).toMatchObject({ running: true, statusLabel: "În lucru" });
    // Aplicația a fost închisă între timp: lista o arată tot „în lucru”, iar prima întrebare aduce rezultatul.
    expect((await m.mobileStudio(client(U.ana), U.ana)).items[0]).toMatchObject({ id: id(502), running: true });
    mocks.read.mockResolvedValue({ id: "task-1", status: "succeeded", outputUrl: "https://provider.test/video" });
    mocks.download.mockResolvedValue({ bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), extension: "mp4", contentType: "video/mp4" });
    const done = await m.mobileStudioRefresh(client(U.ana), U.ana, id(502));
    expect(done.item).toMatchObject({ running: false, done: true, video: true, statusLabel: "Gata", canDelete: true });
    expect(world.uploaded).toContain(`${ORG.mine}/${U.ana}/${id(502)}.mp4`);
    expect(used()).toBe(145);
    expect(table("ai_usage_events")).toHaveLength(1);
    expect(table("ai_usage_events")[0]).toMatchObject({ success: true });
  });

  it("la eșec spune motivul, întoarce creditele, iar aceeași cerere nu pornește a doua oară", async () => {
    mocks.studio.mockRejectedValue(new MediaProviderError("fal_failed", "Serviciul de imagini nu a răspuns. Încearcă din nou."));
    const m = await load();
    const ask = { requestId: id(503), kind: "photo_enhance" as const, sourcePath: PHOTO };
    expect(await refused(m.mobileStudioStart(client(U.ana), U.ana, ask))).toEqual({ status: 409, message: "Serviciul de imagini nu a răspuns. Încearcă din nou." });
    expect(row(id(503))).toMatchObject({ status: "failed", output_url: null });
    expect(used()).toBe(100);
    const again = await m.mobileStudioStart(client(U.ana), U.ana, ask);
    expect(again).toMatchObject({ message: "Serviciul de imagini nu a răspuns. Încearcă din nou.", item: { done: false, running: false, statusLabel: "Eșuat", error: "Serviciul de imagini nu a răspuns. Încearcă din nou." } });
    expect(mocks.studio).toHaveBeenCalledTimes(1);
    expect(used()).toBe(100);
    // Video: furnizorul anunță eșecul la o verificare.
    mocks.studio.mockResolvedValue({ id: "task-2", status: "running", outputUrl: null });
    await m.mobileStudioStart(client(U.ana), U.ana, { requestId: id(504), kind: "photo_video", sourcePath: PHOTO });
    expect(used()).toBe(145);
    mocks.read.mockResolvedValue({ id: "task-2", status: "failed", outputUrl: null, errorCode: "fal_status_failed" });
    expect((await m.mobileStudioRefresh(client(U.ana), U.ana, id(504))).item).toMatchObject({ statusLabel: "Eșuat", error: "Serviciul video nu a putut finaliza clipul. Încearcă din nou." });
    expect(used()).toBe(100);
  });

  it("credite insuficiente: mesajul site-ului, fără rând, fără apel la furnizor", async () => {
    world.used[ORG.mine] = 295;
    const m = await load();
    expect(await refused(m.mobileStudioStart(client(U.ana), U.ana, { requestId: id(505), kind: "marketing_image", prompt: "banner" }))).toEqual({ status: 409, message: aiCreditsExhaustedMessage(295, 300, "2027-01-01") });
    expect(mocks.studio).not.toHaveBeenCalled();
    expect(table("ai_media_generations").some((r) => r["id"] === id(505))).toBe(false);
    expect(used()).toBe(295);
    expect((await m.mobileStudio(client(U.ana), U.ana)).credits).toMatchObject({ remaining: 5, line: "Credite AI rămase luna aceasta: 5" });
  });

  it("refuză cu mesajele site-ului o cerere incompletă sau o fotografie a altei agenții, fără consum", async () => {
    const m = await load();
    expect(await refused(m.mobileStudioStart(client(U.ana), U.ana, { requestId: id(506), kind: "marketing_image", prompt: "  " }))).toEqual({ status: 409, message: "Scrie ce imagine vrei să genereze." });
    expect(await refused(m.mobileStudioStart(client(U.ana), U.ana, { requestId: id(507), kind: "photo_video" }))).toEqual({ status: 409, message: "Încarcă o fotografie înainte de a genera." });
    expect(world.inserts).toBe(0);
    expect(await refused(m.mobileStudioStart(client(U.ana), U.ana, { requestId: id(508), kind: "photo_enhance", sourcePath: `${ORG.other}/${U.stranger}/source-x` }))).toEqual({ status: 409, message: "Fotografia nu aparține agenției tale." });
    expect(mocks.studio).not.toHaveBeenCalled();
    expect(used()).toBe(100);
  });

  it("o imagine rămasă „în lucru” după întrerupere se închide ca eșuată și creditele se întorc; una recentă rămâne", async () => {
    table("ai_media_generations").push(
      generation(G.stuck, { status: "running", output_url: null, created_at: minutesAgo(6) }),
      generation(G.fresh, { status: "running", output_url: null, created_at: minutesAgo(2) }),
      generation(G.video, { kind: "photo_video", status: "running", output_url: null, created_at: minutesAgo(30), model: "fal-ai/kling-video/v2.5-turbo/standard/image-to-video", prediction_id: "task-9" }),
    );
    const m = await load();
    expect((await m.mobileStudioRefresh(client(U.ana), U.ana, G.stuck)).item).toMatchObject({ running: false, statusLabel: "Eșuat", error: FLOOR_PLAN_MESSAGES.interrupted });
    expect(used()).toBe(90);
    expect((await m.mobileStudioRefresh(client(U.ana), U.ana, G.fresh)).item).toMatchObject({ running: true });
    // Un video vechi încă rulează la furnizor: nu se închide.
    expect((await m.mobileStudioRefresh(client(U.ana), U.ana, G.video)).item).toMatchObject({ running: true });
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(used()).toBe(90);
  });

  it("regula de 5 minute întoarce creditele o singură dată, iar rezultatul venit mai târziu nu le mai consumă", async () => {
    const m = await load();
    let arrive!: (value: unknown) => void;
    mocks.studio.mockImplementationOnce(() => new Promise((resolve) => { arrive = resolve; }));
    const ask = { requestId: id(510), kind: "photo_enhance" as const, sourcePath: PHOTO };
    const started = m.mobileStudioStart(client(U.ana), U.ana, ask);
    await vi.waitFor(() => expect(mocks.studio).toHaveBeenCalledTimes(1));
    expect(row(id(510))).toMatchObject({ status: "running" });
    expect(used()).toBe(110);

    // Sub 5 minute nu se închide nimic.
    expect((await m.mobileStudioRefresh(client(U.ana), U.ana, id(510))).item).toMatchObject({ running: true });
    expect(used()).toBe(110);

    // Peste 5 minute: două întrebări sosite deodată și încă una după ele întorc creditele o singură dată.
    row(id(510))["created_at"] = minutesAgo(6);
    const both = await Promise.all([m.mobileStudioRefresh(client(U.ana), U.ana, id(510)), m.mobileStudioRefresh(client(U.ana), U.ana, id(510))]);
    for (const answer of both) expect(StudioOne.parse(answer).item).toMatchObject({ running: false, statusLabel: "Eșuat", error: FLOOR_PLAN_MESSAGES.interrupted });
    expect(used()).toBe(100);
    expect((await m.mobileStudioRefresh(client(U.ana), U.ana, id(510))).item).toMatchObject({ running: false, statusLabel: "Eșuat" });
    expect(used()).toBe(100);
    expect(table("ai_usage_events")).toHaveLength(1);
    expect(table("ai_usage_events")[0]).toMatchObject({ success: false });

    // Rezultatul furnizorului sosește abia acum: generarea rămâne eșuată, fără rezultat și fără consum.
    arrive({ id: null, status: "succeeded", outputUrl: "https://provider.test/image" });
    expect((await started).item).toMatchObject({ id: id(510), running: false, done: false, statusLabel: "Eșuat" });
    expect(row(id(510))).toMatchObject({ status: "failed", output_url: null, error: FLOOR_PLAN_MESSAGES.interrupted });
    expect(used()).toBe(100);
    expect(table("ai_usage_events")).toHaveLength(1);
    expect(table("ai_usage_events")[0]).toMatchObject({ success: false });

    // Aceeași cerere reluată nu pornește a doua oară și nu consumă.
    const again = await m.mobileStudioStart(client(U.ana), U.ana, ask);
    expect(again).toMatchObject({ message: FLOOR_PLAN_MESSAGES.interrupted, item: { id: id(510), statusLabel: "Eșuat" } });
    expect(mocks.studio).toHaveBeenCalledTimes(1);
    expect(world.inserts).toBe(1);
    expect(used()).toBe(100);
  });

  it("ștergerea: doar rezultatul propriu, cu fișierele lui; al colegului și al altei agenții rămân neatinse", async () => {
    const m = await load();
    expect(await refused(m.mobileStudioDelete(client(U.ana), U.ana, G.colleague))).toEqual({ status: 403, message: MOBILE_STUDIO_NOT_MINE });
    expect(MediaDone.parse(await m.mobileStudioDelete(client(U.ana), U.ana, G.foreign))).toEqual({ ok: true, message: "Șters." });
    expect(await refused(m.mobileStudioDelete(client(U.ana), U.ana, G.plan))).toEqual({ status: 404, message: MOBILE_STUDIO_GONE });
    expect(world.removed).toEqual([]);
    expect(row(G.foreign)["deleted_at"]).toBeNull();
    expect(row(G.colleague)["deleted_at"]).toBeNull();

    table("ai_media_generations").push(generation(G.fresh, { status: "running", output_url: null, created_at: minutesAgo(1) }));
    expect(await refused(m.mobileStudioDelete(client(U.ana), U.ana, G.fresh))).toEqual({ status: 409, message: "Așteaptă finalizarea generării înainte de ștergere." });

    expect(await m.mobileStudioDelete(client(U.ana), U.ana, G.enhanced)).toEqual({ ok: true, message: "Șters." });
    expect(world.removed).toEqual([`${ORG.mine}/${U.ana}/${G.enhanced}.png`, `${ORG.mine}/${U.ana}/source-${G.enhanced}`]);
    expect(row(G.enhanced)).toMatchObject({ output_url: null, source_url: null });
    expect(row(G.enhanced)["deleted_at"]).not.toBeNull();
    expect((await m.mobileStudio(client(U.ana), U.ana)).items.map((i) => i.id)).not.toContain(G.enhanced);
    expect(used()).toBe(100);
  });

  it("altă agenție nu vede și nu atinge nimic; adresa de încărcare stă în folderul agenției", async () => {
    const m = await load();
    expect((await m.mobileStudio(client(U.stranger), U.stranger)).items.map((i) => i.id)).toEqual([G.foreign]);
    expect(await refused(m.mobileStudioRefresh(client(U.stranger), U.stranger, G.enhanced))).toEqual({ status: 404, message: MOBILE_STUDIO_GONE });
    expect(await refused(m.mobileStudioRefresh(client(U.ana), U.ana, G.plan))).toEqual({ status: 404, message: MOBILE_STUDIO_GONE });
    const upload = MediaUpload.parse(await m.mobileStudioUpload(client(U.ana), U.ana));
    expect(upload.path).toMatch(new RegExp(`^${ORG.mine}/${U.ana}/source-\\d+-[0-9a-f]{8}$`));
    expect(upload.uploadUrl).toContain(encodeURIComponent(upload.path));
  });

  it("funcția oprită pentru agenție: ecranul primește mesajul site-ului și nimic nu pornește", async () => {
    mocks.disabled.add(`${ORG.mine}:ai_media`);
    const m = await load();
    const message = aiFeatureDisabledMessage("ai_media");
    expect(await m.mobileStudio(client(U.ana), U.ana)).toMatchObject({ enabled: false, message, items: [] });
    for (const run of [() => m.mobileStudioStart(client(U.ana), U.ana, { requestId: id(509), kind: "marketing_image", prompt: "x" }), () => m.mobileStudioUpload(client(U.ana), U.ana), () => m.mobileStudioRefresh(client(U.ana), U.ana, G.enhanced), () => m.mobileStudioDelete(client(U.ana), U.ana, G.enhanced)]) {
      expect(await refused(run())).toEqual({ status: 403, message });
    }
    expect(world.inserts).toBe(0);
    expect(row(G.enhanced)["deleted_at"]).toBeNull();
  });
});

describe("Floor Planner pe telefon", () => {
  it("arată doar planurile agenției, costul, creditele rămase și cuvintele site-ului", async () => {
    table("ai_media_generations").push(generation(G.stuckPlan, { kind: "floor_plan_3d", status: "running", output_url: null, created_at: minutesAgo(1) }));
    const m = await load();
    const view = FloorPlans.parse(await m.mobileFloorPlans(client(U.ana), U.ana));
    expect(view).toMatchObject({ enabled: true, cost: 20, button: "Generează planul 3D · 20 credite", busy: true, resultNote: FLOOR_PLAN_NOTE, credits: { remaining: 200 }, deleteQuestion: { title: "Ștergi acest plan?", confirm: "Șterge planul" } });
    expect(view.items.map((i) => i.id)).toEqual([G.stuckPlan, G.plan, G.colleaguePlan]);
    expect(view.items[0]).toMatchObject({ running: true, statusLabel: "În lucru", canDelete: false, outputUrl: null });
    expect(view.items[1]).toMatchObject({ done: true, statusLabel: "Reușit", mine: true, canDelete: true });
    expect(view.items[2]).toMatchObject({ mine: false, canDelete: false });
    expect((await m.mobileFloorPlans(client(U.bogdan), U.bogdan)).busy).toBe(false);
  });

  it("generează planul din schița încărcată, o singură dată și cu un singur consum", async () => {
    const m = await load();
    const upload = await m.mobileFloorPlanUpload(client(U.ana), U.ana);
    expect(upload.path).toMatch(new RegExp(`^${ORG.mine}/${U.ana}/schita-\\d+-[0-9a-f]{8}\\.jpg$`));
    const ask = { requestId: id(520), sourcePath: SKETCH };
    const first = FloorPlanStarted.parse(await m.mobileFloorPlanStart(client(U.ana), U.ana, ask));
    expect(first).toMatchObject({ message: "Planul 3D a fost generat.", item: { id: id(520), done: true, statusLabel: "Reușit", mine: true } });
    expect(mocks.plan).toHaveBeenCalledTimes(1);
    expect(row(id(520))).toMatchObject({ kind: "floor_plan_3d", prompt: "", source_url: SKETCH, model: "gemini-3-pro-image" });
    expect(used()).toBe(120);
    const [again, twice] = await Promise.all([m.mobileFloorPlanStart(client(U.ana), U.ana, ask), m.mobileFloorPlanStart(client(U.ana), U.ana, ask)]);
    expect([again.message, twice.message, again.item.id]).toEqual([MOBILE_MEDIA_ALREADY_DONE, MOBILE_MEDIA_ALREADY_DONE, id(520)]);
    expect(mocks.plan).toHaveBeenCalledTimes(1);
    expect(used()).toBe(120);
    expect(FloorPlanOne.parse(await m.mobileFloorPlan(client(U.bogdan), U.bogdan, id(520))).item).toMatchObject({ done: true, mine: false });
  });

  it("eșec, credite insuficiente și schiță nepotrivită: mesajul site-ului și niciun credit pierdut", async () => {
    const m = await load();
    mocks.plan.mockRejectedValueOnce(new MediaProviderError("gemini_failed", "Modelul nu a putut genera planul. Încearcă din nou."));
    const ask = { requestId: id(521), sourcePath: SKETCH };
    expect(await refused(m.mobileFloorPlanStart(client(U.ana), U.ana, ask))).toEqual({ status: 409, message: "Modelul nu a putut genera planul. Încearcă din nou." });
    expect(row(id(521))["status"]).toBe("failed");
    expect(used()).toBe(100);
    expect(await m.mobileFloorPlanStart(client(U.ana), U.ana, ask)).toMatchObject({ message: "Modelul nu a putut genera planul. Încearcă din nou.", item: { statusLabel: "Eșuat" } });
    expect(mocks.plan).toHaveBeenCalledTimes(1);

    // Refuzurile schiței vin înaintea rezervării.
    expect(await refused(m.mobileFloorPlanStart(client(U.ana), U.ana, { requestId: id(522), sourcePath: `${ORG.mine}/${U.ana}/act.pdf` }))).toEqual({ status: 409, message: FLOOR_PLAN_MESSAGES.type });
    expect(await refused(m.mobileFloorPlanStart(client(U.ana), U.ana, { requestId: id(523), sourcePath: `${ORG.other}/${U.stranger}/schita.jpg` }))).toEqual({ status: 409, message: FLOOR_PLAN_MESSAGES.foreign });
    expect(world.inserts).toBe(1);

    world.used[ORG.mine] = 285;
    expect(await refused(m.mobileFloorPlanStart(client(U.ana), U.ana, { requestId: id(524), sourcePath: `${ORG.mine}/${U.ana}/schita-2.jpg` }))).toEqual({ status: 409, message: aiCreditsExhaustedMessage(285, 300, "2027-01-01") });
    expect(mocks.plan).toHaveBeenCalledTimes(1);
    expect(used()).toBe(285);
  });

  it("progres: planul „în lucru” rămâne așa, iar cel întrerupt se închide ca eșuat și creditele se întorc", async () => {
    table("ai_media_generations").push(
      generation(G.fresh, { kind: "floor_plan_3d", status: "running", output_url: null, created_at: minutesAgo(1) }),
      generation(G.stuckPlan, { kind: "floor_plan_3d", status: "running", output_url: null, created_at: minutesAgo(7) }),
    );
    const m = await load();
    expect((await m.mobileFloorPlan(client(U.ana), U.ana, G.fresh)).item).toMatchObject({ running: true, statusLabel: "În lucru" });
    expect((await m.mobileFloorPlan(client(U.ana), U.ana, G.stuckPlan)).item).toMatchObject({ running: false, statusLabel: "Eșuat", error: FLOOR_PLAN_MESSAGES.interrupted });
    expect(used()).toBe(80);
    expect(await refused(m.mobileFloorPlanStart(client(U.ana), U.ana, { requestId: G.fresh, sourcePath: SKETCH }))).toBeNull();
    expect(mocks.plan).not.toHaveBeenCalled();
  });

  it("altă agenție, planul colegului și ștergerea", async () => {
    const m = await load();
    expect(await refused(m.mobileFloorPlan(client(U.stranger), U.stranger, G.plan))).toEqual({ status: 404, message: "Planul nu a fost găsit." });
    expect((await m.mobileFloorPlans(client(U.stranger), U.stranger)).items.map((i) => i.id)).toEqual([G.foreignPlan]);
    expect(await refused(m.mobileFloorPlan(client(U.ana), U.ana, G.enhanced))).toEqual({ status: 404, message: "Planul nu a fost găsit." });
    expect(await refused(m.mobileFloorPlanDelete(client(U.ana), U.ana, G.colleaguePlan))).toEqual({ status: 403, message: "Poți șterge doar planurile generate de tine." });
    expect(await m.mobileFloorPlanDelete(client(U.ana), U.ana, G.foreignPlan)).toEqual({ ok: true, message: "Planul a fost șters." });
    expect(world.removed).toEqual([]);
    expect(row(G.foreignPlan)["deleted_at"]).toBeNull();

    table("ai_media_generations").push(generation(G.fresh, { kind: "floor_plan_3d", status: "running", output_url: null, created_at: minutesAgo(1) }));
    expect(await refused(m.mobileFloorPlanDelete(client(U.ana), U.ana, G.fresh))).toEqual({ status: 409, message: "Așteaptă finalizarea generării înainte de ștergere." });
    expect(await m.mobileFloorPlanDelete(client(U.ana), U.ana, G.plan)).toEqual({ ok: true, message: "Planul a fost șters." });
    expect(world.removed).toEqual([`${ORG.mine}/${U.ana}/${G.plan}.png`, SKETCH]);
    expect((await m.mobileFloorPlans(client(U.ana), U.ana)).items.map((i) => i.id)).not.toContain(G.plan);
  });

  it("funcția oprită pentru agenție: mesajul site-ului, nimic pornit", async () => {
    mocks.disabled.add(`${ORG.mine}:ai_floor_planner`);
    const m = await load();
    const message = aiFeatureDisabledMessage("ai_floor_planner");
    expect(await m.mobileFloorPlans(client(U.ana), U.ana)).toMatchObject({ enabled: false, message, items: [] });
    for (const run of [() => m.mobileFloorPlanStart(client(U.ana), U.ana, { requestId: id(525), sourcePath: SKETCH }), () => m.mobileFloorPlanUpload(client(U.ana), U.ana), () => m.mobileFloorPlan(client(U.ana), U.ana, G.plan), () => m.mobileFloorPlanDelete(client(U.ana), U.ana, G.plan)]) {
      expect(await refused(run())).toEqual({ status: 403, message });
    }
    // Studio AI are comutatorul lui și merge mai departe.
    expect((await m.mobileStudio(client(U.ana), U.ana)).enabled).toBe(true);
  });
});

describe("Clipurile mele pe telefon", () => {
  it("arată doar clipurile agentului, câte 24, cu rândurile și muzica de pe site", async () => {
    const m = await load();
    const first = Clips.parse(await m.mobileClips(client(U.ana), U.ana, {}));
    expect(first).toMatchObject({ total: 27, totalLabel: "27 clipuri", nextPage: 2, empty: "Niciun clip înregistrat" });
    expect(first.clips).toHaveLength(24);
    expect(first.clips[0]).toMatchObject({ title: "Apartament Mărăști", fileName: "clip-27.mp4", propertyId: id(50), music: "Fără muzică", musicDetail: null, license: null });
    expect(first.clips[0]!.line).toMatch(/· Orizontal 16:9 · 1:01$/);
    expect(first.clips[1]).toMatchObject({ title: "HB-1 · Apartament Mărăști", music: "Seară liniștită", musicDetail: "Calm · Artist Fictiv", license: "Pixabay Content License" });
    expect(first.clips[1]!.line).toMatch(/· Vertical 9:16 · 0:24$/);
    const second = await m.mobileClips(client(U.ana), U.ana, { page: 2 });
    expect(second.clips.map((c) => c.fileName)).toEqual(["clip-3.mp4", "clip-2.mp4", "clip-1.mp4"]);
    expect(second.nextPage).toBeNull();
    expect(await m.mobileClips(client(U.bogdan), U.bogdan, {})).toMatchObject({ total: 1, totalLabel: "1 clip", clips: [{ fileName: "al-colegului.mp4" }] });
    expect((await m.mobileClips(client(U.stranger), U.stranger, {})).clips.map((c) => c.fileName)).toEqual(["strain.mp4"]);
  });
});

describe("agenție inactivă", () => {
  it("nicio operație nu citește și nu pornește nimic", async () => {
    mocks.active.mockRejectedValue(new Error("ORG_SUSPENDED: Contul agenției este suspendat."));
    const m = await load();
    const db = client(U.ana);
    const runs = [
      () => m.mobileStudio(db, U.ana), () => m.mobileStudioUpload(db, U.ana), () => m.mobileStudioStart(db, U.ana, { requestId: id(530), kind: "marketing_image", prompt: "x" }),
      () => m.mobileStudioRefresh(db, U.ana, G.enhanced), () => m.mobileStudioDelete(db, U.ana, G.enhanced),
      () => m.mobileFloorPlans(db, U.ana), () => m.mobileFloorPlanUpload(db, U.ana), () => m.mobileFloorPlanStart(db, U.ana, { requestId: id(531), sourcePath: SKETCH }),
      () => m.mobileFloorPlan(db, U.ana, G.plan), () => m.mobileFloorPlanDelete(db, U.ana, G.plan), () => m.mobileClips(db, U.ana, {}),
    ];
    for (const run of runs) expect((await refused(run()))?.status).toBe(403);
    expect(world.inserts).toBe(0);
    expect(mocks.studio).not.toHaveBeenCalled();
    expect(mocks.plan).not.toHaveBeenCalled();
    expect(row(G.enhanced)["deleted_at"]).toBeNull();
    expect(used()).toBe(100);
  });
});
