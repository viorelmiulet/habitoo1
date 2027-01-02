// SA2 — the store's part for the administrator's portal tools: each function is one generated operation, so every rule,
// check and journal row stays the CRM's. A new key passes through here only as the answer of the call that made it:
// nothing in this file keeps or writes what an answer carried. Used only by `lib/store.tsx`.
import { useMemo } from "react";

import { actMobilePlatformPortalTool, getMobilePlatformPortalTool, startMobilePlatformPortalLogo } from "./api.gen";
import { type PickedPhoto, sendPhoto } from "./photo-pick";
import type { ToolAct, ToolAsk, ToolRequest, ToolView } from "./portal-tools";
import { isSampleData } from "./sample-data";
import { samplePortalTool, samplePortalToolAct } from "./sample-portal-tools";

export function usePortalToolsApi() {
  return useMemo(
    () => ({
      fetchPortalTool: async (ask: ToolAsk): Promise<ToolView> => (isSampleData() ? samplePortalTool(ask) : getMobilePlatformPortalTool(ask)),
      /** Sends only what `lib/portal-tools.ts` built: an action with a question travels with its confirmation. */
      actPortalTool: async (request: ToolRequest): Promise<ToolAct> => (isSampleData() ? samplePortalToolAct(request) : actMobilePlatformPortalTool(request)),
      /** Sends the picked logo to the portal's folder; the answer is the path the save then names. */
      sendPortalLogo: async (slug: string, photo: PickedPhoto): Promise<string> => {
        if (isSampleData()) return `${slug}/00000000-0000-4000-8000-000000000000.jpg`;
        const { path, uploadUrl } = await startMobilePlatformPortalLogo({ slug });
        await sendPhoto(uploadUrl, photo);
        return path;
      },
    }),
    [],
  );
}
export type PortalToolsApi = ReturnType<typeof usePortalToolsApi>;
