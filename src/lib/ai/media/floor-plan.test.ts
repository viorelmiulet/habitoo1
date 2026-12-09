import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_CREDIT_ACTION_LABELS, DEFAULT_AI_CREDIT_COSTS } from "@/lib/ai/credits/credits";
import { AI_FEATURES, aiFeatureDisabledMessage, defaultAiFeatureMap } from "@/lib/ai/features/keys";
import { FLOOR_PLAN_MAX_BYTES, FLOOR_PLAN_MESSAGES } from "./floor-plan";
import { MediaProviderError } from "./providers.server";
import { JPEG, ORG, PDF, PNG, USER, fakeSupabase, storageFetch } from "./floor-plan.fixture";

const mocks = vi.hoisted(() => ({ plan: vi.fn(), studio: vi.fn(), settings: vi.fn() }));
vi.mock("./providers.server", async (importOriginal) => ({ ...await importOriginal<typeof import("./providers.server")>(), startFloorPlanPrediction: mocks.plan, startAiMediaPrediction: mocks.studio }));
vi.mock("./model-settings.server", () => ({ loadAiMediaModelSettings: mocks.settings }));

import { deleteFloorPlan, listFloorPlans, readFloorPlan, startFloorPlan } from "./floor-plan.server";
import { startMediaGeneration } from "./generation.server";
import { AI_MEDIA_MODEL_DEFAULTS, normalizeAiMediaModelSettings } from "./models";
import { mediaHistoryQuery } from "./rows";

const SKETCH = `${ORG}/${USER}/schita.jpg`;
const FILES = { [SKETCH]: { head: JPEG, total: 2_000_000 }, [`${ORG}/${USER}/act.pdf`]: { head: PDF }, [`${ORG}/${USER}/mare.png`]: { head: PNG, total: FLOOR_PLAN_MAX_BYTES + 1 } };
let fetchMock: ReturnType<typeof storageFetch>;

