import { createFileRoute } from "@tanstack/react-router";

import { CollaborationOverview } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/collaboration")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileCollaboration",
        summary: "Colaborare: dacă agenția participă și alegerile din filtre (tipuri, agenții, locuri, sortări), ca pe site.",
        output: CollaborationOverview,
        handler: async ({ userId }) => {
          const { mobileCollaboration } = await import("@/lib/mobile-collaboration.server");
          return mobileCollaboration(userId);
        },
      }),
    ),
  },
});
