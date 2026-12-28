// LD2 — recuperarea mesajelor Storia blocate: tipurile și textele comune serverului și cardului din SuperAdmin.
// Niciun câmp nu poartă datele clienților.
import { countLabel } from "@/lib/developments/resync-view";

export type StoriaBlockedSummary = {
  count: number;
  persons: number;
  from: string | null;
  to: string | null;
  agencies: { name: string; count: number }[];
};

export type StoriaRecoveryCounts = { created: number; added: number; unmatched: number; duplicates: number; failed: number };

export type StoriaRecoveryBatch =
  | { busy: true }
  | {
      busy: false;
      counts: StoriaRecoveryCounts;
      /** Evenimentele nereușite din acest grup; următorul grup le sare, ca să nu se oprească la ele. */
      failedIds: string[];
      done: boolean;
      /** Câți agenți și administratori au primit rezumatul, la final. */
      announced: number;
    };

export const STORIA_RECOVERY_BATCH = 5;
export const STORIA_RECOVERY_BUSY = "O recuperare este deja în curs. Așteaptă să se termine.";
export const STORIA_RECOVERY_DENIED = "Doar SuperAdmin poate recupera mesajele Storia.";
export const UNKNOWN_AGENCY = "Agenție nerecunoscută";

export const emptyRecoveryCounts = (): StoriaRecoveryCounts => ({ created: 0, added: 0, unmatched: 0, duplicates: 0, failed: 0 });

export function addRecoveryCounts(a: StoriaRecoveryCounts, b: StoriaRecoveryCounts): StoriaRecoveryCounts {
  return {
    created: a.created + b.created,
    added: a.added + b.added,
    unmatched: a.unmatched + b.unmatched,
    duplicates: a.duplicates + b.duplicates,
    failed: a.failed + b.failed,
  };
}

export const recoveryAttempted = (c: StoriaRecoveryCounts) => c.created + c.added + c.unmatched + c.duplicates + c.failed;

const day = (iso: string) =>
  new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));

/** „28.12.2026”, pe ora României. */
export const recoveryDay = day;

export function blockedPeriod(s: Pick<StoriaBlockedSummary, "from" | "to">): string {
  if (!s.from || !s.to) return "—";
  const a = day(s.from);
  const b = day(s.to);
  return a === b ? a : `${a} – ${b}`;
}

/** „94 de mesaje de la 61 de persoane, primite între 14.10.2026 – 28.12.2026.” */
export function blockedSentence(s: StoriaBlockedSummary): string {
  return `${countLabel(s.count, "mesaj", "mesaje")} de la ${countLabel(s.persons, "persoană", "persoane")}, din perioada ${blockedPeriod(s)}.`;
}

export const recoveredTitle = (leads: number) =>
  `Ai ${countLabel(leads, "lead recuperat", "lead-uri recuperate")} din Storia`;

export const recoveryResultRows = (c: StoriaRecoveryCounts): { label: string; value: number }[] => [
  { label: "Lead-uri noi", value: c.created },
  { label: "Mesaje adăugate la lead-uri existente", value: c.added },
  { label: "Nepotrivite", value: c.unmatched },
  { label: "Deja înregistrate", value: c.duplicates },
  { label: "Nereușite", value: c.failed },
];