function setup(options: { enabled?: boolean; rows?: any[] } = {}) {
  const fake = fakeSupabase({ ai_media_generations: options.rows ?? [] });
  const featureEnabled = vi.fn(async () => options.enabled ?? true);
  return { ...fake, featureEnabled, deps: { supabase: fake.client, userId: USER, admin: fake.client, featureEnabled } };
}
const generations = (f: ReturnType<typeof setup>) => f.tables["ai_media_generations"]!;

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock = storageFetch(FILES);
  vi.stubGlobal("fetch", fetchMock);
  mocks.settings.mockResolvedValue({ ...AI_MEDIA_MODEL_DEFAULTS, floor_plan: "gemini-slot-floor-plan" });
  mocks.plan.mockResolvedValue({ id: null, status: "succeeded", outputUrl: null, inline: PNG });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("Floor Planner: pornirea generării", () => {
  it("folosește modelul din slotul floor_plan și trimite schița citită din stocare", async () => {
    const f = setup();
    const result = await startFloorPlan(f.deps, { sourcePath: SKETCH });
    expect(result).toMatchObject({ ok: true, item: { status: "succeeded", model: "gemini-slot-floor-plan" } });
    expect(mocks.plan).toHaveBeenCalledTimes(1);
    const sent = mocks.plan.mock.calls[0]![0];
    expect(sent.model).toBe("gemini-slot-floor-plan");
    expect(sent.image.mimeType).toBe("image/jpeg");
    expect(Array.from(sent.image.bytes as Uint8Array)).toEqual(Array.from(JPEG));
    expect(mocks.studio).not.toHaveBeenCalled();
    expect(generations(f)[0]).toMatchObject({ kind: "floor_plan_3d", prompt: "", source_url: SKETCH, status: "succeeded", output_url: `${ORG}/${USER}/row-0.png`, organization_id: ORG, created_by: USER });
    expect(f.upload).toHaveBeenCalledTimes(1);
  });
  it("înregistrează un singur eveniment de consum, pe Gemini", async () => {
    const f = setup();
    await startFloorPlan(f.deps, { sourcePath: SKETCH });
    expect(f.tables["ai_usage_events"]).toHaveLength(1);
    expect(f.tables["ai_usage_events"]![0]).toMatchObject({ capability: "ai_media", provider: "gemini", model: "gemini-slot-floor-plan", success: true, extra_info: { generation_id: "row-0", status: "succeeded" } });
  });
  it.each([
    ["fără schiță", null, FLOOR_PLAN_MESSAGES.missing],
    ["cu fișier de alt tip", `${ORG}/${USER}/act.pdf`, FLOOR_PLAN_MESSAGES.type],
    ["cu fișier peste 10 MB", `${ORG}/${USER}/mare.png`, FLOOR_PLAN_MESSAGES.size],
    ["cu schița altei agenții", `org-2/${USER}/schita.jpg`, FLOOR_PLAN_MESSAGES.foreign],
  ])("%s refuză înainte de rezervarea creditelor", async (_label, sourcePath, message) => {
    const f = setup();
    expect(await startFloorPlan(f.deps, { sourcePath })).toEqual({ ok: false, message });
    // Inserarea rândului este cea care rezervă creditele (trigger în baza de date).
    expect(f.inserts["ai_media_generations"]).toBeUndefined();
    expect(f.tables["ai_usage_events"]).toHaveLength(0);
    expect(mocks.plan).not.toHaveBeenCalled();
  });
  it("cu funcția oprită pentru agenție refuză cu mesajul standard, fără nicio citire sau rezervare", async () => {
    const f = setup({ enabled: false });
    const message = aiFeatureDisabledMessage("ai_floor_planner");
    expect(message).toBe("Floor Planner nu este activată pentru agenția ta. Contactează administratorul platformei.");
    expect(await startFloorPlan(f.deps, { sourcePath: SKETCH })).toEqual({ ok: false, message });
    expect(f.featureEnabled).toHaveBeenCalledWith(ORG);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(f.inserts["ai_media_generations"]).toBeUndefined();
    expect(mocks.plan).not.toHaveBeenCalled();
    expect(await listFloorPlans(f.deps)).toEqual({ items: [] });
    expect(await readFloorPlan(f.deps, "row-0")).toEqual({ ok: false, message });
  });
  it("la eșecul modelului rândul se închide ca eșuat (ceea ce restituie creditele) și nu se salvează niciun fișier", async () => {
    const f = setup();
    mocks.plan.mockRejectedValue(new MediaProviderError("gemini_no_image", "Gemini nu a returnat planul 3D."));
    expect(await startFloorPlan(f.deps, { sourcePath: SKETCH })).toEqual({ ok: false, message: "Gemini nu a returnat planul 3D." });
    expect(generations(f)[0]).toMatchObject({ status: "failed", output_url: null, error: "Gemini nu a returnat planul 3D." });
    expect(f.upload).not.toHaveBeenCalled();
    expect(f.tables["ai_usage_events"]).toHaveLength(1);
    expect(f.tables["ai_usage_events"]![0]).toMatchObject({ success: false, extra_info: { error_code: "gemini_no_image" } });
  });
  it.each([
    ["cotă lipsă", Object.assign(new MediaProviderError("gemini_quota_unavailable", "Generarea de imagini nu este disponibilă momentan. Contactează administratorul platformei."), { details: { gemini_status: "RESOURCE_EXHAUSTED", quota_metric: "generativelanguage.googleapis.com/generate_content_free_tier_requests", quota_id: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quota_limit: 0, quota_model: "gemini-3-pro-image" } })],
    ["serviciu ocupat", new MediaProviderError("gemini_http_429", "Serviciul de generare este ocupat. Încearcă din nou mai târziu.", true)],
  ])("la un 429 (%s) rândul se închide ca eșuat, deci creditele se restituie, iar motivul stă lângă error_code", async (_label, error) => {
    const f = setup();
    mocks.plan.mockRejectedValue(error);
    expect(await startFloorPlan(f.deps, { sourcePath: SKETCH })).toEqual({ ok: false, message: error.message });
    // Trecerea în „failed” este cea care restituie rezervarea (vezi floor-plan.db.test.ts).
    expect(generations(f)[0]).toMatchObject({ status: "failed", output_url: null, error: error.message });
    expect(f.tables["ai_usage_events"]).toHaveLength(1);
    expect(f.tables["ai_usage_events"]![0].extra_info).toEqual({ generation_id: "row-0", status: "failed", error_code: error.code, ...(error.details ?? {}) });
  });
  it("creditele epuizate opresc generarea înainte de apelul către model", async () => {
    const f = setup();
    const insert = f.client.from;
    f.client.from = ((table: string) => {
      const q = insert(table);
      if (table === "ai_media_generations") q.insert = () => ({ select: () => ({ single: async () => ({ data: null, error: { message: "ai_credits_exhausted:290:300:2027-01-01" } }) }) });
      return q;
    }) as typeof f.client.from;
    const result = await startFloorPlan(f.deps, { sourcePath: SKETCH });
    expect(result).toEqual({ ok: false, message: "Ai folosit creditele AI incluse luna aceasta (290/300). Se resetează pe 1 ianuarie. Administratorul agenției poate solicita credite suplimentare." });
    expect(mocks.plan).not.toHaveBeenCalled();
  });
});

