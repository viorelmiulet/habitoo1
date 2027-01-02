import { createFileRoute } from "@tanstack/react-router";

import { MobileWorkspace, MobileWorkspaceAsk } from "@/lib/api-schemas/mobile";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { readWorkspaceState } from "@/lib/workspace";

/** Refuzul pentru un cont care cere spațiul platformei fără să aibă rolul. */
export const WORKSPACE_REFUSED = "Contul nu are acces la administrarea platformei.";

export const Route = createFileRoute("/api/public/mobile/workspace")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobileWorkspace",
        summary: "Trece sesiunea aplicației între agenția contului și administrarea platformei. Numai contul cu ambele roluri poate trece.",
        input: MobileWorkspaceAsk,
        output: MobileWorkspace,
        handler: async ({ input, supabase }) => {
          // Spațiul ține de sesiunea celui care cere și se hotărăște în baza de date; aici nu se citește niciun rol.
          const { data, error } = await supabase.rpc("workspace_set", { _workspace: input.workspace });
          if (error) throw apiError(409, "Nu am putut schimba spațiul. Încearcă din nou.");
          const state = readWorkspaceState(data);
          if (input.workspace === "platform" && state.workspace !== "platform") throw apiError(403, WORKSPACE_REFUSED);
          return { canSwitchWorkspace: state.dual, workspace: state.workspace };
        },
      }),
    ),
  },
});
