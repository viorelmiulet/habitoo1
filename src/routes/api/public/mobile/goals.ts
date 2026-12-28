import { createFileRoute } from "@tanstack/react-router";

import { GoalSaveAsk, Goals, ResultSaved } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/goals")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileGoals",
        summary: "Obiectivele pe care le vede cel care cere, pe luni, cu progresul calculat din datele CRM ca pe site.",
        output: Goals,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileGoals(supabase, userId);
        },
      }),
      apiPost({
        name: "saveMobileGoal",
        summary: "Creează sau modifică un obiectiv; doar administratorul agenției. Aceeași cheie trimisă de două ori nu creează două obiective.",
        input: GoalSaveAsk,
        output: ResultSaved,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-results.server");
          return m.mobileGoalSave(supabase, userId, input);
        },
      }),
    ),
  },
});
