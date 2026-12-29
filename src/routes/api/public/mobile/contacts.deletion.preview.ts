import { createFileRoute } from "@tanstack/react-router";

import { ContactDeletionIds, ContactDeletionPreview } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { mobileContactDeletionPreview } from "@/lib/mobile-contact-delete.server";

export const Route = createFileRoute("/api/public/mobile/contacts/deletion/preview")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "previewMobileContactDeletion",
        summary: "Ce este legat de contactele alese și care nu se pot șterge, înainte de ștergere; numai administratorul agenției.",
        input: ContactDeletionIds,
        output: ContactDeletionPreview,
        handler: async ({ input, supabase }) => mobileContactDeletionPreview(supabase, input.ids),
      }),
    ),
  },
});
