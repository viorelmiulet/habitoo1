/**
 * IP2 — „Șterge contul” din aplicația de telefon (regula Apple 5.1.1(v)). Pur: felul cererii, termenele, textele
 * ecranului și ale celor două e-mailuri. Ștergerea propriu-zisă rămâne a jobului existent (`account-deletion.server.ts`).
 */
import { romanianDay } from "@/lib/ai-consent";

/** Termenul spus omului: datele personale ale contului se șterg în cel mult atâtea zile. */
export const SELF_DELETION_DEADLINE_DAYS = 30;
/** Ștergerea automată pornește cu o zi înainte, ca să se încheie în termen. */
export const SELF_DELETION_EXECUTE_DAYS = 29;
export const SELF_DELETION_PASSWORD_TRIES = 5;
export const SELF_DELETION_PASSWORD_WINDOW_SECONDS = 15 * 60;

export type SelfDeletionKind = "agent" | "sole_admin";
/** Ce vede ecranul: cele două feluri de cerere, sau de ce nu se poate. */
export type SelfDeletionState = SelfDeletionKind | "platform_admin" | "no_admin" | "unavailable";

export const SELF_DELETION_TEXT = {
  title: "Șterge contul",
  platformAdmin: "Un cont de administrator al platformei nu se poate șterge din aplicație.",
  noAdmin: "Agenția ta nu are acum un administrator activ care să preia anunțurile și clienții tăi. Scrie echipei Habitoo din „Tichete” și rezolvăm împreună.",
  unavailable: "Contul nu poate fi șters de aici acum. Scrie echipei Habitoo din „Tichete”.",
  passwordLabel: "Parola contului",
  passwordHint: "O cerem din nou ca să fim siguri că tu faci cererea.",
  wrongPassword: "Parola nu este corectă.",
  tooManyTries: "Prea multe încercări cu parolă greșită. Așteaptă 15 minute și încearcă din nou.",
  noPassword: "Contul tău nu are o parolă Habitoo. Scrie echipei Habitoo din „Tichete” și ștergem contul la cererea ta.",
  agencyMismatch: "Numele agenției nu este scris la fel. Scrie-l exact cum apare mai sus.",
  changed: "Situația contului s-a schimbat între timp. Deschide din nou „Șterge contul”.",
  confirmAgent: "Înțeleg că pierd accesul acum și că ștergerea nu poate fi oprită din aplicație.",
  confirmAdmin: "Înțeleg că cererea închide acum accesul întregii agenții.",
  button: "Șterge contul",
  buttonAdmin: "Închide agenția și șterge contul",
  cancel: "Renunță",
  sending: "Se închide contul…",
  failed: "Cererea nu a putut fi trimisă. Încearcă din nou.",
  doneTitle: "Contul a fost închis",
  leave: "Am înțeles",
} as const;

const days = SELF_DELETION_DEADLINE_DAYS;

export type SelfDeletionView = {
  state: SelfDeletionState;
  title: string;
  /** Când nu se poate: singura propoziție arătată. */
  refusal: string | null;
  intro: string;
  points: string[];
  /** Ce se păstrează prin lege; arătat separat. */
  kept: string | null;
  deadline: string;
  passwordLabel: string;
  passwordHint: string;
  /** Numai la singurul administrator: numele de scris, întocmai. */
  agency: { name: string; label: string; hint: string } | null;
  confirm: string;
  button: string;
  cancel: string;
};

export function selfDeletionDeadline(now: Date): Date {
  return new Date(now.getTime() + SELF_DELETION_DEADLINE_DAYS * 86_400_000);
}

