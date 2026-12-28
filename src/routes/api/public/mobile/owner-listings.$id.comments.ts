import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { OWNER_COMMENT_MAX, OwnerListingComment } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/owner-listings/$id/comments")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileOwnerListingComments",
        summary: "Comentariile unui anunț de la particulari, vizibile agenților din orice agenție, de la cel mai vechi.",
        input: z.object({ id: z.uuid() }),
        output: z.object({ comments: z.array(OwnerListingComment) }),
        handler: async ({ input, supabase, userId }) => {
          const { mobileOwnerComments } = await import("@/lib/mobile-owner-listings.server");
          return mobileOwnerComments(supabase, userId, input.id);
        },
      }),
      apiPost({
        name: "addMobileOwnerListingComment",
        summary: "Adaugă un comentariu la un anunț de la particulari; numele și agenția autorului vin din profilul lui.",
        input: z.object({ id: z.uuid(), body: z.string().trim().min(1).max(OWNER_COMMENT_MAX) }),
        output: OwnerListingComment,
        handler: async ({ input, supabase, userId }) => {
          const { mobileOwnerAddComment } = await import("@/lib/mobile-owner-listings.server");
          return mobileOwnerAddComment(supabase, userId, input.id, input.body);
        },
      }),
    ),
  },
});
