// Studio AI, Floor Planner and „Clipurile mele” on the phone. Pure: every label, cost, status and sentence about a
// result comes written by the CRM; here are only the screen's own words, the request key and the list bookkeeping.
import type { GetMobileStudioOutput, ListMobileClipsOutput, ListMobileFloorPlansOutput } from "./api.gen";
import type { AiOverview } from "./ai";
import type { OwnerProblem } from "./owner-listings";
import { PROBLEM_TEXTS, type ProblemKind } from "./problems";

export type Studio = GetMobileStudioOutput;
export type StudioItem = Studio["items"][number];
export type StudioKind = Studio["kinds"][number];
export type FloorPlans = ListMobileFloorPlansOutput;
export type FloorPlan = FloorPlans["items"][number];
export type Clips = ListMobileClipsOutput;
export type Clip = Clips["clips"][number];

export const STUDIO_TITLE = "Studio AI";
export const FLOOR_PLANNER_TITLE = "Floor Planner";
export const CLIPS_TITLE = "Clipurile mele";
export const STUDIO_NEW = "Generare nouă";
export const STUDIO_RESULTS = "Rezultate";
export const STUDIO_EMPTY_TITLE = "Niciun rezultat încă";
export const STUDIO_EMPTY_NOTE = "Alege ce vrei să generezi, iar rezultatele apar aici.";
export const STUDIO_DELETE = { question: "Ștergi acest rezultat?", warning: "Rezultatul și fotografia lui se șterg definitiv. Creditele folosite nu se restituie.", confirm: "Șterge rezultatul" } as const;
export const STUDIO_STARTING = "Se generează…";
export const STUDIO_UPLOADING = "Se încarcă fotografia…";
export const STUDIO_PICK = "Alege din galerie";
export const STUDIO_SHOOT = "Fotografiază";
export const STUDIO_PHOTO_READY = "Fotografia aleasă";
export const STUDIO_CHANGE_PHOTO = "Alege altă fotografie";
export const STUDIO_PHOTO_MISSING = "Alege o fotografie înainte de a genera.";
export const STUDIO_PROMPT_MISSING = "Scrie ce imagine vrei să genereze.";
export const STUDIO_VIDEO_READY = "Clipul este gata.";
export const STUDIO_OPEN_VIDEO = "Redă clipul";
export const MEDIA_OPEN = "Deschide";
export const MEDIA_SHARE = "Distribuie";
export const MEDIA_DELETE = "Șterge";
export const MEDIA_BEFORE = "Înainte";
export const MEDIA_AFTER = "După";
export const MEDIA_RUNNING_NOTE = "Poți închide aplicația: lucrul continuă, iar rezultatul apare aici când revii.";
export const MEDIA_OLD_APP = "Pentru a alege o fotografie din telefon ai nevoie de versiunea nouă a aplicației.";
export const MEDIA_CAMERA_ASK = "Habitoo folosește camera ca să fotografiezi direct ce vrei să trimiți la generare.";
export const MEDIA_CAMERA_DENIED = "Camera este oprită pentru Habitoo. O poți porni din setările telefonului sau poți alege o fotografie din galerie.";
export const FLOOR_PLAN_NEW = "Plan nou";
export const FLOOR_PLAN_SKETCH = "Schița";
export const FLOOR_PLAN_RESULT = "Plan 3D";
export const FLOOR_PLAN_HISTORY = "Istoric";
export const FLOOR_PLAN_EMPTY = "Niciun plan generat încă.";
export const FLOOR_PLAN_PICK = "Alege schița din galerie";
export const FLOOR_PLAN_SHOOT = "Fotografiază schița";
export const FLOOR_PLAN_CHANGE = "Alege altă schiță";
export const FLOOR_PLAN_NO_SKETCH = "Schița nu mai este disponibilă.";
export const FLOOR_PLAN_GENERATING = "Se generează planul…";
export const CLIPS_OPEN_PROPERTY = "Deschide proprietatea";
/** How often a screen asks again while something runs. */
export const MEDIA_POLL_MS = 6000;

