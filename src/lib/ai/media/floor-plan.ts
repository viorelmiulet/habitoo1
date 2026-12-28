/** Floor Planner: plan 3D generat din schița cadastrală. Constante fără secrete; sigure în browser. */
import type { AiFeatureKey } from "@/lib/ai/features/keys";

export const FLOOR_PLAN_KIND = "floor_plan_3d" as const;
export const FLOOR_PLAN_FEATURE = "ai_floor_planner" satisfies AiFeatureKey;
export const FLOOR_PLAN_MAX_BYTES = 10 * 1024 * 1024;
export const FLOOR_PLAN_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type FloorPlanMimeType = (typeof FLOOR_PLAN_MIME_TYPES)[number];
export const FLOOR_PLAN_ASPECT_RATIO = "4:3";
export const FLOOR_PLAN_IMAGE_SIZE = "2K";

export const FLOOR_PLAN_MESSAGES = {
  missing: "Încarcă schița apartamentului înainte de a genera.",
  type: "Schița trebuie să fie o imagine JPG, PNG sau WebP.",
  size: "Schița depășește 10 MB. Încarcă un fișier mai mic.",
  foreign: "Schița nu aparține agenției tale.",
  unreadable: "Schița încărcată nu a putut fi citită. Încarc-o din nou.",
  tooDetailed: "Schița nu a putut fi pregătită pentru generare. Încarc-o la o rezoluție mai mică.",
  interrupted: "Generarea a fost întreruptă. Pornește o generare nouă.",
} as const;

/** Verificarea din browser, înainte de încărcare: tip (JPG, PNG, WebP) și cel mult 10 MB. `null` = fișier acceptat. */
export function floorPlanFileError(file: { type: string; name: string; size: number }): string | null {
  const byName: Record<string, FloorPlanMimeType> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
  const type = file.type || byName[file.name.split(".").pop()?.toLowerCase() ?? ""] || "";
  if (!(FLOOR_PLAN_MIME_TYPES as readonly string[]).includes(type)) return FLOOR_PLAN_MESSAGES.type;
  if (file.size > FLOOR_PLAN_MAX_BYTES) return FLOOR_PLAN_MESSAGES.size;
  if (file.size <= 0) return FLOOR_PLAN_MESSAGES.unreadable;
  return null;
}

/** Tipul real al imaginii, după primii octeți (nu după extensie sau tipul declarat). */
export function sniffFloorPlanMime(head: Uint8Array): FloorPlanMimeType | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "image/png";
  const tag = (from: number) => String.fromCharCode(...head.subarray(from, from + 4));
  if (head.length >= 12 && tag(0) === "RIFF" && tag(8) === "WEBP") return "image/webp";
  return null;
}

export type FloorPlanItem = {
  id: string;
  status: "running" | "succeeded" | "failed";
  model: string;
  error: string | null;
  createdAt: string;
  /** `true` când planul a fost generat de utilizatorul curent (doar el îl poate șterge). */
  createdByMe: boolean;
  /** Link semnat către planul 3D, valabil o oră; `null` cât timp generarea rulează sau a eșuat. */
  outputUrl: string | null;
  /** Link semnat către schița încărcată. */
  sourceUrl: string | null;
};

/** Instrucțiunea fixă trimisă modelului; utilizatorul nu adaugă text. */
export const FLOOR_PLAN_INSTRUCTION = `You are given a scanned cadastral floor plan (a Romanian "releveu") of one apartment. Turn it into a single photorealistic 3D floor plan: a cutaway view of the whole apartment seen from above at roughly a 60-degree angle, ceiling removed, walls shown at full height.

Geometry rules (most important):
- Keep the layout exactly as drawn: the same rooms, the same wall positions, the same proportions between rooms, the same door and window positions, the same balconies.
- Do not add, remove, merge, split, mirror or rotate rooms. If part of the drawing is unclear, keep the simplest shape that matches the lines; never invent a room.
- Keep the orientation of the drawing: what is at the top of the sketch stays at the top of the image.

Reading the sketch:
- Use only the plan drawing as spatial reference. Ignore stamps, signatures, tables, handwriting, title blocks, cadastral numbers and anything outside the plan.
- If rooms are numbered and a legend names them, use the legend only to learn each room's function (cameră/dormitor = bedroom, sufragerie/living = living room, bucătărie = kitchen, baie/grup sanitar = bathroom, hol/vestibul = hallway, debara/cămară = storage, balcon/logie/terasă = balcony).

Look:
- Furnish each room simply according to its function; if the function is unknown, leave the room empty.
- Light wooden floors in rooms, tiles in kitchen and bathroom, white walls, soft daylight, plain white background.
- No text, numbers, labels, dimensions, logos or watermarks anywhere in the image.`;

/** Cuvintele paginii Floor Planner, folosite și de aplicația de telefon. */
export const FLOOR_PLAN_NOTE = "Plan 3D orientativ, generat de AI din schiță. Verifică-l cu schița înainte de a-l folosi.";
export const FLOOR_PLAN_STATUS: Record<FloorPlanItem["status"], { label: string; state: "pending" | "published" | "error" }> = {
  running: { label: "În lucru", state: "pending" },
  succeeded: { label: "Reușit", state: "published" },
  failed: { label: "Eșuat", state: "error" },
};
