import { createFileRoute } from "@tanstack/react-router";
import { ANNOUNCEMENT_MEDIA_BUCKET, announcementMediaMime, isAnnouncementImageMime } from "@/lib/announcements/media";

// NL2 — imaginile și materialele comunicărilor Habitoo. Bucketul e privat; fișierul se obține doar cu
// calea lui exactă, greu de ghicit. Nu există listare și nu se citește nimic altceva.
export const Route = createFileRoute("/api/public/announcements/media/$")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const path = params._splat ?? "";
        const mime = announcementMediaMime(path);
        if (!mime) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data } = await supabaseAdmin.storage.from(ANNOUNCEMENT_MEDIA_BUCKET).createSignedUrl(path, 60);
        const file = data?.signedUrl ? await fetch(data.signedUrl) : null;
        if (!file?.ok || !file.body) return new Response("Not found", { status: 404 });
        const download = new URL(request.url).searchParams.has("download") || !isAnnouncementImageMime(mime);
        // Numele din cale e deja redus la litere, cifre, punct și cratimă.
        const fileName = path.slice(path.indexOf("/") + 34);
        const headers: Record<string, string> = {
          "Content-Type": mime,
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`,
        };
        const length = file.headers.get("content-length");
        if (length) headers["Content-Length"] = length;
        return new Response(file.body, { headers });
      },
    },
  },
});
