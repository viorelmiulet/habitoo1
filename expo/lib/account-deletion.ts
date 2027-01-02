// IP2, DA6 — „Șterge contul”, on iPhone (App Store rule 5.1.1(v)) and, from DA6, on Android (Google Play data deletion). Pure: where the row shows, when the request may be sent
// and what is sent. Every sentence about the consequences, the term and the agency is written by the CRM
// (`getMobileAccountDeletion`); the phone never decides what kind of account this is and never deletes anything itself.

/** What the CRM says about deleting the signed-in account. Structural, so tests need no generated client. */
export type AccountDeletionView = {
  /** `agent` and `sole_admin` can ask; any other word, a newer CRM's included, cannot. */
  state: string;
  refusal: string | null;
  agency: { name: string; label: string; hint: string } | null;
  /** DA6: `google` = the account has no Habitoo password and confirms by signing in with Google again. The CRM decides. */
  confirmWith?: string | undefined;
  google?: { label: string; hint: string; button: string; done: string } | null | undefined;
};

/** `reauthToken`: the proof of a Google sign-in made again for this request; kept in memory only, never stored. */
export type AccountDeletionForm = { password: string; agencyName: string; confirmed: boolean; reauthToken?: string | null };

/** The row stands in Cont on iPhone and, from DA6, on Android. Quick view is neither. */
export function accountDeletionShown(os: string): boolean {
  return os === "ios" || os === "android";
}

/** The account confirms with Google instead of a password. Only when the CRM says so and sent the texts for it. */
export function confirmsWithGoogle(view: AccountDeletionView | null): boolean {
  return view?.confirmWith === "google" && Boolean(view.google);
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
  const proven = confirmsWithGoogle(view) ? Boolean(form.reauthToken) : form.password.length > 0;
  return proven && form.confirmed && agencyTyped(view, form.agencyName);
}

/** What travels. The same `requestId` sent again opens no second request; the password and the proof are never kept anywhere. */
export function accountDeletionRequest(
  requestId: string,
  view: AccountDeletionView,
  form: AccountDeletionForm,
): { requestId: string; password?: string; reauthToken?: string; agencyName?: string; confirmed: true } {
  const proof = confirmsWithGoogle(view) ? { reauthToken: form.reauthToken ?? "" } : { password: form.password };
  return { requestId, ...proof, ...(view.agency ? { agencyName: form.agencyName.trim() } : {}), confirmed: true };
}