/** Ecranul, scris de server pentru contul celui conectat. */
export function selfDeletionView(input: { state: SelfDeletionState; agencyName: string | null; now: Date }): SelfDeletionView {
  const t = SELF_DELETION_TEXT;
  const deadline = romanianDay(selfDeletionDeadline(input.now));
  const base = { title: t.title, deadline, passwordLabel: t.passwordLabel, passwordHint: t.passwordHint, cancel: t.cancel };
  const empty = { ...base, intro: "", points: [], kept: null, agency: null, confirm: "", button: t.button };
  if (input.state === "platform_admin") return { ...empty, state: input.state, refusal: t.platformAdmin };
  if (input.state === "no_admin") return { ...empty, state: input.state, refusal: t.noAdmin };
  if (input.state === "unavailable") return { ...empty, state: input.state, refusal: t.unavailable };
  const agency = input.agencyName?.trim() || "agenția ta";
  if (input.state === "sole_admin") {
    return {
      ...base,
      state: "sole_admin",
      refusal: null,
      intro: `Ești singurul administrator al agenției ${agency}. Cererea ta închide toată agenția, nu doar contul tău.`,
      points: [
        "Accesul se închide imediat pentru tine și pentru toți agenții agenției, pe toate dispozitivele, în aplicație și pe site.",
        `Echipa Habitoo verifică cererea și șterge definitiv agenția și datele ei în cel mult ${days} de zile, până la ${deadline}.`,
        "Până la ștergere, anunțurile, clienții, lead-urile și contractele rămân neatinse. Echipa Habitoo poate anula cererea în acest timp, dacă o ceri.",
        "Primești un e-mail acum și unul când ștergerea s-a încheiat.",
      ],
      kept: "Documentele pe care legea ne obligă să le păstrăm, cum sunt facturile și evidențele contabile, se păstrează pe durata cerută de lege și după ștergere.",
      agency: { name: agency, label: "Numele agenției", hint: `Scrie „${agency}” ca să confirmi că închizi agenția.` },
      confirm: t.confirmAdmin,
      button: t.buttonAdmin,
    };
  }
  return {
    ...base,
    state: "agent",
    refusal: null,
    intro: "De aici îți ștergi contul Habitoo. Citește ce se întâmplă, apoi confirmă cu parola.",
    points: [
      "Accesul se închide imediat pe toate dispozitivele, în aplicație și pe site.",
      `Datele personale ale contului tău (nume, e-mail, telefon, fotografie) se șterg în cel mult ${days} de zile, până la ${deadline}.`,
      input.agencyName?.trim()
        ? `Anunțurile, clienții, lead-urile și contractele pe care le ai în grijă rămân la ${agency} și trec la administratorul ei. Nimic nu se șterge și nu se retrage de pe portaluri.`
        : "Contul tău nu ține de o agenție, deci nu are anunțuri sau clienți de predat.",
      "Echipa Habitoo poate anula cererea înainte de termen, dacă o ceri. Din aplicație nu se mai poate opri.",
      "Primești un e-mail acum și unul când ștergerea s-a încheiat.",
    ],
    kept: "Documentele pe care legea ne obligă să le păstrăm se păstrează pe durata cerută de lege.",
    agency: null,
    confirm: t.confirmAgent,
    button: t.button,
  };
}

const plain = (value: string) => value.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase("ro");

/** Numele scris de administrator este numele agenției, fără să conteze majusculele sau spațiile în plus. */
export function agencyNameMatches(typed: string | null | undefined, name: string | null | undefined): boolean {
  const wanted = plain(name ?? "");
  return wanted.length > 0 && plain(typed ?? "") === wanted;
}

export function selfDeletionDone(kind: SelfDeletionKind, deadlineAt: string | Date): { title: string; message: string } {
  const deadline = romanianDay(deadlineAt);
  return {
    title: SELF_DELETION_TEXT.doneTitle,
    message:
      kind === "sole_admin"
        ? `Accesul agenției a fost închis. Echipa Habitoo verifică cererea și șterge definitiv agenția în cel mult ${days} de zile, până la ${deadline}. Ți-am trimis un e-mail de confirmare.`
        : `Accesul a fost închis pe toate dispozitivele. Datele personale ale contului se șterg în cel mult ${days} de zile, până la ${deadline}. Ți-am trimis un e-mail de confirmare.`,
  };
}

export type SelfDeletionMail = { subject: string; text: string };

const greeting = (name: string | null | undefined) => (name?.trim() ? `Bună, ${name.trim().split(/\s+/)[0]},` : "Bună,");
const CONTACT = "contact@habitoo.ro";

