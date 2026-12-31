/**
 * IP4, IP5 — agențiile demonstrative pentru verificarea din magazinele de aplicații (`organizations.review_demo`).
 * IP5: două agenții demonstrative colaborează între ele; cu o agenție nemarcată totul rămâne oprit, în ambele sensuri.
 * Regulă pură: ce este oprit și ce propoziție primește omul. Aceleași propoziții le scrie și baza de date
 * (`public.review_demo_message`), iar un test le compară.
 */
export const REVIEW_DEMO_MESSAGES = {
  publish: "Aceasta este o agenție demonstrativă. Publicarea, programarea și promovarea pe portaluri sunt oprite, iar anunțurile ei nu ajung pe niciun portal.",
  activation: "Aceasta este o agenție demonstrativă. Activarea portalurilor și a feedurilor este oprită.",
  collaboration: "Aceasta este o agenție demonstrativă. Colaborează numai cu altă agenție demonstrativă, nu cu agenții reale.",
  import: "Aceasta este o agenție demonstrativă. Importul unei oferte din Colaborare în portofoliu este oprit.",
  message: "Aceasta este o agenție demonstrativă. E-mailurile, SMS-urile și mesajele WhatsApp către clienți nu se trimit: contactele ei sunt exemple.",
  remote_sign: "Aceasta este o agenție demonstrativă. Semnarea la distanță este oprită. Semnarea pe ecran, din aplicația de telefon („Semnează pe loc”), funcționează.",
  chat: "Aceasta este o agenție demonstrativă. Chatul cu agenți din alte agenții este oprit.",
} as const;

export type ReviewDemoAction = keyof typeof REVIEW_DEMO_MESSAGES;

export const REVIEW_DEMO_PUBLISH = REVIEW_DEMO_MESSAGES.publish;
export const REVIEW_DEMO_ACTIVATION = REVIEW_DEMO_MESSAGES.activation;
export const REVIEW_DEMO_COLLABORATION = REVIEW_DEMO_MESSAGES.collaboration;
export const REVIEW_DEMO_IMPORT = REVIEW_DEMO_MESSAGES.import;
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

/** IP5: două agenții pot colabora numai dacă sunt amândouă demonstrative sau niciuna. Aceeași regulă o aplică baza de date (`review_demo_ring_allows`). */
export function reviewDemoRingAllows(firstIsDemo: boolean | null | undefined, secondIsDemo: boolean | null | undefined): boolean {
  return (firstIsDemo === true) === (secondIsDemo === true);
}

/** IP5: în statistici, o agenție demonstrativă se numără ca una de probă: apare numai când sunt cerute și agențiile de probă. */
export function countsAsDemoAgency(org: { is_demo?: boolean | null; review_demo?: boolean | null }): boolean {
  return org.is_demo === true || org.review_demo === true;
}

/** IP5: tichetul unei raportări făcute dintr-un cont demonstrativ. */
export const REVIEW_DEMO_TICKET_MARK = "[demo]";
export function reviewDemoTicketSubject(reviewDemo: boolean, subject: string): string {
  return reviewDemo ? `${REVIEW_DEMO_TICKET_MARK} ${subject}`.slice(0, 160) : subject;
}

/**
 * IP5: nota internă a unui anunț importat poate purta linkul anunțului de origine. Un cont demonstrativ nu o vede,
 * iar o salvare făcută fără ea nu o șterge: nota rămâne în baza de date.
 */
const NOTE_LINK = /(https?:\/\/|www\.)\S+/i;
export function reviewDemoHidesNote(reviewDemo: boolean | null | undefined, note: string | null | undefined): boolean {
  return reviewDemo === true && typeof note === "string" && NOTE_LINK.test(note);
}
export function reviewDemoVisibleNote(reviewDemo: boolean | null | undefined, note: string | null | undefined): string {
  return reviewDemoHidesNote(reviewDemo, note) ? "" : (note ?? "");
}

/** „Refă datele demo” din SuperAdmin. */
export const REVIEW_DEMO_BADGE = "Demo pentru verificare";
export const REVIEW_DEMO_RESET_LABEL = "Refă datele demo";
export const REVIEW_DEMO_RESET_QUESTION = "Refaci datele demo ale acestei agenții?";
export const REVIEW_DEMO_RESET_EXPLAIN =
  "Lead-urile, contactele, cererile, activitățile și contractele de exemplu sunt șterse și scrise din nou, cu vizionări pe următoarele 45 de zile. Se refac și datele din Colaborare: agenția pereche „Agenția Model (demo)”, cele patru oferte ale ei, propunerea trimisă și cea primită, cu mesajele lor; o blocare dintre cele două agenții este ridicată. Cererea de ștergere a contului, dacă există, este anulată. Anunțurile agenției și datele adăugate între timp de altcineva rămân neatinse.";
export const REVIEW_DEMO_PARTNER_BADGE = "Agenție pereche demo";
export const REVIEW_DEMO_PARTNER_EXPLAIN =
  "Agenție pereche a agenției demonstrative: date inventate, fără firmă și fără conturi în care se poate intra. Colaborează numai cu agenția demonstrativă. Datele ei se refac din agenția demonstrativă, cu „Refă datele demo”.";
export const REVIEW_DEMO_RESET_PARTNER = "Datele demo se refac din agenția demonstrativă a verificatorului, nu din agenția ei pereche.";
export const REVIEW_DEMO_PHOTOS_MISSING = "Fotografiile ofertelor de exemplu lipsesc din spațiul de fișiere; ofertele apar fără poze până sunt puse la loc.";
export const REVIEW_DEMO_RESET_NOT_MARKED = "Datele demo se refac numai pentru o agenție marcată ca demonstrativă.";
export const REVIEW_DEMO_RESET_NO_AGENT = "Agenția demonstrativă nu are un cont de agent pe care să fie puse datele.";
export const REVIEW_DEMO_RESET_FAILED = "Datele demo nu au putut fi refăcute. Nimic nu a fost schimbat.";
export const REVIEW_DEMO_READ_FAILED = "Starea agenției nu a putut fi citită. Încearcă din nou.";

export type ReviewDemoResetResult = {
  properties: number; contacts: number; requests: number; leads: number; viewings: number; activities: number; contracts: number;
  /** IP5: datele din Colaborare (agenția pereche). Lipsește la un rezultat mai vechi. */
  collaboration?: { offers: number; proposals: number; messages: number; blocksRemoved: number };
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
  const collab = result.collaboration
    ? ` În Colaborare: ${result.collaboration.offers} oferte ale agenției pereche, ${result.collaboration.proposals} propuneri cu ${result.collaboration.messages} mesaje${result.collaboration.blocksRemoved > 0 ? ", blocarea dintre agenții ridicată" : ""}.`
    : "";
  return `Datele demo au fost refăcute: ${parts.join(", ")}.${collab}${restored}`;
}
