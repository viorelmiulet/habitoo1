/**
 * CT1: ștergerea contactelor — textele, numărătorile și regulile ferestrei de confirmare, la fel pe site și în
 * operațiile pentru telefon. Modul pur: drepturile și ștergerea sunt în baza de date (`delete_contacts`).
 */
import { countLabel } from "@/lib/developments/resync-view";

/** Peste acest număr de contacte se cere scrierea numărului lor. */
export const CONTACT_DELETE_TYPED_ABOVE = 10;
export const CONTACT_DELETE_MAX = 500;

export const CONTACT_DELETE_ADMIN_ONLY = "Doar administratorul agenției poate șterge contacte.";
export const CONTACT_DELETED_TITLE = "Contactul a fost șters";
export const CONTACT_DELETE_FINAL = "Ștergerea este definitivă: contactul și datele lui de identitate nu mai pot fi recuperate.";
export const CONTACT_DELETE_KEEPS =
  "Lead-urile, proprietățile, cererile, contractele și activitățile rămân în agenție, fără legătura cu contactul.";

export type BlockingContract = { id: string; title: string; status: string };
export type ContactDeleteLinks = {
  contactId: string; leads: number; properties: number; requests: number; contracts: number; activities: number;
  /** Contractul în ciornă sau trimis la semnat, nefinalizat, care oprește ștergerea. */
  blocking: BlockingContract | null;
};
export type ContactDeleteSkipped = { id: string; contract: BlockingContract };
export type ContactDeleteResult = { deleted: string[]; skipped: ContactDeleteSkipped[]; missing: number };

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown) => (typeof value === "string" ? value : "");
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0);

/** Rândurile întoarse de `contact_delete_preview`. */
export function parseDeleteLinks(rows: unknown): ContactDeleteLinks[] {
  return (Array.isArray(rows) ? rows : []).map((raw) => {
    const row = record(raw);
    const blockingId = text(row["blocking_contract_id"]);
    return {
      contactId: text(row["contact_id"]), leads: count(row["leads"]), properties: count(row["properties"]), requests: count(row["requests"]),
      contracts: count(row["contracts"]), activities: count(row["activities"]),
      blocking: blockingId ? { id: blockingId, title: text(row["blocking_contract_title"]), status: text(row["blocking_contract_status"]) } : null,
    };
  }).filter((row) => row.contactId !== "");
}

/** Răspunsul lui `delete_contacts`. */
export function parseDeleteResult(data: unknown): ContactDeleteResult {
  const raw = record(data);
  return {
    deleted: (Array.isArray(raw["deleted"]) ? raw["deleted"] : []).filter((id): id is string => typeof id === "string"),
    skipped: (Array.isArray(raw["skipped"]) ? raw["skipped"] : []).map((item) => {
      const row = record(item);
      return { id: text(row["id"]), contract: { id: text(row["contractId"]), title: text(row["contractTitle"]), status: text(row["contractStatus"]) } };
    }).filter((row) => row.id !== ""),
    missing: count(raw["missing"]),
  };
}

export type ContactDeleteTotals = { contacts: number; blocked: number; leads: number; properties: number; requests: number; contracts: number; activities: number };

export function deleteTotals(rows: ContactDeleteLinks[]): ContactDeleteTotals {
  const totals: ContactDeleteTotals = { contacts: rows.length, blocked: 0, leads: 0, properties: 0, requests: 0, contracts: 0, activities: 0 };
  for (const row of rows) {
    if (row.blocking) totals.blocked += 1;
    totals.leads += row.leads; totals.properties += row.properties; totals.requests += row.requests;
    totals.contracts += row.contracts; totals.activities += row.activities;
  }
  return totals;
}

/** Cele cinci numărători arătate în fereastră, mereu toate, și când sunt zero. */
export function linkLines(totals: ContactDeleteTotals): { label: string; value: number; text: string }[] {
  return [
    { label: "Lead-uri", value: totals.leads, text: countLabel(totals.leads, "lead", "lead-uri") },
    { label: "Proprietăți (ca proprietar)", value: totals.properties, text: countLabel(totals.properties, "proprietate", "proprietăți") },
    { label: "Cereri", value: totals.requests, text: countLabel(totals.requests, "cerere", "cereri") },
    { label: "Contracte", value: totals.contracts, text: countLabel(totals.contracts, "contract", "contracte") },
    { label: "Activități", value: totals.activities, text: countLabel(totals.activities, "activitate", "activități") },
  ];
}

const contractState = (status: string) => (status === "draft" ? "în ciornă" : "trimis la semnat");

/** Motivul pentru care un contact nu se șterge, cu contractul numit. */
export function blockedReason(contract: BlockingContract): string {
  const title = contract.title.trim() || "fără titlu";
  return `Contactul este parte în contractul „${title}”, ${contractState(contract.status)} și nefinalizat. Finalizează sau anulează contractul, apoi șterge contactul.`;
}

export const needsTypedCount = (contacts: number) => contacts > CONTACT_DELETE_TYPED_ABOVE;
/** Numărul scris de administrator este exact numărul contactelor alese. */
export const typedCountMatches = (typed: string, contacts: number) => /^\d+$/.test(typed.trim()) && Number(typed.trim()) === contacts;
export const typedCountPrompt = (contacts: number) => `Scrie numărul contactelor alese (${contacts}) ca să confirmi ștergerea.`;

/** Ce i se spune administratorului după ștergere. */
export function deleteOutcome(result: ContactDeleteResult, asked: number): { tone: "success" | "info" | "error"; message: string } {
  const deleted = result.deleted.length;
  const skipped = result.skipped.length;
  const first = result.skipped[0];
  if (deleted === 0 && first && asked === 1) return { tone: "error", message: blockedReason(first.contract) };
  if (deleted === 0 && skipped > 0) return { tone: "error", message: `Niciun contact nu a fost șters: ${skipped === 1 ? "contactul ales este parte" : "contactele alese sunt părți"} în contracte nefinalizate.` };
  if (deleted === 0) return { tone: "error", message: asked === 1 ? "Contactul nu a fost găsit. Este posibil să fi fost deja șters." : "Niciun contact nu a fost găsit. Este posibil să fi fost deja șterse." };
  const done = deleted === 1 ? (asked === 1 ? "Contactul a fost șters." : "A fost șters 1 contact.") : `Au fost șterse ${countLabel(deleted, "contact", "contacte")}.`;
  if (skipped === 0) return { tone: "success", message: done };
  const kept = skipped === 1 ? "1 contact a fost sărit: este parte într-un contract nefinalizat." : `${countLabel(skipped, "contact", "contacte")} au fost sărite: sunt părți în contracte nefinalizate.`;
  return { tone: "info", message: `${done} ${kept}` };
}
