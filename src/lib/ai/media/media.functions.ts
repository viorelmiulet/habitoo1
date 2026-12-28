/** Studio AI: authenticated agency rows, private output storage, Gemini and fal. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const AI_MEDIA_BUCKET = "ai-media";

const kindSchema = z.enum(["photo_enhance", "photo_video", "marketing_image"]);

export type AiMediaItem = {
  id: string;
  kind: "photo_enhance" | "photo_video" | "marketing_image";
  prompt: string;
  status: "running" | "succeeded" | "failed";
  model: string;
  error: string | null;
  createdAt: string;
  /** Link semnat, valabil o oră; `null` cât timp generarea rulează. */
  outputUrl: string | null;
  sourceUrl: string | null;
  /** Cel care cere a creat generarea (sau este superadministrator), deci o poate șterge. */
  canDelete: boolean;
};

/** Starea configurării furnizorilor, fără să expună cheile. */
export const getAiMediaStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { studioStatus } = await import("./studio.server");
    return studioStatus(context);
  });

/** Istoricul generărilor agenției (cele mai recente primele). */
export const listAiMedia = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listStudio } = await import("./studio.server");
    return listStudio(context);
  });

/** Pornește o generare și salvează rândul „în lucru”. */
export const startAiMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        kind: kindSchema,
        prompt: z.string().max(2000).default(""),
        /** Calea fișierului sursă încărcat în stocarea agenției. */
        sourcePath: z.string().max(500).nullable().default(null),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { startStudio } = await import("./studio.server");
    return startStudio(context, data);
  });

/** Verifică o generare în lucru și, la succes, copiază fișierul în stocare. */
export const refreshAiMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { refreshStudio } = await import("./studio.server");
    return refreshStudio(context, data.id);
  });

/** Șterge o generare proprie, împreună cu fișierele ei. */
export const deleteAiMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { deleteStudio } = await import("./studio.server");
    return deleteStudio(context, data.id);
  });
