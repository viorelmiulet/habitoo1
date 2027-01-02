import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyDocuments } from "@/lib/api-schemas/mobile-property-actions";
import { apiDelete, apiGet, apiHandlers } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/documents/$docId")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "openMobilePropertyDocument",
        summary: "Adresa temporară a unui document, pentru deschidere.",
        input: z.object({ id: z.uuid(), docId: z.uuid() }),
        output: z.object({ url: z.string(), name: z.string() }),
        handler: async ({ input, supabase, userId }) => (await actions()).mobileOpenDocument({ supabase, userId }, input.id, input.docId),
      }),
      apiDelete({
        name: "removeMobilePropertyDocument",
        summary: "Șterge definitiv un document al proprietății.",
        input: z.object({ id: z.uuid(), docId: z.uuid() }),
        output: PropertyDocuments,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileRemoveDocument({ supabase, userId }, input.id, input.docId),
      }),
    ),
  },
});
