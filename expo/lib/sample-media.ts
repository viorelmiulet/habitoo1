// Invented Studio AI results, 3D plans and clips for the sample-data mode (Quick view and demos). Nothing here is
// real, nothing is sent anywhere and nothing is charged; the words are written by hand, as the CRM would send them.
import { Asset } from "expo-asset";

import type { Clips, FloorPlan, FloorPlans, Studio, StudioItem } from "./media";

/** A refusal shaped as the CRM's answers are, so the screens word it by the same rule (`lib/problems.ts`). */
class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown) {
    super("sample");
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

const picture = (file: number): string | null => Asset.fromModule(file).uri || null;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const SAMPLE_MEDIA_IDS = { enhanced: id(1501), video: id(1502), banner: id(1503), failed: id(1504), plan: id(1511), colleaguePlan: id(1512) };

const KIND_LABEL: Record<string, string> = { photo_enhance: "Îmbunătățire poză", photo_video: "Video de prezentare", marketing_image: "Imagine marketing" };
const COST: Record<string, number> = { photo_enhance: 10, photo_video: 40, marketing_image: 10 };
const PLAN_COST = 20;
const LIMIT = 300;
const exhausted = () => `Ai folosit creditele AI incluse luna aceasta (${used}/${LIMIT}). Se resetează pe 1 ianuarie. Administratorul agenției poate solicita credite suplimentare.`;

let used = 245;
let studioItems: StudioItem[] | null = null;
let plans: FloorPlan[] | null = null;
/** How many more times a running result is asked about before it is ready. */
const waits = new Map<string, number>();

const credits = () => ({ used, limit: LIMIT, remaining: Math.max(0, LIMIT - used), line: `Credite AI rămase luna aceasta: ${Math.max(0, LIMIT - used)}` });

function studioItem(key: string, kind: string, extra: Partial<StudioItem> = {}): StudioItem {
  const done = extra.done ?? true;
  return {
    id: key, kind, kindLabel: KIND_LABEL[kind] ?? "Studio AI", video: kind === "photo_video", prompt: "", running: false, done, statusLabel: done ? "Gata" : "Eșuat", tone: done ? "success" : "danger",
    error: null, date: "27 dec. 2026, 10:12", mine: true, canDelete: true, outputUrl: null, sourceUrl: null, compare: false, ...extra,
  };
}

function studioList(): StudioItem[] {
  studioItems ??= [
    studioItem(SAMPLE_MEDIA_IDS.enhanced, "photo_enhance", { prompt: "lumină naturală mai clară, fără să modifici camera", outputUrl: picture(require("../assets/sample-living-room.jpg")), sourceUrl: picture(require("../assets/sample-studio.jpg")), compare: true }),
    studioItem(SAMPLE_MEDIA_IDS.video, "photo_video", { prompt: "mișcare lentă de cameră prin living", date: "26 dec. 2026, 17:40", outputUrl: "https://example.com/clip.mp4", sourceUrl: picture(require("../assets/sample-living-room.jpg")) }),
    studioItem(SAMPLE_MEDIA_IDS.banner, "marketing_image", { prompt: "banner curat cu text „Casă nouă în Pipera”, tonuri calde", date: "24 dec. 2026, 09:05", mine: false, canDelete: false, outputUrl: picture(require("../assets/sample-house.jpg")) }),
    studioItem(SAMPLE_MEDIA_IDS.failed, "photo_enhance", { done: false, date: "23 dec. 2026, 14:31", error: "Serviciul de imagini nu a răspuns. Încearcă din nou.", sourceUrl: picture(require("../assets/sample-new-flat.jpg")) }),
  ];
  return studioItems;
}

export function sampleStudio(): Studio {
  const kind = (key: string, hint: string, placeholder: string, needsPhoto: boolean) => ({
    kind: key, label: KIND_LABEL[key]!, hint, placeholder, promptLabel: needsPhoto ? "Instrucțiune (opțional)" : "Ce imagine vrei", needsPhoto, cost: COST[key]!, button: `Generează · ${COST[key]} credite`,
  });
  return {
    enabled: true, message: null, configured: true, configuredNote: null,
    description: "Îmbunătățește fotografiile proprietăților, creează un scurt video de prezentare dintr-o poză sau generează imagini pentru materiale de marketing.",
    note: "Rezultatele rămân în agenția ta. Nimic nu se publică automat.",
    webNote: "Ca pe site, Studio AI pornește de la o fotografie încărcată și nu adaugă singur rezultatul în pozele unei proprietăți.",
    credits: credits(),
    kinds: [
      kind("photo_enhance", "Încarcă o fotografie a proprietății. Lasă instrucțiunea goală pentru o curățare naturală a luminii și a culorilor.", "ex. lumină naturală mai clară, fără să modifici camera", true),
      kind("photo_video", "Dintr-o fotografie se creează un scurt video de prezentare. Durează de obicei 1–3 minute.", "ex. mișcare lentă de cameră prin living", true),
      kind("marketing_image", "Descrie imaginea de care ai nevoie pentru postări sau materiale. Nu folosi această imagine ca fotografie a proprietății.", "ex. banner curat cu text „Casă nouă în Pipera”, tonuri calde", false),
    ],
    items: [...studioList()],
  };
}

/** Starts once per key: the same key again answers with the first result and charges nothing more. */
export function sampleStudioStart(input: { requestId: string; kind: string; prompt: string; photoUri: string | null }): { item: StudioItem; message: string } {
  const list = studioList();
  const again = list.find((item) => item.id === input.requestId);
  if (again) return { item: again, message: again.running ? "Generarea este deja pornită. Rezultatul apare aici când este gata." : "Generarea este deja gata." };
  const cost = COST[input.kind] ?? 10;
  if (used + cost > LIMIT) throw new ApiError(409, { error: exhausted() });
  used += cost;
  const item = studioItem(input.requestId, input.kind, { prompt: input.prompt.trim(), running: true, done: false, statusLabel: "În lucru", tone: "warning", date: "acum", canDelete: false, sourceUrl: input.photoUri });
  waits.set(item.id, 1);
  studioItems = [item, ...list];
  return { item, message: "Generarea a pornit. Rezultatul apare aici când este gata." };
}

export function sampleStudioRefresh(key: string): { item: StudioItem } {
  const list = studioList();
  const item = list.find((one) => one.id === key);
  if (!item) throw new ApiError(404, { error: "Generarea nu a fost găsită." });
  if (!item.running) return { item };
  const left = waits.get(key) ?? 0;
  if (left > 0) {
    waits.set(key, left - 1);
    return { item };
  }
  const done: StudioItem = {
    ...item, running: false, done: true, statusLabel: "Gata", tone: "success", canDelete: true,
    outputUrl: item.video ? "https://example.com/clip.mp4" : picture(require("../assets/sample-new-flat.jpg")), compare: item.kind === "photo_enhance" && Boolean(item.sourceUrl),
  };
  studioItems = list.map((one) => (one.id === key ? done : one));
  return { item: done };
}

export function sampleStudioDelete(key: string): { ok: boolean; message: string } {
  studioItems = studioList().filter((item) => item.id !== key);
  return { ok: true, message: "Șters." };
}

function plan(key: string, extra: Partial<FloorPlan> = {}): FloorPlan {
  return { id: key, running: false, done: true, statusLabel: "Reușit", tone: "success", error: null, date: "27 dec. 2026, 11:20", mine: true, canDelete: true, outputUrl: picture(require("../assets/sample-new-flat.jpg")), sourceUrl: picture(require("../assets/sample-studio.jpg")), ...extra };
}
function planList(): FloorPlan[] {
  plans ??= [plan(SAMPLE_MEDIA_IDS.plan), plan(SAMPLE_MEDIA_IDS.colleaguePlan, { date: "22 dec. 2026, 16:02", mine: false, canDelete: false, outputUrl: picture(require("../assets/sample-house.jpg")) })];
  return plans;
}

export function sampleFloorPlans(): FloorPlans {
  const list = planList();
  return {
    enabled: true, message: null,
    description: "Încarcă schița cadastrală (releveul) apartamentului și primești un plan 3D orientativ, generat de AI.",
    hint: "O schiță clară, fotografiată drept, dă cel mai bun rezultat.",
    cost: PLAN_COST, button: `Generează planul 3D · ${PLAN_COST} credite`, busy: list.some((one) => one.running && one.mine),
    runningNote: "Se generează planul… Poate dura până la două minute.",
    resultNote: "Plan 3D orientativ, generat de AI din schiță. Verifică-l cu schița înainte de a-l folosi.",
    deleteQuestion: { title: "Ștergi acest plan?", body: "Planul 3D și schița lui se șterg definitiv. Creditele folosite nu se restituie.", confirm: "Șterge planul" },
    webNote: "„Regenerează” rămâne pe site.",
    credits: credits(), items: [...list],
  };
}

export function sampleFloorPlanStart(input: { requestId: string; photoUri: string }): { item: FloorPlan; message: string } {
  const list = planList();
  const again = list.find((one) => one.id === input.requestId);
  if (again) return { item: again, message: again.running ? "Generarea este deja pornită. Rezultatul apare aici când este gata." : "Generarea este deja gata." };
  if (used + PLAN_COST > LIMIT) throw new ApiError(409, { error: exhausted() });
  used += PLAN_COST;
  const item = plan(input.requestId, { running: true, done: false, statusLabel: "În lucru", tone: "warning", date: "acum", canDelete: false, outputUrl: null, sourceUrl: input.photoUri });
  waits.set(item.id, 1);
  plans = [item, ...list];
  return { item, message: "Generarea este deja pornită. Rezultatul apare aici când este gata." };
}

export function sampleFloorPlan(key: string): { item: FloorPlan } {
  const list = planList();
  const item = list.find((one) => one.id === key);
  if (!item) throw new ApiError(404, { error: "Planul nu a fost găsit." });
  if (!item.running) return { item };
  const left = waits.get(key) ?? 0;
  if (left > 0) {
    waits.set(key, left - 1);
    return { item };
  }
  const done: FloorPlan = { ...item, running: false, done: true, statusLabel: "Reușit", tone: "success", canDelete: true, outputUrl: picture(require("../assets/sample-new-flat.jpg")) };
  plans = list.map((one) => (one.id === key ? done : one));
  return { item: done };
}

export function sampleFloorPlanDelete(key: string): { ok: boolean; message: string } {
  plans = planList().filter((one) => one.id !== key);
  return { ok: true, message: "Planul a fost șters." };
}

const CLIPS: Clips["clips"] = [
  { id: id(1521), title: "HB-204 · Apartament 2 camere, Parcul Teilor", fileName: "HB-204-vertical.mp4", line: "27 dec. 2026, 12:04 · Vertical 9:16 · 0:24", propertyId: id(101), music: "Seară liniștită", musicDetail: "Calm · Artist Fictiv", license: "Pixabay Content License" },
  { id: id(1522), title: "HB-117 · Casă cu grădină și garaj dublu, Centru", fileName: "HB-117-orizontal-prezentare-completa.mp4", line: "21 dec. 2026, 18:30 · Orizontal 16:9 · 0:41", propertyId: id(102), music: "MP3 propriu · melodia-mea.mp3", musicDetail: null, license: null },
  { id: id(1523), title: "Garsonieră Mărăști", fileName: "garsoniera-patrat.mp4", line: "15 dec. 2026, 09:12 · Pătrat 1:1 · 0:18", propertyId: null, music: "Fără muzică", musicDetail: null, license: null },
];

export function sampleClips(page: number): Clips {
  return {
    clips: page > 1 ? [] : CLIPS, total: CLIPS.length, totalLabel: `${CLIPS.length} clipuri`, nextPage: null,
    note: "Clipurile se creează pe site, din fișa proprietății, și rămân pe dispozitivul pe care au fost descărcate. Aici vezi istoricul lor și muzica folosită.",
    empty: "Niciun clip înregistrat",
  };
}

/** Back to the first state; used by the tests. */
export function resetSampleMedia(): void {
  used = 245;
  studioItems = null;
  plans = null;
  waits.clear();
}
