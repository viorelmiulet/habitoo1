import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyDocuments } from "@/lib/api-schemas/mobile-property-actions";
import { apiGet, apiHandlers, apiPost, apiPut } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/documents")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePropertyDocuments",
        summary: "Documentele proprietății, cele mai noi primele.",
        input: ID,
        output: PropertyDocuments,
        handler: async ({ input, supabase, userId }) => (await actions()).mobilePropertyDocuments({ supabase, userId }, input.id),
      }),
      apiPost({
        name: "startMobilePropertyDocument",
        summary: "Pregătește încărcarea unui document: întoarce adresa la care telefonul trimite fișierul.",
        input: z.object({ id: z.uuid(), name: z.string().trim().min(1).max(200) }),
        output: z.object({ path: z.string(), uploadUrl: z.string() }),
        handler: async ({ input, supabase, userId }) => (await actions()).mobileStartDocument({ supabase, userId }, input.id, input.name),
      }),
      apiPut({
        name: "addMobilePropertyDocument",
        summary: "Adaugă în listă documentul deja încărcat.",
        input: z.object({ id: z.uuid(), path: z.string().min(1).max(500), name: z.string().trim().min(1).max(200) }),
        output: PropertyDocuments,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileAddDocument({ supabase, userId }, input),
      }),
    ),
  },
});
