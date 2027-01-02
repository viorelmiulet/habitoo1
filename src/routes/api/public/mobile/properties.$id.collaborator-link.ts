import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { ActionNotice, CollaboratorLink } from "@/lib/api-schemas/mobile-property-actions";
import { apiDelete, apiHandlers, apiPost } from "@/lib/api-route";

const actions = () => import("@/lib/mobile-property-actions.server");
const ID = z.object({ id: z.uuid() });

export const Route = createFileRoute("/api/public/mobile/properties/$id/collaborator-link")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "createMobileCollaboratorLink",
        summary: "Generează linkul neutru al ofertei pentru colaboratori.",
        input: ID,
        output: CollaboratorLink,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileCollaboratorLink({ supabase, userId }, input.id),
      }),
      apiDelete({
        name: "revokeMobileCollaboratorLink",
        summary: "Dezactivează codul linkului neutru.",
        input: z.object({ id: z.uuid(), code: z.string().regex(/^[a-f0-9]{48}$/) }),
        output: ActionNotice,
        handler: async ({ input, supabase, userId }) => (await actions()).mobileCollaboratorLinkRevoke({ supabase, userId }, input.id, input.code),
      }),
    ),
  },
});
