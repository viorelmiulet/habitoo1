// MB1 — the store's part for the property record's actions: each function is one generated operation, so every rule
// (rights, reasons, journal, withdrawals from portals) stays the CRM's. Used only by `lib/store.tsx`.
import { useMemo } from "react";

import {
  actMobileOwnerReport,
  addMobilePropertyDocument,
  archiveMobileProperty,
  cloneMobileProperty,
  createMobileCollaboratorLink,
  deleteMobileProperty,
  getMobileOwnerReportLinks,
  getMobileOwnerReports,
  getMobilePropertyActions,
  getMobilePropertyAgents,
  getMobilePropertyArchive,
  getMobilePropertyOffer,
  getMobilePropertyPortalStats,
  listMobilePropertyDocuments,
  openMobilePropertyDocument,
  prepareMobilePropertyOffer,
  reassignMobileProperty,
  removeMobilePropertyDocument,
  revokeMobileCollaboratorLink,
  saveMobileOwnerReportSetting,
  sendMobilePropertyOffer,
  startMobilePropertyDocument,
  unarchiveMobileProperty,
  type ActMobileOwnerReportInput,
  type PrepareMobilePropertyOfferInput,
} from "./api.gen";
import { type PickedPhoto, sendPhoto } from "./photo-pick";
import type { OfferKind, PropertyActions } from "./property-actions";
import { isSampleData } from "./sample-data";
import { sampleOwnerReports, samplePropertyActions, samplePropertyAgents, samplePropertyArchive, samplePropertyDocuments, samplePropertyOffer, samplePropertyStats } from "./sample-property-actions";

const SAMPLE_NOTE = "În modul de exemplu nu se schimbă nimic.";
const sampleDone = { done: true, message: SAMPLE_NOTE };

export function usePropertyActionsApi(refreshProperty: (id: string) => void, forgetProperty: (id: string) => void) {
  return useMemo(
    () => ({
      /** Null when the CRM does not answer it (an older server): the record then shows only what it always could. */
      fetchPropertyActions: async (id: string): Promise<PropertyActions | null> => {
        if (isSampleData()) return samplePropertyActions;
        return getMobilePropertyActions({ id }).catch(() => null);
      },
      fetchPropertyOffer: async (id: string, kind: OfferKind, q?: string) => (isSampleData() ? samplePropertyOffer(kind, q) : getMobilePropertyOffer({ id, kind, ...(q ? { q } : {}) })),
      prepareOffer: async (input: PrepareMobilePropertyOfferInput) =>
        isSampleData() ? { message: input.message, link: "", phone: input.recipient || null, url: null } : prepareMobilePropertyOffer(input),
      /** The answer is the sentence to show: the offer was sent, or the activity was saved. */
      sendOffer: async (input: PrepareMobilePropertyOfferInput) => (isSampleData() ? SAMPLE_NOTE : (await sendMobilePropertyOffer(input)).message),
      createCollaboratorLink: async (id: string) => createMobileCollaboratorLink({ id }),
      revokeCollaboratorLink: async (id: string, code: string) => (await revokeMobileCollaboratorLink({ id, code })).message,

      cloneProperty: async (id: string) => {
        if (isSampleData()) return { id, message: SAMPLE_NOTE };
        const created = await cloneMobileProperty({ id });
        refreshProperty(created.id);
        return { id: created.id, message: created.message };
      },
      fetchPropertyArchive: async (id: string) => (isSampleData() ? samplePropertyArchive : getMobilePropertyArchive({ id })),
      setPropertyArchived: async (id: string, archived: boolean) => {
        if (isSampleData()) return SAMPLE_NOTE;
        const out = archived ? await archiveMobileProperty({ id }) : await unarchiveMobileProperty({ id });
        refreshProperty(id);
        return out.message;
      },
      /** `confirmed` is the agent's answer to the question; the CRM refuses a request without it. */
      deleteProperty: async (id: string, confirmed: boolean) => {
        if (isSampleData()) return SAMPLE_NOTE;
        const out = await deleteMobileProperty({ id, confirmed });
        forgetProperty(id);
        return out.message;
      },
      fetchPropertyAgents: async (id: string) => (isSampleData() ? samplePropertyAgents : getMobilePropertyAgents({ id })),
      reassignProperty: async (id: string, agentId: string) => {
        if (isSampleData()) return { ...sampleDone, warnings: [] as string[] };
        const out = await reassignMobileProperty({ id, agentId });
        if (out.done) refreshProperty(id);
        return out;
      },

      fetchPropertyDocuments: async (id: string) => (isSampleData() ? samplePropertyDocuments : listMobilePropertyDocuments({ id })),
      /** The photograph goes to the address the CRM prepared, then the CRM adds it to the list. */
      addPropertyDocument: async (id: string, photo: PickedPhoto, name: string) => {
        const { path, uploadUrl } = await startMobilePropertyDocument({ id, name });
        await sendPhoto(uploadUrl, photo);
        return addMobilePropertyDocument({ id, path, name });
      },
      /** A temporary address, handed to whoever opens it and kept nowhere. */
      openPropertyDocument: async (id: string, docId: string) => (await openMobilePropertyDocument({ id, docId })).url,
      removePropertyDocument: async (id: string, docId: string) => (isSampleData() ? samplePropertyDocuments : removeMobilePropertyDocument({ id, docId })),

      fetchPropertyStats: async (id: string) => (isSampleData() ? samplePropertyStats : getMobilePropertyPortalStats({ id })),
      fetchOwnerReports: async (id: string) => (isSampleData() ? sampleOwnerReports : getMobileOwnerReports({ id })),
      saveOwnerReportSetting: async (id: string, enabled: boolean) => (isSampleData() ? sampleDone : saveMobileOwnerReportSetting({ id, enabled })),
      fetchOwnerReportLinks: async (reportId: string) => getMobileOwnerReportLinks({ id: reportId }),
      actOwnerReport: async (reportId: string, action: ActMobileOwnerReportInput["action"]) => (isSampleData() ? sampleDone : actMobileOwnerReport({ id: reportId, action })),
    }),
    [refreshProperty, forgetProperty],
  );
}

export type PropertyActionsApi = ReturnType<typeof usePropertyActionsApi>;
