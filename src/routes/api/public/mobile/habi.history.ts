import { createFileRoute } from "@tanstack/react-router";

import { HabiHistory } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/habi/history")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileHabiHistory",
        summary: "Conversațiile agentului cu Habi și propunerile care încă îi așteaptă aprobarea.",
        output: HabiHistory,
        handler: async ({ userId }) => {
          const { loadMobileHabiHistory } = await import("@/lib/mobile-habi.server");
          return loadMobileHabiHistory(userId);
        },
      }),
    ),
  },
});