/** E-mailul trimis imediat după confirmare. */
export function selfDeletionConfirmEmail(input: { name: string | null; kind: SelfDeletionKind; agencyName: string | null; deadlineAt: string | Date }): SelfDeletionMail {
  const deadline = romanianDay(input.deadlineAt);
  const agency = input.agencyName?.trim();
  const lines =
    input.kind === "sole_admin"
      ? [
          `Am primit cererea ta de ștergere a contului Habitoo, făcută din aplicația de telefon. Ești singurul administrator al ${agency ? `agenției ${agency}` : "agenției tale"}, așa că cererea închide toată agenția.`,
          "Accesul a fost închis acum pentru tine și pentru toți agenții agenției, pe toate dispozitivele.",
          `Echipa Habitoo verifică cererea și șterge definitiv agenția și datele ei în cel mult ${days} de zile, până la ${deadline}. Documentele pe care legea ne obligă să le păstrăm se păstrează pe durata cerută de lege.`,
        ]
      : [
          "Am primit cererea ta de ștergere a contului Habitoo, făcută din aplicația de telefon.",
          "Accesul a fost închis acum pe toate dispozitivele.",
          `Datele personale ale contului se șterg în cel mult ${days} de zile, până la ${deadline}.${agency ? ` Anunțurile, clienții, lead-urile și contractele rămân la ${agency} și trec la administratorul ei.` : ""}`,
        ];
  return {
    subject: "Cererea de ștergere a contului Habitoo",
    text: [greeting(input.name), ...lines, `Dacă nu tu ai făcut cererea sau te-ai răzgândit, scrie-ne până la ${deadline} la ${CONTACT} și o anulăm.`, "Echipa Habitoo"].join("\n\n"),
  };
}

/** E-mailul trimis când ștergerea s-a încheiat. */
export function selfDeletionFinalEmail(input: { name: string | null; kind: SelfDeletionKind; agencyName: string | null }): SelfDeletionMail {
  const agency = input.agencyName?.trim();
  return {
    subject: "Contul tău Habitoo a fost șters",
    text: [
      greeting(input.name),
      input.kind === "sole_admin"
        ? `Ștergerea cerută din aplicația de telefon s-a încheiat: ${agency ? `agenția ${agency}` : "agenția ta"} și contul tău au fost șterse din Habitoo.`
        : `Ștergerea cerută din aplicația de telefon s-a încheiat: datele personale ale contului tău au fost șterse din Habitoo.${agency ? ` Anunțurile, clienții, lead-urile și contractele au rămas la ${agency}.` : ""}`,
      "Documentele pe care legea ne obligă să le păstrăm se păstrează pe durata cerută de lege. Acesta este ultimul e-mail pe care ți-l trimitem despre acest cont.",
      "Echipa Habitoo",
    ].join("\n\n"),
  };
}

/** Rândul unei cereri, cum îl vede SuperAdmin. */
export type SelfDeletionRequestRow = {
  id: string;
  userId: string;
  name: string | null;
  email: string | null;
  agencyName: string | null;
  organizationId: string | null;
  kind: SelfDeletionKind;
  status: "pending" | "executing" | "done" | "cancelled" | "failed";
  requestedAt: string;
  deadlineAt: string;
  lastError: string | null;
};

export const SELF_DELETION_STATUS_LABEL: Record<SelfDeletionRequestRow["status"], string> = {
  pending: "În așteptare",
  executing: "Se șterge",
  done: "Încheiată",
  cancelled: "Anulată",
  failed: "De verificat",
};

export const SELF_DELETION_KIND_LABEL: Record<SelfDeletionKind, string> = {
  agent: "Cont de agent",
  sole_admin: "Singurul administrator — închide agenția",
};

/** Ce face platforma cu cererea, spus în SuperAdmin. */
export function selfDeletionNextStep(row: Pick<SelfDeletionRequestRow, "kind" | "status" | "deadlineAt" | "lastError">): string {
  if (row.status === "failed") return row.lastError ?? "Ștergerea automată nu a putut porni. Șterge contul din lista de utilizatori.";
  if (row.status !== "pending") return "";
  return row.kind === "sole_admin"
    ? `Agenția este oprită. Verifică cererea și șterge agenția din „Agenții” până la ${romanianDay(row.deadlineAt)}.`
    : `Contul este închis. Se șterge automat înainte de ${romanianDay(row.deadlineAt)}; datele trec la administratorul agenției.`;
}
