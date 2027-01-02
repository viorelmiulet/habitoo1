import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ArchiveState } from "@/lib/api-schemas/mobile-property-actions";
import { apiDelete, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/archive")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyArchive",
        summary: "Dacă proprietatea se poate arhiva și ce o blochează.",
        input: ID,
        output: ArchiveState,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileArchiveState({ supabase, userId }, input.id),
      }),
      apiPost({
        name: "archiveMobileProperty",
        summary: "Arhivează proprietatea; retragerile de pe portaluri rulează în fundal.",
        input: ID,
        output: z.object({ status: z.string(), message: z.string() }),
        handler: async ({ input, supabase, userId }) => (await actions()).mobileArchiveProperty({ supabase, userId }, input.id, true),
      }),
      apiDelete({
        name: "unarchiveMobileProperty",
        summary: "Readuce proprietatea în circulație, cu statusul dinaintea arhivării.",
        input: ID,
        output: z.object({ status: z.string(), message: z.string() }),
        handler: async ({ input, supabase, userId }) => (await actions()).mobileArchiveProperty({ supabase, userId }, input.id, false),
      }),
    ),
  },
});
