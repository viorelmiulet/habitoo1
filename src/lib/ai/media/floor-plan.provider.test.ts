import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FLOOR_PLAN_INSTRUCTION, FLOOR_PLAN_MAX_BYTES, FLOOR_PLAN_MESSAGES, sniffFloorPlanMime } from "./floor-plan";
import { FLOOR_PLAN_TRANSFORM, inspectFloorPlanSource, loadFloorPlanSource } from "./floor-plan-source.server";
import { AI_MEDIA_MODEL_DEFAULTS } from "./models";
import { startFloorPlanPrediction, validateAiMediaBytes } from "./providers.server";
import { JPEG, ORG, PDF, PNG, WEBP, fakeSupabase, storageFetch } from "./floor-plan.fixture";

/** Textul cerut, copiat separat de cod: instrucțiunea trimisă trebuie să fie exact aceasta. */
const REQUIRED_INSTRUCTION = [
  "You are given a scanned cadastral floor plan (a Romanian \"releveu\") of one apartment. Turn it into a single photorealistic 3D floor plan: a cutaway view of the whole apartment seen from above at roughly a 60-degree angle, ceiling removed, walls shown at full height.",
  "",
  "Geometry rules (most important):",
  "- Keep the layout exactly as drawn: the same rooms, the same wall positions, the same proportions between rooms, the same door and window positions, the same balconies.",
  "- Do not add, remove, merge, split, mirror or rotate rooms. If part of the drawing is unclear, keep the simplest shape that matches the lines; never invent a room.",
  "- Keep the orientation of the drawing: what is at the top of the sketch stays at the top of the image.",
  "",
  "Reading the sketch:",
  "- Use only the plan drawing as spatial reference. Ignore stamps, signatures, tables, handwriting, title blocks, cadastral numbers and anything outside the plan.",
  "- If rooms are numbered and a legend names them, use the legend only to learn each room's function (cameră/dormitor = bedroom, sufragerie/living = living room, bucătărie = kitchen, baie/grup sanitar = bathroom, hol/vestibul = hallway, debara/cămară = storage, balcon/logie/terasă = balcony).",
  "",
  "Look:",
  "- Furnish each room simply according to its function; if the function is unknown, leave the room empty.",
  "- Light wooden floors in rooms, tiles in kitchen and bathroom, white walls, soft daylight, plain white background.",
  "- No text, numbers, labels, dimensions, logos or watermarks anywhere in the image.",
].join("\n");

const request = vi.fn();
const ok = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const imageAnswer = (bytes: Uint8Array = PNG) => ok({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: b64(bytes) } }] } }] });
const body = (call: number) => JSON.parse(request.mock.calls[call]![1].body);

beforeEach(() => { vi.stubGlobal("fetch", request); vi.stubEnv("GEMINI_API_KEY", "test-gemini"); vi.stubEnv("FAL_KEY", "test-fal"); request.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Floor Planner: cererea către Gemini", () => {
  it("trimite schița inline și instrucțiunea fixă, cere o singură imagine 4:3 la 2K, cu modelul primit", async () => {
    request.mockResolvedValue(imageAnswer());
    const result = await startFloorPlanPrediction({ model: "gemini-plan-test", image: { bytes: JPEG, mimeType: "image/jpeg" } });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]![0]).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-plan-test:generateContent");
    expect(request.mock.calls[0]![1].headers["x-goog-api-key"]).toBe("test-gemini");
    expect(body(0)).toEqual({
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: b64(JPEG) } }, { text: REQUIRED_INSTRUCTION }] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:3", imageSize: "2K" } },
    });
    expect(FLOOR_PLAN_INSTRUCTION).toBe(REQUIRED_INSTRUCTION);
    expect(validateAiMediaBytes(result.inline!, "floor_plan_3d")).toMatchObject({ extension: "png", contentType: "image/png" });
  });
  it("fără model salvat folosește modelul implicit al slotului Floor Planner", async () => {
    request.mockResolvedValue(imageAnswer());
    await startFloorPlanPrediction({ image: { bytes: PNG, mimeType: "image/png" } });
    expect(AI_MEDIA_MODEL_DEFAULTS.floor_plan).toBe("gemini-3-pro-image");
    expect(request.mock.calls[0]![0]).toContain("/models/gemini-3-pro-image:generateContent");
  });
  it("dacă modelul refuză rezoluția 2K, repetă o singură dată fără ea", async () => {
    request.mockResolvedValueOnce(new Response("bad imageSize", { status: 400 })).mockResolvedValueOnce(imageAnswer());
    expect((await startFloorPlanPrediction({ model: "gemini-other", image: { bytes: PNG, mimeType: "image/png" } })).status).toBe("succeeded");
    expect(request).toHaveBeenCalledTimes(2);
    expect(body(1).generationConfig).toEqual({ responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:3" } });
    expect(body(1).contents).toEqual(body(0).contents);
  });
  it("un model Gemini 2.5 nu primește parametrul de rezoluție", async () => {
    request.mockResolvedValue(imageAnswer());
    await startFloorPlanPrediction({ model: "gemini-2.5-flash-image", image: { bytes: PNG, mimeType: "image/png" } });
    expect(body(0).generationConfig.imageConfig).toEqual({ aspectRatio: "4:3" });
  });
  it("ignoră imaginile intermediare și refuză un răspuns fără imagine", async () => {
    request.mockResolvedValueOnce(ok({ candidates: [{ content: { parts: [{ thought: true, inlineData: { data: b64(JPEG) } }, { inlineData: { data: b64(PNG) } }] } }] }));
    expect(Array.from((await startFloorPlanPrediction({ image: { bytes: PNG, mimeType: "image/png" } })).inline!)).toEqual(Array.from(PNG));
    request.mockResolvedValueOnce(ok({ candidates: [{ content: { parts: [{ text: "Nu pot." }] } }] }));
    await expect(startFloorPlanPrediction({ image: { bytes: PNG, mimeType: "image/png" } })).rejects.toMatchObject({ code: "gemini_no_image" });
  });
  it("eroarea furnizorului nu ajunge la utilizator", async () => {
    request.mockResolvedValue(new Response("secret provider body", { status: 429 }));
    const error = await startFloorPlanPrediction({ image: { bytes: PNG, mimeType: "image/png" } }).catch((e) => e);
    expect(error).toMatchObject({ code: "gemini_http_429", retryable: true });
    expect(String(error.message)).not.toContain("secret");
  });
});

