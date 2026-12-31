/**
 * IP4 — agenția demonstrativă pentru verificarea din magazinele de aplicații (`organizations.review_demo`).
 * Regulă pură: ce este oprit și ce propoziție primește omul. Aceleași propoziții le scrie și baza de date
 * (`public.review_demo_message`), iar un test le compară.
 */
export const REVIEW_DEMO_MESSAGES = {
  publish: "Aceasta este o agenție demonstrativă. Publicarea, programarea și promovarea pe portaluri sunt oprite, iar anunțurile ei nu ajung pe niciun portal.",
  activation: "Aceasta este o agenție demonstrativă. Activarea portalurilor și a feedurilor este oprită.",
  collaboration: "Aceasta este o agenție demonstrativă. Colaborarea cu alte agenții este oprită.",
  message: "Aceasta este o agenție demonstrativă. E-mailurile, SMS-urile și mesajele WhatsApp către clienți nu se trimit: contactele ei sunt exemple.",
  remote_sign: "Aceasta este o agenție demonstrativă. Semnarea la distanță este oprită. Semnarea pe ecran, din aplicația de telefon („Semnează pe loc”), funcționează.",
  chat: "Aceasta este o agenție demonstrativă. Chatul cu agenți din alte agenții este oprit.",
} as const;

export type ReviewDemoAction = keyof typeof REVIEW_DEMO_MESSAGES;

export const REVIEW_DEMO_PUBLISH = REVIEW_DEMO_MESSAGES.publish;
export const REVIEW_DEMO_ACTIVATION = REVIEW_DEMO_MESSAGES.activation;
export const REVIEW_DEMO_COLLABORATION = REVIEW_DEMO_MESSAGES.collaboration;
export const REVIEW_DEMO_MESSAGE = REVIEW_DEMO_MESSAGES.message;
export const REVIEW_DEMO_REMOTE_SIGN = REVIEW_DEMO_MESSAGES.remote_sign;

/** Propoziția unui refuz al agenției demonstrative, oricum ar fi ajuns la apelant (regulă de server sau de bază de date). */
export function isReviewDemoRefusal(text: string | null | undefined): boolean {
  return typeof text === "string" && (Object.values(REVIEW_DEMO_MESSAGES) as string[]).includes(text.trim());
}

/** Refuzul unei acțiuni, sau `null` când agenția nu este demonstrativă. */
export function reviewDemoRefusalFor(reviewDemo: boolean, action: ReviewDemoAction): string | null {
  return reviewDemo ? REVIEW_DEMO_MESSAGES[action] : null;
}

/** „Refă datele demo” din SuperAdmin. */
export const REVIEW_DEMO_BADGE = "Demo pentru verificare";
export const REVIEW_DEMO_RESET_LABEL = "Refă datele demo";
export const REVIEW_DEMO_RESET_QUESTION = "Refaci datele demo ale acestei agenții?";
export const REVIEW_DEMO_RESET_EXPLAIN =
  "Lead-urile, contactele, cererile, activitățile și contractele de exemplu sunt șterse și scrise din nou, cu vizionări pe următoarele 45 de zile. Cererea de ștergere a contului, dacă există, este anulată. Anunțurile agenției și datele adăugate între timp de altcineva rămân neatinse.";
export const REVIEW_DEMO_RESET_NOT_MARKED = "Datele demo se refac numai pentru o agenție marcată ca demonstrativă.";
export const REVIEW_DEMO_RESET_NO_AGENT = "Agenția demonstrativă nu are un cont de agent pe care să fie puse datele.";
export const REVIEW_DEMO_RESET_FAILED = "Datele demo nu au putut fi refăcute. Nimic nu a fost schimbat.";
export const REVIEW_DEMO_READ_FAILED = "Starea agenției nu a putut fi citită. Încearcă din nou.";

export type ReviewDemoResetResult = {
  properties: number; contacts: number; requests: number; leads: number; viewings: number; activities: number; contracts: number;
  /** Conturile a căror cerere de ștergere a fost anulată. */
  restoredAccounts: number;
  /** Ce nu a mers după scrierea datelor (documentul contractului semnat, redeschiderea unui cont). */
  warnings: string[];
};

export function reviewDemoResetSummary(result: ReviewDemoResetResult): string {
  const parts = [
    `${result.properties} anunțuri pe agentul demo`, `${result.leads} lead-uri`, `${result.contacts} contacte`, `${result.requests} cereri`,
    `${result.viewings} de vizionări`, `${result.contracts} contracte`,
  ];
  const restored = result.restoredAccounts > 0 ? ` Cererea de ștergere a contului a fost anulată.` : "";
  return `Datele demo au fost refăcute: ${parts.join(", ")}.${restored}`;
}
