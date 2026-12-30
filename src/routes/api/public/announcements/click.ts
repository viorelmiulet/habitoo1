import { createFileRoute } from "@tanstack/react-router";

// NW4 — butonul din newsletter. Adresa poartă doar codul privat al destinatarului și numărul secțiunii;
// destinația este cea salvată în newsletter. Nu se păstrează adresa IP sau browserul.
async function respond(request: Request): Promise<Response> {
  const { handleAnnouncementClick } = await import("@/lib/announcements/results");
  return handleAnnouncementClick(request, {
    resolve: async (code, index, count) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin.rpc("agency_announcement_click", { _code: code, _count: count, ...(index === null ? {} : { _index: index }) });
      if (error) throw new Error(error.message);
      return typeof data === "string" ? data : null;
    },
  });
}

export const Route = createFileRoute("/api/public/announcements/click")({
  server: {
    handlers: {
      GET: ({ request }) => respond(request),
      HEAD: ({ request }) => respond(request),
    },
  },
});
