/** SuperAdmin → Muzică video → „Generează cu AI”. Cine cheamă a verificat deja că utilizatorul este superadmin; cheia se citește aici și nu pleacă nicăieri. */
import type { AiMusicInput } from "@/lib/video-music-ai";

type ProfileDb = { from: (table: "profiles") => { select: (cols: string) => { eq: (col: string, value: string) => { maybeSingle: () => PromiseLike<{ data: { organization_id: string | null } | null }> } } } };

export async function generateVideoMusicCore(db: ProfileDb, userId: string, data: AiMusicInput & { style: string }) {
    const apiKey = process.env["FAL_KEY"];
    const { data: profile } = await db
      .from("profiles")
      .select("organization_id")
      .eq("id", userId)
      .maybeSingle();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { generateAiMusicTrack, AiMusicError } = await import("@/lib/video-music-ai.server");
    try {
      const track = await generateAiMusicTrack({
      apiKey: apiKey ?? "",
      input: data,
      userId,
      organizationId: profile?.organization_id ?? null,
      db: supabaseAdmin as unknown as Parameters<typeof generateAiMusicTrack>[0]["db"],
      });
      return { ok: true as const, track };
    } catch (error) {
      return { ok: false as const, message: error instanceof AiMusicError ? error.message : "Piesa nu a putut fi generată din cauza unei probleme interne. Încearcă din nou." };
    }
}
