/**
 * Funcția server pentru „Generează cu AI” din SuperAdmin → Muzică video.
 * Doar SuperAdmin; cheia FAL_KEY se citește în handler și nu ajunge în browser.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MUSIC_AI_MAX_SECONDS, MUSIC_AI_MIN_SECONDS } from "@/lib/video-music-ai";
import { MUSIC_STYLES } from "@/lib/video-music";

type AuthContext = {
  supabase: {
    rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
    from: (table: "profiles") => {
      select: (cols: string) => { eq: (col: string, value: string) => { maybeSingle: () => PromiseLike<{ data: { organization_id: string | null } | null }> } };
    };
  };
  userId: string;
};

async function assertSuperadmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) throw new Error("Acces refuzat.");
  return context.userId;
}

export const generateVideoMusicSchema = z.object({
  title: z.string().max(120),
  style: z.enum(MUSIC_STYLES),
  description: z.string().max(300).optional(),
  durationSec: z.number().int().min(MUSIC_AI_MIN_SECONDS).max(MUSIC_AI_MAX_SECONDS),
});

export const generateVideoMusic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => generateVideoMusicSchema.parse(data))
  .handler(async ({ data, context }) => {
    const userId = await assertSuperadmin(context as unknown as AuthContext);
    const { generateVideoMusicCore } = await import("@/lib/video-music-ai-admin.server");
    return generateVideoMusicCore((context as unknown as AuthContext).supabase, userId, data);
  });