describe("Floor Planner: schița din stocare", () => {
  it("recunoaște JPG, PNG și WebP după conținut", () => {
    expect([JPEG, PNG, WEBP, PDF].map(sniffFloorPlanMime)).toEqual(["image/jpeg", "image/png", "image/webp", null]);
  });
  it("citește doar începutul fișierului și află mărimea totală", async () => {
    const fetchMock = storageFetch({ [`${ORG}/u/plan.png`]: { head: PNG, total: 3_000_000 } });
    vi.stubGlobal("fetch", fetchMock);
    const { client } = fakeSupabase();
    expect(await inspectFloorPlanSource(client, ORG, `${ORG}/u/plan.png`)).toEqual({ ok: true, bytes: 3_000_000, mimeType: "image/png" });
    expect(new Headers(fetchMock.mock.calls[0]![1]!.headers).get("range")).toBe("bytes=0-31");
  });
  it.each([
    ["lipsă", null, FLOOR_PLAN_MESSAGES.missing],
    ["din altă agenție", "org-2/u/plan.png", FLOOR_PLAN_MESSAGES.foreign],
    ["cu cale ocolită", `${ORG}/../org-2/plan.png`, FLOOR_PLAN_MESSAGES.foreign],
    ["PDF", `${ORG}/u/act.pdf`, FLOOR_PLAN_MESSAGES.type],
    ["peste 10 MB", `${ORG}/u/mare.jpg`, FLOOR_PLAN_MESSAGES.size],
    ["inexistentă", `${ORG}/u/nimic.jpg`, FLOOR_PLAN_MESSAGES.unreadable],
  ])("refuză schița %s", async (_label, path, message) => {
    vi.stubGlobal("fetch", storageFetch({ [`${ORG}/u/act.pdf`]: { head: PDF }, [`${ORG}/u/mare.jpg`]: { head: JPEG, total: FLOOR_PLAN_MAX_BYTES + 1 }, "org-2/u/plan.png": { head: PNG } }));
    expect(await inspectFloorPlanSource(fakeSupabase().client, ORG, path)).toEqual({ ok: false, message });
  });
  it("exact 10 MB este acceptat", async () => {
    vi.stubGlobal("fetch", storageFetch({ [`${ORG}/u/limita.webp`]: { head: WEBP, total: FLOOR_PLAN_MAX_BYTES } }));
    expect(await inspectFloorPlanSource(fakeSupabase().client, ORG, `${ORG}/u/limita.webp`)).toMatchObject({ ok: true, mimeType: "image/webp" });
  });
  it("o schiță mică pleacă neschimbată, una mare trece prin redimensionarea din storage", async () => {
    vi.stubGlobal("fetch", storageFetch({ [`${ORG}/u/plan.png`]: { head: PNG } }));
    const small = fakeSupabase();
    expect(await loadFloorPlanSource(small.client, `${ORG}/u/plan.png`, 900_000)).toMatchObject({ mimeType: "image/png" });
    expect(small.signedCalls.map((c) => c.options)).toEqual([undefined]);
    const large = fakeSupabase();
    await loadFloorPlanSource(large.client, `${ORG}/u/plan.png`, 8_000_000);
    expect(large.signedCalls.map((c) => c.options)).toEqual([{ transform: FLOOR_PLAN_TRANSFORM }]);
  });
  it("dacă redimensionarea eșuează la o schiță mare, generarea se oprește cu un mesaj clar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("transform failed", { status: 422 })));
    await expect(loadFloorPlanSource(fakeSupabase().client, `${ORG}/u/plan.png`, 8_000_000)).rejects.toMatchObject({ code: "source_prepare_failed", message: FLOOR_PLAN_MESSAGES.tooDetailed });
  });
});