describe("Floor Planner: liste, stare și ștergere", () => {
  const rows = () => [
    { id: "img", kind: "marketing_image", status: "succeeded", model: "m", error: null, created_at: "2026-12-01T10:00:00Z", output_url: `${ORG}/a.png`, source_url: null, deleted_at: null, organization_id: ORG, created_by: USER },
    { id: "enh", kind: "photo_enhance", status: "succeeded", model: "m", error: null, created_at: "2026-12-02T10:00:00Z", output_url: `${ORG}/b.png`, source_url: `${ORG}/s.jpg`, deleted_at: null, organization_id: ORG, created_by: USER },
    { id: "vid", kind: "photo_video", status: "running", model: "m", error: null, created_at: "2026-12-03T10:00:00Z", output_url: null, source_url: `${ORG}/s.jpg`, deleted_at: null, organization_id: ORG, created_by: USER },
    { id: "plan-1", kind: "floor_plan_3d", status: "succeeded", model: "g", error: null, created_at: "2026-12-04T10:00:00Z", output_url: `${ORG}/p1.png`, source_url: `${ORG}/r1.jpg`, deleted_at: null, organization_id: ORG, created_by: USER },
    { id: "plan-2", kind: "floor_plan_3d", status: "succeeded", model: "g", error: null, created_at: "2026-12-05T10:00:00Z", output_url: `${ORG}/p2.png`, source_url: `${ORG}/r2.jpg`, deleted_at: null, organization_id: ORG, created_by: "coleg" },
    { id: "plan-sters", kind: "floor_plan_3d", status: "succeeded", model: "g", error: null, created_at: "2026-12-06T10:00:00Z", output_url: null, source_url: null, deleted_at: "2026-12-07T10:00:00Z", organization_id: ORG, created_by: USER },
  ];
  it("planurile nu apar în lista Studio AI, iar lista Floor Planner conține doar planuri", async () => {
    const f = setup({ rows: rows() });
    const studio = await mediaHistoryQuery(f.client, "*", "studio");
    expect(studio.data.map((r: any) => r.id)).toEqual(["vid", "enh", "img"]);
    const plans = await listFloorPlans(f.deps);
    expect(plans.items.map((item) => item.id)).toEqual(["plan-2", "plan-1"]);
    // Doar planul generat de utilizatorul curent este marcat ca al lui (butonul „Șterge”).
    expect(plans.items.map((item) => item.createdByMe)).toEqual([false, true]);
    expect(plans.items[1]).toMatchObject({ status: "succeeded", outputUrl: expect.stringContaining("p1.png"), sourceUrl: expect.stringContaining("r1.jpg") });
    // Lista Studio AI din aplicație folosește aceeași interogare, pe domeniul „studio”.
    expect(readFileSync(new URL("./media.functions.ts", import.meta.url), "utf8")).toContain('mediaHistoryQuery(context.supabase, ROW_COLUMNS, "studio")');
  });
  it("starea se citește doar pentru planuri", async () => {
    const f = setup({ rows: rows() });
    expect(await readFloorPlan(f.deps, "plan-1")).toMatchObject({ ok: true, item: { id: "plan-1", status: "succeeded" } });
    expect(await readFloorPlan(f.deps, "img")).toEqual({ ok: false, message: "Planul nu a fost găsit." });
  });
  it("o generare întreruptă se închide ca eșuată la citirea stării", async () => {
    const stuck = { ...rows()[3]!, id: "plan-blocat", status: "running", output_url: null, created_at: "2026-12-09T10:00:00Z" };
    const f = setup({ rows: [stuck] });
    const fresh = await readFloorPlan({ ...f.deps, now: () => Date.parse("2026-12-09T10:02:00Z") }, "plan-blocat");
    expect(fresh).toMatchObject({ ok: true, item: { status: "running" } });
    const late = await readFloorPlan({ ...f.deps, now: () => Date.parse("2026-12-09T10:06:00Z") }, "plan-blocat");
    expect(late).toMatchObject({ ok: true, item: { status: "failed", error: FLOOR_PLAN_MESSAGES.interrupted } });
  });
  it("șterge planul propriu cu fișierele lui, dar nu planul unui coleg și nu generările Studio AI", async () => {
    const f = setup({ rows: rows() });
    expect(await deleteFloorPlan(f.deps, "plan-1")).toEqual({ ok: true });
    expect(generations(f).find((r) => r.id === "plan-1")).toMatchObject({ output_url: null, source_url: null });
    expect(generations(f).find((r) => r.id === "plan-1")!.deleted_at).not.toBeNull();
    expect(f.remove).toHaveBeenCalledWith([`${ORG}/p1.png`, `${ORG}/r1.jpg`]);
    expect(await deleteFloorPlan(f.deps, "plan-2")).toEqual({ ok: false, message: "Poți șterge doar planurile generate de tine." });
    expect(await deleteFloorPlan(f.deps, "img")).toEqual({ ok: true });
    expect(generations(f).find((r) => r.id === "img")!.deleted_at).toBeNull();
    expect(f.remove).toHaveBeenCalledTimes(1);
  });
});

