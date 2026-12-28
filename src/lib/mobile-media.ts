// Studio AI, Floor Planner și „Clipurile mele” pentru aplicația de telefon. Modul pur: fiecare etichetă, stare, cost și
// propoziție se scrie aici, cu cuvintele paginilor `/app/ai-media`, `/app/floor-planner` și `/app/clipurile-mele`;
// telefonul doar le afișează. Costurile și modelele nu se hotărăsc aici.
import type { AiCreditUsage } from "@/lib/ai/credits/credits";
import { FLOOR_PLAN_NOTE, FLOOR_PLAN_STATUS, type FloorPlanItem } from "@/lib/ai/media/floor-plan";
import type { AiMediaItem } from "@/lib/ai/media/media.functions";
import { STUDIO_DESCRIPTION, STUDIO_KIND_LABEL, STUDIO_KINDS, STUDIO_NO_RESULT, STUDIO_NOT_CONFIGURED, STUDIO_NOTE, STUDIO_STATUS, type StudioKindKey } from "@/lib/ai/media/studio";
import { CLIPS_PAGE_SIZE, clipMusicLabel } from "@/lib/generated-video-clips";
import { VIDEO_FORMATS } from "@/lib/property-video";
import { formatDuration } from "@/lib/video-music";

export const MOBILE_STUDIO_KINDS = ["photo_enhance", "photo_video", "marketing_image"] as const;
/** Apelul către modelul de imagini se oprește singur după 110 s; peste acest prag cererea a fost întreruptă (regula Floor Planner). */
export const MOBILE_MEDIA_INTERRUPTED_MS = 5 * 60 * 1000;

export const MOBILE_MEDIA_STALE_REQUEST = "Cererea nu mai poate fi reluată. Pornește o generare nouă.";
export const MOBILE_MEDIA_ALREADY_RUNNING = "Generarea este deja pornită. Rezultatul apare aici când este gata.";
export const MOBILE_MEDIA_FAILED = "Generarea nu a reușit. Pornește una nouă.";
export const MOBILE_MEDIA_ALREADY_DONE = "Generarea este deja gata.";
export const MOBILE_MEDIA_UPLOAD_REFUSED = "Fotografia nu a putut fi pregătită pentru încărcare. Încearcă din nou.";
export const MOBILE_STUDIO_GONE = "Generarea nu a fost găsită.";
export const MOBILE_STUDIO_NOT_MINE = "Poți șterge doar rezultatele generate de tine.";
export const MOBILE_STUDIO_WEB_NOTE = "Ca pe site, Studio AI pornește de la o fotografie încărcată și nu adaugă singur rezultatul în pozele unei proprietăți.";
export const MOBILE_FLOOR_PLAN_DESCRIPTION = "Încarcă schița cadastrală (releveul) apartamentului și primești un plan 3D orientativ, generat de AI.";
export const MOBILE_FLOOR_PLAN_HINT = "O schiță clară, fotografiată drept, dă cel mai bun rezultat.";
export const MOBILE_FLOOR_PLAN_STARTED = "Planul 3D a fost generat.";
export const MOBILE_FLOOR_PLAN_RUNNING = "Se generează planul… Poate dura până la două minute.";
export const MOBILE_FLOOR_PLAN_FAILED = "Planul nu a putut fi generat.";
export const MOBILE_FLOOR_PLAN_DELETED = "Planul a fost șters.";
export const MOBILE_FLOOR_PLAN_DELETE = { title: "Ștergi acest plan?", body: "Planul 3D și schița lui se șterg definitiv. Creditele folosite nu se restituie.", confirm: "Șterge planul" } as const;
export const MOBILE_FLOOR_PLAN_WEB_NOTE = "„Regenerează” rămâne pe site.";
export const MOBILE_CLIPS_NOTE = "Clipurile se creează pe site, din fișa proprietății, și rămân pe dispozitivul pe care au fost descărcate. Aici vezi istoricul lor și muzica folosită.";
export const MOBILE_CLIPS_EMPTY = "Niciun clip înregistrat";

const TONES = { pending: "warning", published: "success", error: "danger" } as const;
const momentFormat = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });
const moment = (value: string | null | undefined): string => (value && !Number.isNaN(Date.parse(value)) ? momentFormat.format(new Date(value)) : "—");

/** „10 credite”, „un credit” scris ca pe site: „1 credit”. */
export const creditsWord = (cost: number): string => `${cost} ${cost === 1 ? "credit" : "credite"}`;

/** Creditele lunii, cu propoziția de pe pagina Floor Planner; `null` când nu pot fi citite. */
export function mobileMediaCredits(usage: AiCreditUsage | null | undefined) {
  if (!usage) return null;
  const used = Number(usage.used ?? 0) || 0;
  const limit = Number(usage.limit ?? 0) || 0;
  const remaining = Math.max(0, limit - used);
  return { used, limit, remaining, line: `Credite AI rămase luna aceasta: ${remaining}` };
}

