import type { CreateMobileTicketInput } from "./api.gen";

/**
 * IP1 — „Șterge contul”: the App Store asks that an account can be asked to be deleted from inside the app.
 * Accounts are deleted only by the Habitoo team (the CRM's deletion job withdraws the listings and moves the
 * agency's data first), so the phone sends the request as a ticket in „Cont și acces” and the agent follows it
 * in „Tichetele mele”. The row stands in Cont on iPhone only: the Android app is not changed by this.
 */
export function accountDeletionShown(os: string): boolean {
  return os === "ios";
}

export const ACCOUNT_DELETION = {
  row: "Șterge contul",
  title: "Șterge contul",
  intro: "De aici ceri ștergerea contului tău Habitoo. Cererea ajunge la echipa Habitoo, care o confirmă în „Tichetele mele”.",
  points: [
    "După ștergere nu mai poți intra în Habitoo cu acest cont, nici în aplicație, nici pe site.",
    "Ștergerea nu poate fi anulată.",
    "Anunțurile, clienții și contractele pe care le ai în grijă aparțin agenției; echipa Habitoo stabilește cu agenția ta ce se întâmplă cu ele înainte de ștergere.",
  ],
  ask: "Cere ștergerea contului",
  question: "Trimiți cererea de ștergere a contului?",
  confirm: "Da, trimite cererea",
  cancel: "Renunță",
  sending: "Se trimite cererea…",
  failed: "Cererea nu a putut fi trimisă. Încearcă din nou.",
  doneTitle: "Cererea a fost trimisă",
  done: "Echipa Habitoo îți răspunde în „Tichetele mele”. Până atunci contul rămâne activ.",
  see: "Vezi cererea",
} as const;

export const ACCOUNT_DELETION_SUBJECT = "Cerere de ștergere a contului";
export const ACCOUNT_DELETION_BODY = "Cer ștergerea contului meu Habitoo. Cererea a fost trimisă din aplicația de telefon, din Cont → „Șterge contul”.";

/** The ticket the request travels as. The same `requestId` sent again opens no second ticket. */
export function accountDeletionTicket(requestId: string): CreateMobileTicketInput {
  return { requestId, subject: ACCOUNT_DELETION_SUBJECT, body: ACCOUNT_DELETION_BODY, category: "account_access" };
}
