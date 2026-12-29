// CR6: ștergerea unui contract — textele și regulile de afișare, comune paginilor. Modul pur.
// Drepturile nu sunt aici: le aplică baza de date (`delete_contract`, `restore_contract`, `request_contract_deletion`,
// `withdraw_contract_deletion_request`, `decide_contract_deletion_request`).
import { printedContractNumber } from "./numbering";
import { contractStatusLabels } from "./templates";

export const DELETION_REASON_MIN = 5;
export const DELETION_REASON_MAX = 1000;
export const DELETION_REQUESTED_LABEL = "Ștergere cerută";
export const DELETED_CONTRACT_LABEL = "Contract șters";
export const DELETION_REASON_SHORT = "Scrie motivul ștergerii (minimum 5 caractere).";
export const DELETION_FAILED = "Operația nu a putut fi făcută. Încearcă din nou.";
export const DELETED_LIST_ADMIN_ONLY = "Doar administratorul agenției vede contractele șterse.";
export const DELETED_DOCUMENT_MISSING = "Acest contract nu are un PDF păstrat.";

export type DeletionRequestView = {
  id: string;
  status: "open" | "approved" | "refused" | "withdrawn";
  reason: string;
  requestedById: string;
  requestedByName: string;
  createdAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** Cererea este a celui care privește fișa: el o poate retrage. */
  mine: boolean;
};

export type ContractDeletionInfo = {
  /** Apelantul șterge fără aprobare și răspunde la cereri (administratorul agenției). */
  canDelete: boolean;
  /** Cererea deschisă, dacă există. */
  open: DeletionRequestView | null;
  /** Ultimul răspuns primit de cel care privește fișa la o cerere a lui (refuz), ca să îl vadă. */
  lastAnswer: DeletionRequestView | null;
};

export const reasonAccepted = (reason: string) => {
  const length = reason.trim().length;
  return length >= DELETION_REASON_MIN && length <= DELETION_REASON_MAX;
};

/** Numărul spus în întrebare: cel tipărit, dacă există, altfel cel intern. */
export function contractNumberSaid(contract: { number: string | null; docSeries: string | null; docNumber: number | null }): string {
  if (contract.docNumber != null) return printedContractNumber(contract.docSeries, contract.docNumber);
  return contract.number ? `nr. intern ${contract.number}` : "fără număr";
}

export type DeletionQuestionInput = {
  title: string; number: string | null; docSeries: string | null; docNumber: number | null; status: string;
  partiesSigned: number; partiesTotal: number;
};

/** Întrebarea de siguranță a administratorului: titlul, numărul și starea; la semnături, de câte părți. */
export function deletionQuestion(contract: DeletionQuestionInput): { title: string; lines: string[] } {
  const lines = [
    `Ștergi contractul „${contract.title}”, ${contractNumberSaid(contract)}, în starea „${contractStatusLabels[contract.status] ?? contract.status}”?`,
  ];
  if (contract.partiesSigned > 0) {
    const all = contract.partiesTotal > 0 && contract.partiesSigned >= contract.partiesTotal;
    lines.push(
      all
        ? `Documentul este semnat de toate cele ${contract.partiesTotal} părți.`
        : `Documentul este semnat de ${contract.partiesSigned} din ${contract.partiesTotal} părți.`,
    );
    if (contract.docNumber != null) lines.push("Numărul lui rămâne ocupat și nu va fi refolosit.");
  } else if (contract.docNumber != null) {
    lines.push("Nu a semnat nimeni, deci numărul lui va fi folosit de următorul contract de același tip.");
  }
  lines.push("Contractul dispare din liste și linkurile de semnare nu mai funcționează. Îl poți restaura din „Contracte șterse”.");
  return { title: "Șterge contractul", lines };
}

export const requestStatusLabels: Record<DeletionRequestView["status"], string> = {
  open: "În așteptare", approved: "Aprobată", refused: "Refuzată", withdrawn: "Retrasă",
};

export type DeletedContractRow = {
  id: string;
  title: string;
  kind: string;
  status: string;
  number: string | null;
  docSeries: string | null;
  docNumber: number | null;
  numberReleased: boolean;
  createdAt: string;
  deletedAt: string;
  deletedByName: string | null;
  requestedByName: string | null;
  reason: string | null;
  partiesSigned: number;
  partiesTotal: number;
  clientName: string | null;
  hasDocument: boolean;
};