/** Operațiile Studio AI, cu indicațiile de pe site și costul citit din tabela din care serverul rezervă creditele. */
export function mobileStudioKinds(cost: (kind: StudioKindKey) => number) {
  return STUDIO_KINDS.map((option) => ({
    kind: option.kind as string,
    label: option.label,
    hint: option.hint,
    placeholder: option.placeholder,
    promptLabel: option.kind === "marketing_image" ? "Ce imagine vrei" : "Instrucțiune (opțional)",
    needsPhoto: option.needsPhoto,
    cost: cost(option.kind),
    button: `Generează · ${creditsWord(cost(option.kind))}`,
  }));
}

export function toMobileStudioItem(item: AiMediaItem, mine: boolean) {
  const status = STUDIO_STATUS[item.status] ?? STUDIO_STATUS.failed;
  const done = item.status === "succeeded" && Boolean(item.outputUrl);
  return {
    id: item.id,
    kind: item.kind as string,
    kindLabel: STUDIO_KIND_LABEL[item.kind] ?? "Studio AI",
    video: item.kind === "photo_video",
    prompt: item.prompt ?? "",
    running: item.status === "running",
    done,
    statusLabel: status.label,
    tone: TONES[status.state] as string,
    error: item.status === "running" || done ? null : (item.error ?? STUDIO_NO_RESULT),
    date: moment(item.createdAt),
    mine,
    canDelete: mine && item.status !== "running",
    outputUrl: done ? item.outputUrl : null,
    sourceUrl: item.sourceUrl,
    /** „Înainte și după” are sens doar la o poză îmbunătățită care are încă originalul. */
    compare: done && item.kind === "photo_enhance" && Boolean(item.sourceUrl),
  };
}
export type MobileStudioItem = ReturnType<typeof toMobileStudioItem>;

export function mobileStudioShell(input: { enabled: boolean; message: string | null; configured: boolean }) {
  return {
    enabled: input.enabled,
    message: input.message,
    configured: input.configured,
    configuredNote: input.enabled && !input.configured ? STUDIO_NOT_CONFIGURED : null,
    description: STUDIO_DESCRIPTION,
    note: STUDIO_NOTE,
    webNote: MOBILE_STUDIO_WEB_NOTE,
  };
}

export function toMobileFloorPlan(item: FloorPlanItem) {
  const status = FLOOR_PLAN_STATUS[item.status] ?? FLOOR_PLAN_STATUS.failed;
  const done = item.status === "succeeded" && Boolean(item.outputUrl);
  return {
    id: item.id,
    running: item.status === "running",
    done,
    statusLabel: status.label,
    tone: TONES[status.state] as string,
    error: item.status === "running" || done ? null : (item.error ?? MOBILE_FLOOR_PLAN_FAILED),
    date: moment(item.createdAt),
    mine: item.createdByMe,
    canDelete: item.createdByMe && item.status !== "running",
    outputUrl: done ? item.outputUrl : null,
    sourceUrl: item.sourceUrl,
  };
}

export function mobileFloorPlanShell(input: { enabled: boolean; message: string | null; cost: number; busy: boolean }) {
  return {
    enabled: input.enabled,
    message: input.message,
    description: MOBILE_FLOOR_PLAN_DESCRIPTION,
    hint: MOBILE_FLOOR_PLAN_HINT,
    cost: input.cost,
    button: `Generează planul 3D · ${creditsWord(input.cost)}`,
    busy: input.busy,
    runningNote: MOBILE_FLOOR_PLAN_RUNNING,
    resultNote: FLOOR_PLAN_NOTE,
    deleteQuestion: { ...MOBILE_FLOOR_PLAN_DELETE },
    webNote: MOBILE_FLOOR_PLAN_WEB_NOTE,
  };
}

export type ClipRow = {
  id: string; property_id: string | null; property_title: string; property_reference: string | null; file_name: string; format: string; duration_sec: number | null;
  created_at: string; music_kind: string; music_title: string | null; music_style: string | null; music_artist: string | null; music_license: string | null;
};

/** Rândul din „Clipurile mele”, cu aceleași cuvinte ca pe site. */
export function toMobileClip(clip: ClipRow) {
  const format = VIDEO_FORMATS[clip.format as keyof typeof VIDEO_FORMATS]?.label ?? clip.format;
  const detail = [clip.music_style, clip.music_artist].filter(Boolean).join(" · ");
  return {
    id: clip.id,
    title: `${clip.property_reference ? `${clip.property_reference} · ` : ""}${clip.property_title}`,
    fileName: clip.file_name,
    line: `${moment(clip.created_at)} · ${format} · ${formatDuration(clip.duration_sec)}`,
    propertyId: clip.property_id,
    music: clipMusicLabel(clip),
    musicDetail: detail || null,
    license: clip.music_license || null,
  };
}

export const clipsTotal = (total: number): string => `${total} ${total === 1 ? "clip" : "clipuri"}`;
export const clipsNextPage = (page: number, total: number): number | null => (page * CLIPS_PAGE_SIZE < total ? page + 1 : null);
