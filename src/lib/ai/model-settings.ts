/**
 * SuperAdmin → Funcții AI → „Modele AI”: forma setărilor și regulile de intrare, fără importuri de server.
 * Pagina de pe site și aplicația de telefon trec prin aceleași scheme.
 */
import { z } from "zod";
import { AI_MODEL_NAME_PATTERN, type AiModelSlot, type AiTextProvider, type MuseHealthView } from "./providers/models";
import { AI_MEDIA_MODEL_NAME_PATTERN, type AiMediaModelSlot } from "./media/models";
import type { GeminiQuotaRefusal } from "./media/gemini-quota";

export type AiModelSettingsView = {
  saved: Record<AiModelSlot | AiMediaModelSlot, string>;
  defaults: Record<AiModelSlot | AiMediaModelSlot, string>;
  falConfigured: boolean;
  geminiConfigured: boolean;
  mistralConfigured: boolean;
  /** MU1 — furnizorul de text și starea lui Muse; cheia nu se întoarce niciodată, doar dacă există. */
  text: { provider: AiTextProvider; museModel: string; museDefault: string; museModels: readonly string[]; museConfigured: boolean; museTestedModel: string | null; museTestedAt: string | null;
    /** MU3 — refuzurile la rând de la Meta și pauza în curs; null când nu există. */
    museHealth: MuseHealthView | null };
  /** Ultimul refuz de cotă Gemini din ultimele 7 zile, pentru modelul fiecărui slot de imagini. */
  quotaRefusals: Partial<Record<"image" | "floor_plan", GeminiQuotaRefusal>>;
};

const modelField = z
  .string()
  .trim()
  .max(100)
  .refine((v) => v === "" || AI_MODEL_NAME_PATTERN.test(v), "Numele modelului nu este valid.");

const mediaField = z
  .string()
  .trim()
  .max(150)
  .refine((v) => v === "" || (AI_MEDIA_MODEL_NAME_PATTERN.test(v) && !v.includes("..")), "Numele modelului nu este valid.");

export const aiModelSaveSchema = z.object({
  fast: modelField, standard: modelField, fallback: modelField, image: mediaField, video: mediaField, voice: mediaField, floor_plan: mediaField,
  // MU1 — lipsă = neschimbat.
  textProvider: z.enum(["gemini", "muse"]).optional(),
  museModel: modelField.optional(),
});

export type AiModelSave = z.infer<typeof aiModelSaveSchema>;

export const aiModelTestSchema = z.union([
  z.object({ slot: z.literal("muse"), model: modelField }),
  z.object({ slot: z.enum(["fast", "standard", "fallback"]), model: modelField }),
  z.object({ slot: z.enum(["image", "video", "voice", "floor_plan"]), model: mediaField }),
]);

export type AiModelTest = z.infer<typeof aiModelTestSchema>;
