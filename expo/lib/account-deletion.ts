// IP2 — „Șterge contul”, on iPhone (App Store rule 5.1.1(v)). Pure: where the row shows, when the request may be sent
// and what is sent. Every sentence about the consequences, the term and the agency is written by the CRM
// (`getMobileAccountDeletion`); the phone never decides what kind of account this is and never deletes anything itself.

/** What the CRM says about deleting the signed-in account. Structural, so tests need no generated client. */
export type AccountDeletionView = {
  /** `agent` and `sole_admin` can ask; any other word, a newer CRM's included, cannot. */
  state: string;
  refusal: string | null;
  agency: { name: string; label: string; hint: string } | null;
};

export type AccountDeletionForm = { password: string; agencyName: string; confirmed: boolean };

/** The row stands in Cont on iPhone only: the Android app is not changed by this. */
export function accountDeletionShown(os: string): boolean {
  return os === "ios";
}

export const ACCOUNT_DELETION = {
  row: "Șterge contul",
  title: "Șterge contul",
  loadFailed: "Nu am putut citi datele contului. Încearcă din nou.",
  failed: "Cererea nu a putut fi trimisă. Încearcă din nou.",
  sending: "Se închide contul…",
  leave: "Am înțeles",
  keptTitle: "Ce se păstrează",
  deadlineLabel: "Termen",
} as const;

const plain = (value: string) => value.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase("ro");

/** The agency's name was typed as it is written, whatever the capitals and extra spaces. The CRM checks it again. */
export function agencyTyped(view: AccountDeletionView, typed: string): boolean {
  return !view.agency || (plain(view.agency.name).length > 0 && plain(typed) === plain(view.agency.name));
}

/** The button works only when the account can be deleted from here, the password is written and each confirmation given. */
export function canRequestDeletion(view: AccountDeletionView | null, form: AccountDeletionForm): boolean {
  if (!view || view.refusal || (view.state !== "agent" && view.state !== "sole_admin")) return false;
  return form.password.length > 0 && form.confirmed && agencyTyped(view, form.agencyName);
}

/** What travels. The same `requestId` sent again opens no second request; the password is never kept anywhere. */
export function accountDeletionRequest(requestId: string, view: AccountDeletionView, form: AccountDeletionForm): { requestId: string; password: string; agencyName?: string; confirmed: true } {
  return { requestId, password: form.password, ...(view.agency ? { agencyName: form.agencyName.trim() } : {}), confirmed: true };
}