describe("Floor Planner nu schimbă tipurile existente", () => {
  it("modelele și costurile tipurilor existente rămân aceleași", () => {
    expect(AI_MEDIA_MODEL_DEFAULTS).toEqual({ image: "gemini-2.5-flash-image", video: "fal-ai/kling-video/v2.5-turbo/standard/image-to-video", voice: "gemini-2.5-flash-preview-tts", floor_plan: "gemini-3-pro-image" });
    expect(normalizeAiMediaModelSettings({ image: "gemini-x", floor_plan: " " })).toMatchObject({ image: "gemini-x", floor_plan: "gemini-3-pro-image" });
    expect(DEFAULT_AI_CREDIT_COSTS).toMatchObject({ marketing_image: 10, photo_enhance: 10, photo_video: 40, ai_video_voice: 5, floor_plan_3d: 20 });
    expect(AI_CREDIT_ACTION_LABELS.floor_plan_3d).toContain("Floor Planner");
  });
  it.each([
    ["marketing_image", null, "gemini-2.5-flash-image"],
    ["photo_enhance", `${ORG}/${USER}/foto.jpg`, "fal-ai/flux-pro/kontext"],
    ["photo_video", `${ORG}/${USER}/foto.jpg`, "fal-ai/kling-video/v2.5-turbo/standard/image-to-video"],
  ] as const)("%s pornește cu aceeași cerere ca înainte", async (kind, sourcePath, model) => {
    const f = setup();
    mocks.studio.mockResolvedValue(kind === "photo_video" ? { id: "task", status: "running", outputUrl: null } : { id: null, status: "succeeded", outputUrl: null, inline: PNG });
    expect((await startMediaGeneration({ supabase: f.client, userId: USER }, f.client, ORG, { kind, prompt: "text", sourcePath })).ok).toBe(true);
    expect(mocks.studio).toHaveBeenCalledWith({ kind, prompt: "text", sourceUrl: sourcePath ? `https://storage.test/${encodeURIComponent(sourcePath)}` : null, model });
    expect(mocks.plan).not.toHaveBeenCalled();
    expect(generations(f)[0]).toMatchObject({ kind, model, prompt: "text" });
  });
  it("funcția nouă este pornită implicit și are eticheta și descrierea cerute", () => {
    expect(defaultAiFeatureMap().ai_floor_planner).toBe(true);
    expect(AI_FEATURES.find((feature) => feature.key === "ai_floor_planner")).toEqual({ key: "ai_floor_planner", label: "Floor Planner", description: "Plan 3D al apartamentului, generat din schița cadastrală." });
  });
});