/** A row is hidden only when the CRM says its function is switched off for the agency, as in the site's menu. */
export function moreRowShown(key: string, overview: Pick<AiOverview, "studioEnabled" | "floorPlannerEnabled"> | null): boolean {
  if (key === "studio") return overview?.studioEnabled !== false;
  if (key === "floor-planner") return overview?.floorPlannerEnabled !== false;
  return true;
}

/** „10 credite”, as the site writes a cost. */
export const creditsCost = (cost: number): string => `${cost} ${cost === 1 ? "credit" : "credite"}`;

export type MediaRequest = { payload: string; id: string; answered: boolean };
/**
 * The key a start request travels with. The same request sent again (a second tap, a retry after no answer) keeps
 * its key, so the CRM starts and charges once; a changed request, or one the CRM has answered, gets a new key.
 */
export function mediaRequest(last: MediaRequest | null, payload: string, newId: () => string): MediaRequest {
  if (last && !last.answered && last.payload === payload) return last;
  return { payload, id: newId(), answered: false };
}
export const answeredRequest = (request: MediaRequest): MediaRequest => ({ ...request, answered: true });
/** After a failed start: a refusal written by the CRM closes the request (the next try is a new one); no answer at all keeps the key. */
export const failedRequest = (request: MediaRequest, serverAnswered: boolean): MediaRequest => (serverAnswered ? answeredRequest(request) : request);

/** What a Studio AI request is made of, for the key: the operation, the instruction and the chosen photograph. */
export const studioPayload = (kind: string, prompt: string, photoUri: string | null): string => JSON.stringify([kind, prompt.trim(), photoUri ?? ""]);

/** Why „Generează” cannot start yet; null when it can. */
export function studioBlocker(kind: Pick<StudioKind, "kind" | "needsPhoto"> | null, prompt: string, hasPhoto: boolean): string | null {
  if (!kind) return STUDIO_PHOTO_MISSING;
  if (kind.needsPhoto && !hasPhoto) return STUDIO_PHOTO_MISSING;
  if (!kind.needsPhoto && prompt.trim() === "") return STUDIO_PROMPT_MISSING;
  return null;
}

/** A started or refreshed result takes its place in the list: in place when it is there, first when it is new. */
export function withItem<T extends { id: string }>(items: readonly T[], item: T): T[] {
  return items.some((one) => one.id === item.id) ? items.map((one) => (one.id === item.id ? item : one)) : [item, ...items];
}
export const withoutItem = <T extends { id: string }>(items: readonly T[], id: string): T[] => items.filter((one) => one.id !== id);
export const runningIds = (items: readonly { id: string; running: boolean }[]): string[] => items.filter((item) => item.running).map((item) => item.id);

/** What is shared: a line saying what it is, then the temporary address. The address is kept nowhere else. */
export const mediaShareText = (what: string, url: string): string => `${what}\n${url}`;

export function mediaProblem(kind: ProblemKind, what: "studio" | "plans" | "clips", sentence?: string | null): OwnerProblem {
  const said = sentence?.trim();
  if (kind === "offline") return { kind: "offline", title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
  if (kind === "session") return { kind: "session", title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
  if (kind === "access") return { kind: "access", title: "Nu ai acces", message: said || "Contul agenției nu are acces aici.", retry: false };
  if (kind === "preview") return { kind: "preview", title: "Indisponibil în previzualizare", message: PROBLEM_TEXTS.preview, retry: false };
  const names = { studio: "Studio AI nu a putut fi încărcat", plans: "Planurile nu au putut fi încărcate", clips: "Clipurile nu au putut fi încărcate" };
  return { kind: "server", title: names[what], message: said || "Încearcă din nou peste câteva momente.", retry: true };
}
