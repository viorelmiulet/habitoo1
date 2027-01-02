// MB3 — the store's part for portals: each function is one generated operation, so activation, scheduling, the group
// queue and the republication stay the CRM's. Used only by `lib/store.tsx`.
import { useMemo } from "react";

import {
  cancelMobilePortalSchedule,
  getMobileAgencyPortal,
  getMobilePortalBulkActivity,
  getMobilePortalBulkState,
  getMobileRepublish,
  listMobileAgencyPortals,
  scheduleMobilePortalPublish,
  sendMobilePropertyPortal,
  setMobileAgencyPortal,
  setMobileStoriaAutoRenew,
  startMobilePortalBulk,
  startMobileRepublish,
  stopMobileRepublish,
  type SetMobileAgencyPortalInput,
  type StartMobilePortalBulkInput,
} from "./api.gen";
import { isSampleData } from "./sample-data";
import { SAMPLE_NOTE, sampleBulkActivity, sampleBulkState, samplePortalDetail, samplePortalList, sampleRepublish } from "./sample-portal-hub";

const sampleDone = { done: true, message: SAMPLE_NOTE };
let sampleRunning = false;

export function usePortalHubApi() {
  return useMemo(
    () => ({
      fetchAgencyPortals: async () => (isSampleData() ? samplePortalList() : listMobileAgencyPortals()),
      fetchAgencyPortal: async (id: string) => (isSampleData() ? samplePortalDetail(id) : getMobileAgencyPortal({ id })),
      /** Sends only what `hubRequest` built from the button the agent pressed. */
      actAgencyPortal: async (input: SetMobileAgencyPortalInput) => (isSampleData() ? { message: SAMPLE_NOTE, portal: samplePortalDetail(input.id) } : setMobileAgencyPortal(input)),

      schedulePortal: async (id: string, portalId: string, at: { date: string; time: string }) => (isSampleData() ? sampleDone : scheduleMobilePortalPublish({ id, portalId, ...at })),
      cancelPortalSchedule: async (id: string, portalId: string) => (isSampleData() ? sampleDone : cancelMobilePortalSchedule({ id, portalId })),
      sendPortal: async (id: string, portalId: string, action: "publish_now" | "resend") => (isSampleData() ? sampleDone : sendMobilePropertyPortal({ id, portalId, action })),
      setStoriaRenew: async (id: string, override: boolean | null) =>
        isSampleData() ? { message: SAMPLE_NOTE, storiaRenew: { label: "Prelungire automată", value: override ?? false, note: "Implicit: setarea agenției (dezactivată)", reset: override === null ? null : "Revino la setarea agenției" } } : setMobileStoriaAutoRenew({ id, override }),

      fetchBulkState: async (propertyIds: string[], enabled: boolean) => (isSampleData() ? sampleBulkState(propertyIds.length, enabled) : getMobilePortalBulkState({ propertyIds, enabled })),
      /** Sends only what `bulkRequest` built from „Aplică”. */
      startBulk: async (input: StartMobilePortalBulkInput) => {
        if (isSampleData()) return { started: true, message: input.enabled ? "Publicarea a pornit în fundal." : "Retragerea a pornit în fundal.", jobIds: ["lot-exemplu"] };
        return startMobilePortalBulk(input);
      },
      fetchBulkActivity: async (ask: { jobIds: string[]; since?: string | null; enabled?: boolean; round?: number }) => {
        if (isSampleData()) return sampleBulkActivity(ask.enabled !== false, (ask.round ?? 0) > 1);
        return getMobilePortalBulkActivity({ ...(ask.jobIds.length ? { jobIds: ask.jobIds } : {}), ...(ask.since ? { since: ask.since } : {}) });
      },

      fetchRepublish: async (scope: "mine" | "all", batchId?: string | null) => (isSampleData() ? sampleRepublish(scope, sampleRunning) : getMobileRepublish({ scope, ...(batchId ? { batchId } : {}) })),
      startRepublish: async (input: { scope: "mine" | "all"; confirmed: true }) => {
        if (isSampleData()) {
          sampleRunning = true;
          return { batchId: "lot-exemplu", message: "Republicarea a pornit în fundal" };
        }
        return startMobileRepublish(input);
      },
      stopRepublish: async (batchId: string) => (isSampleData() ? { message: SAMPLE_NOTE } : stopMobileRepublish({ batchId })),
    }),
    [],
  );
}

export type PortalHubApi = ReturnType<typeof usePortalHubApi>;
