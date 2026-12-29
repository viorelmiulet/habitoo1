// MB10 — the rules of Studio AI, Floor Planner and „Clipurile mele” on the phone, with invented results: the rows in
// „Mai mult”, the request key that keeps a second tap from starting or charging twice, what blocks „Generează”, the
// list bookkeeping, the words for a failed load and the demonstration data. Nothing here calls AI or a video service.
import { beforeEach, expect, mock, test } from "bun:test";

import { answeredRequest, creditsCost, failedRequest, mediaProblem, mediaRequest, mediaShareText, runningIds, studioBlocker, studioPayload, STUDIO_PHOTO_MISSING, STUDIO_PROMPT_MISSING, withItem, withoutItem } from "./media";
import { GRID_GROUPS, gridItemShown } from "./home-grid";
import { problemText } from "./problems";

mock.module("expo-asset", () => ({ Asset: { fromModule: (file: { default: string }) => ({ uri: file.default }) } }));
Bun.plugin({
  name: "picture-paths",
  setup(build) {
    build.onLoad({ filter: /\.(jpe?g|png)$/ }, ({ path }) => ({ exports: { default: path }, loader: "object" }));
  },
});
const sample = await import("./sample-media");
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
beforeEach(() => sample.resetSampleMedia());

test("cele trei funcții stau în grila de pe Acasă unde le are meniul site-ului", () => {
  const rows = (title: string) => GRID_GROUPS.find((g) => g.title === title)?.items.map((r) => [r.key, r.label, r.pathname]);
  expect(rows("Proprietăți")).toEqual([["developments", "Ansambluri", "/developments"], ["clips", "Clipurile mele", "/clips"]]);
  expect(rows("Piață și marketing")?.slice(-3)).toEqual([["acp", "ACP", "/acp"], ["studio", "Studio AI", "/studio"], ["floor-planner", "Floor Planner", "/floor-planner"]]);
});

test("o pictogramă dispare doar când CRM-ul spune că funcția e oprită pentru agenție", () => {
  expect(["studio", "floor-planner", "clips", "acp"].map((row) => gridItemShown(row, { isAdmin: false, ai: null }))).toEqual([true, true, true, true]);
  // Un server mai vechi nu trimite câmpurile: rândurile rămân.
  expect(["studio", "floor-planner"].map((row) => gridItemShown(row, { isAdmin: false, ai: {} }))).toEqual([true, true]);
  expect(["studio", "floor-planner", "clips"].map((row) => gridItemShown(row, { isAdmin: false, ai: { studioEnabled: false, floorPlannerEnabled: true } }))).toEqual([false, true, true]);
  expect(["studio", "floor-planner", "clips"].map((row) => gridItemShown(row, { isAdmin: false, ai: { studioEnabled: true, floorPlannerEnabled: false } }))).toEqual([true, false, true]);
});

test("aceeași cerere își păstrează cheia până la un răspuns; una schimbată sau una la care s-a răspuns primește alta", () => {
  let n = 0;
  const newId = () => `cerere-${++n}`;
  const payload = studioPayload("photo_enhance", " mai multă lumină ", "file:///poza.jpg");
  const first = mediaRequest(null, payload, newId);
  expect(first).toEqual({ payload, id: "cerere-1", answered: false });
  // A doua apăsare și reîncercarea după „fără internet” pleacă sub aceeași cheie.
  expect(mediaRequest(first, studioPayload("photo_enhance", "mai multă lumină", "file:///poza.jpg"), newId)).toBe(first);
  expect(mediaRequest(failedRequest(first, false), payload, newId).id).toBe("cerere-1");
  // Altă poză, alt text sau altă operație: cerere nouă.
  expect(mediaRequest(first, studioPayload("photo_enhance", "mai multă lumină", "file:///alta.jpg"), newId).id).toBe("cerere-2");
  expect(mediaRequest(first, studioPayload("photo_video", "mai multă lumină", "file:///poza.jpg"), newId).id).toBe("cerere-3");
  // După un răspuns (reușită sau refuz scris de CRM), aceeași formă pornește o cerere nouă.
  expect(mediaRequest(answeredRequest(first), payload, newId).id).toBe("cerere-4");
  expect(mediaRequest(failedRequest(first, true), payload, newId).id).toBe("cerere-5");
});

test("„Generează” cere fotografia sau textul, după operație", () => {
  const photo = { kind: "photo_enhance", needsPhoto: true };
  const image = { kind: "marketing_image", needsPhoto: false };
  expect(studioBlocker(photo, "", false)).toBe(STUDIO_PHOTO_MISSING);
  expect(studioBlocker(photo, "", true)).toBeNull();
  expect(studioBlocker(image, "   ", true)).toBe(STUDIO_PROMPT_MISSING);
  expect(studioBlocker(image, "banner", false)).toBeNull();
  expect(studioBlocker(null, "x", true)).toBe(STUDIO_PHOTO_MISSING);
  expect([1, 10, 40].map(creditsCost)).toEqual(["1 credit", "10 credite", "40 credite"]);
});

test("un rezultat își ia locul în listă, iar cele în lucru se întreabă din nou", () => {
  const items = [{ id: "a", running: true }, { id: "b", running: false }];
  expect(withItem(items, { id: "a", running: false })).toEqual([{ id: "a", running: false }, { id: "b", running: false }]);
  expect(withItem(items, { id: "c", running: true }).map((i) => i.id)).toEqual(["c", "a", "b"]);
  expect(withoutItem(items, "a")).toEqual([{ id: "b", running: false }]);
  expect(runningIds(items)).toEqual(["a"]);
  expect(mediaShareText("Plan 3D", "https://exemplu.test/plan.png")).toBe("Plan 3D\nhttps://exemplu.test/plan.png");
});

