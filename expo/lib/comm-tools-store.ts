// SA3 — the store's part for the administrator's communication tools: each function is one generated operation, so
// every rule, check and sending stays the CRM's. An attachment's address passes through here only as the answer of
// the tap that asked for it: nothing in this file keeps or writes what an answer carried. Used only by `lib/store.tsx`.
import { useMemo } from "react";

import { actMobilePlatformCommTool, getMobilePlatformCommTool } from "./api.gen";
import { commAct, commAsk, commRequest, commView } from "./comm-tools";
import type { AnyToolAct, AnyToolView, ToolAsk, ToolRequest } from "./portal-tools";
import { sampleCommTool, sampleCommToolAct } from "./sample-comm-tools";
import { isSampleData } from "./sample-data";

export function useCommToolsApi() {
  return useMemo(
    () => ({
      fetchCommTool: async (ask: ToolAsk): Promise<AnyToolView> => (isSampleData() ? sampleCommTool(ask) : commView(await getMobilePlatformCommTool(commAsk(ask)))),
      /** Sends only what `lib/portal-tools.ts` built: an action with a question travels with its confirmation and, for a sending, with the number of recipients the administrator saw. */
      actCommTool: async (request: ToolRequest): Promise<AnyToolAct> => (isSampleData() ? sampleCommToolAct(request) : commAct(await actMobilePlatformCommTool(commRequest(request)))),
    }),
    [],
  );
}
export type CommToolsApi = ReturnType<typeof useCommToolsApi>;
