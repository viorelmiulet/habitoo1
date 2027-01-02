// SA1 — the store's part for the administrator's full agency and user cards, deletions, „Stare agenții”, „Jurnal
// audit”, „Elemente șterse” and „Date de test”: each function is one generated operation, so every rule, check and audit
// row stays the CRM's. Used only by `lib/store.tsx`.
import { useMemo } from "react";

import {
  actMobilePlatformAgency,
  actMobilePlatformQa,
  actMobilePlatformUser,
  getMobilePlatformAgencyCard,
  getMobilePlatformDeletion,
  getMobilePlatformDeletionJob,
  getMobilePlatformQa,
  getMobilePlatformUser,
  listMobilePlatformAgencyStates,
  listMobilePlatformAudit,
  listMobilePlatformDeleted,
  restoreMobilePlatformDeleted,
  startMobilePlatformDeletion,
} from "./api.gen";
import type { Page } from "./platform-admin";
import type { AgencyActRequest, AgencyStateRow, AgencyStates, AuditPeriod, AuditRow, DeletedKind, DeletedRestoreRequest, DeletedRow, DeletionRequest, QaRequest, UserActRequest } from "./platform-control";
import { isSampleData } from "./sample-data";
import {
  samplePlatformAgencyAct,
  samplePlatformAgencyCard,
  samplePlatformAgencyStates,
  samplePlatformAudit,
  samplePlatformDeleted,
  samplePlatformDeletedRestore,
  samplePlatformDeletion,
  samplePlatformDeletionJob,
  samplePlatformDeletionStart,
  samplePlatformQa,
  samplePlatformQaAct,
  samplePlatformUser,
  samplePlatformUserAct,
} from "./sample-platform-control";

export function usePlatformControlApi() {
  return useMemo(
    () => ({
      fetchPlatformAgencyCard: async (id: string) => (isSampleData() ? samplePlatformAgencyCard(id) : getMobilePlatformAgencyCard({ id })),
      /** Sends only what `lib/platform-control.ts` built after the question was confirmed. */
      actPlatformAgency: async (input: AgencyActRequest) => (isSampleData() ? samplePlatformAgencyAct(input) : actMobilePlatformAgency(input)),
      fetchPlatformUser: async (id: string) => (isSampleData() ? samplePlatformUser(id) : getMobilePlatformUser({ id })),
      actPlatformUser: async (input: UserActRequest) => (isSampleData() ? samplePlatformUserAct(input) : actMobilePlatformUser(input)),

      fetchPlatformDeletion: async (kind: "user" | "organization", id: string) => (isSampleData() ? samplePlatformDeletion(kind, id) : getMobilePlatformDeletion({ kind, id })),
      startPlatformDeletion: async (input: DeletionRequest) => (isSampleData() ? samplePlatformDeletionStart() : startMobilePlatformDeletion(input)),
      fetchPlatformDeletionJob: async (id: string) => (isSampleData() ? samplePlatformDeletionJob(id) : getMobilePlatformDeletionJob({ id })),

      fetchPlatformAgencyStates: async (ask: { search: string; offset: number }): Promise<Page<AgencyStateRow> & Pick<AgencyStates, "totals" | "historyEmpty">> => {
        if (isSampleData()) return samplePlatformAgencyStates(ask);
        const answer = await listMobilePlatformAgencyStates({ offset: ask.offset, ...(ask.search ? { search: ask.search } : {}) });
        return { rows: answer.rows, next: answer.next, empty: answer.empty, totals: answer.totals, historyEmpty: answer.historyEmpty };
      },
      fetchPlatformAudit: async (ask: { search: string; period: AuditPeriod; agencyId?: string | null; offset: number }): Promise<Page<AuditRow> & { agency: string | null }> => {
        if (isSampleData()) return samplePlatformAudit({ search: ask.search, period: ask.period, offset: ask.offset, ...(ask.agencyId ? { agencyId: ask.agencyId } : {}) });
        const answer = await listMobilePlatformAudit({ period: ask.period, offset: ask.offset, ...(ask.search ? { search: ask.search } : {}), ...(ask.agencyId ? { agencyId: ask.agencyId } : {}) });
        return { rows: answer.rows, next: answer.next, empty: answer.empty, agency: answer.agency };
      },
      fetchPlatformDeleted: async (ask: { kind: DeletedKind; search: string; offset: number }): Promise<Page<DeletedRow> & { searchLabel: string; note: string }> => {
        if (isSampleData()) return samplePlatformDeleted(ask);
        const answer = await listMobilePlatformDeleted({ kind: ask.kind, offset: ask.offset, ...(ask.search ? { search: ask.search } : {}) });
        return { rows: answer.rows, next: answer.next, empty: answer.empty, searchLabel: answer.searchLabel, note: answer.note };
      },
      restorePlatformDeleted: async (input: DeletedRestoreRequest) => (isSampleData() ? samplePlatformDeletedRestore(input.kind, input.id) : restoreMobilePlatformDeleted(input)),

      fetchPlatformQa: async () => (isSampleData() ? samplePlatformQa() : getMobilePlatformQa()),
      actPlatformQa: async (input: QaRequest) => (isSampleData() ? samplePlatformQaAct(input) : actMobilePlatformQa(input)),
    }),
    [],
  );
}

export type PlatformControlApi = ReturnType<typeof usePlatformControlApi>;
