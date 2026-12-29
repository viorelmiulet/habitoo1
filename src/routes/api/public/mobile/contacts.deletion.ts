import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ContactDeletionIds, ContactDeletionResult } from "@/lib/api-schemas/mobile";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { mobileDeleteContacts } from "@/lib/mobile-contact-delete.server";

export const Route = createFileRoute("/api/public/mobile/contacts/deletion")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "deleteMobileContacts",
        summary: "Șterge definitiv contactele alese; numai administratorul agenției. Cele din contracte nefinalizate sunt sărite.",
        input: ContactDeletionIds.extend({ confirmCount: z.number().int().min(1).max(500).optional() }),
        output: ContactDeletionResult,
        handler: async ({ input, supabase }) => mobileDeleteContacts(supabase, input.ids, input.confirmCount),
      }),
    ),
  },
});
