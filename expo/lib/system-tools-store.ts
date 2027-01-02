// SA4 — the store's part for the administrator's system tools: each function is one generated operation, so every
// rule and check stays the CRM's. A track's address passes through here only as the answer of the tap that asked for
// it: nothing in this file keeps or writes what an answer carried. Used only by `lib/store.tsx`.
import { useMemo } from "react";

import { actMobilePlatformSystemTool, getMobilePlatformSystemTool } from "./api.gen";
import type { AnyToolAct, AnyToolView, ToolAsk, ToolRequest } from "./portal-tools";
import { isSampleData } from "./sample-data";
import { sampleSystemTool, sampleSystemToolAct } from "./sample-system-tools";
import { systemAct, systemAsk, systemRequest, systemView } from "./system-tools";

export function useSystemToolsApi() {
  return useMemo(
    () => ({
      fetchSystemTool: async (ask: ToolAsk): Promise<AnyToolView> => (isSampleData() ? sampleSystemTool(ask) : systemView(await getMobilePlatformSystemTool(systemAsk(ask)))),
      /** Sends only what `lib/portal-tools.ts` built: an action with a question travels with its confirmation. */
      actSystemTool: async (request: ToolRequest): Promise<AnyToolAct> => (isSampleData() ? sampleSystemToolAct(request) : systemAct(await actMobilePlatformSystemTool(systemRequest(request)))),
    }),
    [],
  );
}
export type SystemToolsApi = ReturnType<typeof useSystemToolsApi>;