test("un ecran care nu se încarcă spune de ce, cu propoziția CRM-ului când există", () => {
  expect(mediaProblem("offline", "studio")).toMatchObject({ title: "Fără internet", retry: true });
  expect(mediaProblem("access", "plans", "Contul agenției este suspendat.")).toEqual({ kind: "access", title: "Nu ai acces", message: "Contul agenției este suspendat.", retry: false });
  expect(mediaProblem("server", "clips")).toMatchObject({ title: "Clipurile nu au putut fi încărcate", retry: true });
  expect(mediaProblem("server", "studio").title).toBe("Studio AI nu a putut fi încărcat");
  expect(mediaProblem("session", "plans").retry).toBe(false);
});

test("date demonstrative, Studio AI: pornire, progres, reușită, cerere repetată, credite insuficiente și ștergere", () => {
  const before = sample.sampleStudio();
  expect(before.kinds.map((k) => [k.kind, k.cost, k.needsPhoto])).toEqual([["photo_enhance", 10, true], ["photo_video", 40, true], ["marketing_image", 10, false]]);
  expect(before.credits).toMatchObject({ remaining: 55, line: "Credite AI rămase luna aceasta: 55" });
  expect(before.items.map((i) => [i.kindLabel, i.statusLabel, i.compare, i.canDelete])).toEqual([["Îmbunătățire poză", "Gata", true, true], ["Video de prezentare", "Gata", false, true], ["Imagine marketing", "Gata", false, false], ["Îmbunătățire poză", "Eșuat", false, true]]);

  const ask = { requestId: key(1), kind: "photo_enhance", prompt: " lumină caldă ", photoUri: "file:///poza.jpg" };
  const started = sample.sampleStudioStart(ask);
  expect(started.item).toMatchObject({ id: key(1), running: true, done: false, statusLabel: "În lucru", canDelete: false, prompt: "lumină caldă" });
  expect(sample.sampleStudio().credits?.remaining).toBe(45);
  // A doua apăsare: aceeași generare, niciun credit în plus.
  expect(sample.sampleStudioStart(ask).item.id).toBe(key(1));
  expect(sample.sampleStudio().items.filter((i) => i.id === key(1))).toHaveLength(1);
  expect(sample.sampleStudio().credits?.remaining).toBe(45);
  // Progres, apoi reușită cu „Înainte / După”.
  expect(sample.sampleStudioRefresh(key(1)).item.running).toBe(true);
  expect(sample.sampleStudioRefresh(key(1)).item).toMatchObject({ running: false, done: true, statusLabel: "Gata", compare: true, canDelete: true });

  // Un video costă 40 și mai sunt 45; al doilea nu mai încape: mesajul CRM-ului, nimic pornit.
  expect(sample.sampleStudioStart({ requestId: key(2), kind: "photo_video", prompt: "", photoUri: "file:///poza.jpg" }).item.video).toBe(true);
  let refusal: unknown = null;
  try {
    sample.sampleStudioStart({ requestId: key(3), kind: "marketing_image", prompt: "banner", photoUri: null });
  } catch (error) {
    refusal = error;
  }
  expect(problemText(refusal, "alt text")).toBe("Ai folosit creditele AI incluse luna aceasta (295/300). Se resetează pe 1 ianuarie. Administratorul agenției poate solicita credite suplimentare.");
  expect(sample.sampleStudio().items.some((i) => i.id === key(3))).toBe(false);

  expect(sample.sampleStudioDelete(key(1))).toEqual({ ok: true, message: "Șters." });
  expect(sample.sampleStudio().items.some((i) => i.id === key(1))).toBe(false);
});

test("date demonstrative, Floor Planner și Clipurile mele", () => {
  const plans = sample.sampleFloorPlans();
  expect(plans).toMatchObject({ enabled: true, cost: 20, button: "Generează planul 3D · 20 credite", busy: false });
  expect(plans.items.map((p) => [p.statusLabel, p.mine, p.canDelete])).toEqual([["Reușit", true, true], ["Reușit", false, false]]);
  const ask = { requestId: key(10), photoUri: "file:///schita.jpg" };
  expect(sample.sampleFloorPlanStart(ask).item).toMatchObject({ running: true, statusLabel: "În lucru", outputUrl: null });
  expect(sample.sampleFloorPlanStart(ask).item.id).toBe(key(10));
  expect(sample.sampleFloorPlans()).toMatchObject({ busy: true, credits: { remaining: 35 } });
  expect(sample.sampleFloorPlan(key(10)).item.running).toBe(true);
  expect(sample.sampleFloorPlan(key(10)).item).toMatchObject({ running: false, done: true, statusLabel: "Reușit" });
  expect(sample.sampleFloorPlanDelete(key(10))).toEqual({ ok: true, message: "Planul a fost șters." });
  expect(sample.sampleFloorPlans().items).toHaveLength(2);

  const clips = sample.sampleClips(1);
  expect(clips).toMatchObject({ total: 3, totalLabel: "3 clipuri", nextPage: null });
  expect(clips.clips.map((c) => c.music)).toEqual(["Seară liniștită", "MP3 propriu · melodia-mea.mp3", "Fără muzică"]);
  expect(clips.note).toContain("pe site");
});
