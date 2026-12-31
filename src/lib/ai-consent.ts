/**
 * IP2 — acordul pentru AI din aplicația de telefon (regula Apple 5.1.2(i)). Pur: textul arătat, versiunea lui,
 * furnizorii și regula „cui i se cere”. Furnizorii sunt cei pe care îi apelează codul azi:
 * Google (Gemini) în `ai/providers/gemini.server.ts` și `ai/media/providers.server.ts`, Mistral AI în
 * `ai/providers/mistral.server.ts`, fal în `ai/media/providers.server.ts`. Meta apare numai când Muse este pornit
 * din SuperAdmin; atunci versiunea textului se schimbă și acordul se cere din nou.
 */

/** Data textului. Se schimbă la orice modificare a ceea ce se spune că pleacă sau cui. */
export const AI_CONSENT_TEXT_DATE = "2026-12-31";

export type AiConsentProvider = { name: string; receives: string };

const GOOGLE: AiConsentProvider = {
  name: "Google (Gemini)",
  receives: "textele și datele din CRM pentru răspunsuri și texte, fotografia actului de identitate pentru citire, fotografiile și schițele pentru imagini și planuri",
};
const MISTRAL: AiConsentProvider = {
  name: "Mistral AI",
  receives: "aceleași texte și date din CRM, numai când Gemini nu răspunde; contractele și actele de identitate nu ajung aici",
};
const FAL: AiConsentProvider = {
  name: "fal (fal.ai)",
  receives: "fotografia aleasă în Studio AI, pentru îmbunătățire sau pentru clipul video",
};
const META: AiConsentProvider = {
  name: "Meta (Muse)",
  receives: "textele și datele din CRM pentru răspunsuri și texte; contractele și actele de identitate nu ajung aici",
};

/** Furnizorii care primesc date azi. `museOn`: furnizorul de text salvat în SuperAdmin este Muse. */
export function aiConsentProviders(museOn: boolean): AiConsentProvider[] {
  return museOn ? [META, GOOGLE, MISTRAL, FAL] : [GOOGLE, MISTRAL, FAL];
}

export function aiConsentVersion(museOn: boolean): string {
  return museOn ? `${AI_CONSENT_TEXT_DATE}+meta` : AI_CONSENT_TEXT_DATE;
}

export const AI_CONSENT_TEXT = {
  row: "Acord pentru AI",
  title: "Funcțiile cu AI trimit date în afara Habitoo",
  intro: "Habi, citirea actului, descrierile, completarea din text, Studio AI și Floor Planner lucrează cu modele AI ale altor firme. Înainte de prima folosire avem nevoie de acordul tău.",
  whatTitle: "Ce date pleacă",
  what: [
    "Ce scrii sau dictezi în funcțiile cu AI.",
    "Datele din CRM de care are nevoie cererea ta: anunțuri, lead-uri, clienți și activitățile lor, cu nume, telefon și e-mail acolo unde apar.",
    "Fotografia actului de identitate, când alegi „Citește actul” la un contract.",
    "Fotografiile și schițele pe care le alegi pentru descrieri, Studio AI și Floor Planner.",
  ],
  whoTitle: "Cine le primește",
  whyTitle: "Pentru ce",
  why: "Numai ca să primești răspunsul, textul, datele citite sau imaginea pe care le-ai cerut. Datele pleacă doar când folosești tu o funcție cu AI.",
  withoutTitle: "Dacă nu accepți",
  without: "Nimic nu pleacă la AI, iar restul aplicației merge normal. Contractul se poate completa de mână. Îți poți schimba alegerea oricând din Cont → „Acord pentru AI”.",
  accept: "Accept",
  decline: "Nu acum",
  privacy: "Politica de confidențialitate",
  accepted: (date: string) => `Ai acceptat pe ${date}.`,
  notAccepted: "Nu ai acceptat. Funcțiile cu AI sunt oprite pentru contul tău în aplicație.",
  renewed: "Lista celor care primesc date s-a schimbat. Citește din nou și alege.",
  withdraw: "Retrage acordul",
  withdrawn: "Acordul a fost retras. Funcțiile cu AI nu mai trimit nimic.",
  saved: "Acordul a fost salvat.",
  failed: "Alegerea nu a putut fi salvată. Încearcă din nou.",
} as const;

/** Refuzul serverului pentru o funcție cu AI pornită fără acord, de o versiune nouă a aplicației. */
export const AI_CONSENT_REFUSAL = "Funcțiile cu AI pornesc numai cu acordul tău. Îl dai din Cont, la „Acord pentru AI”.";

/** Ultima versiune a aplicației de telefon făcută înainte de acord: ea și cele mai vechi merg ca până acum. */
export const AI_CONSENT_LAST_VERSION_WITHOUT = [2, 0, 1] as const;

function versionParts(version: string | null | undefined): [number, number, number] | null {
  const core = (version ?? "").trim().split("+")[0] ?? "";
  if (!/^\d+(\.\d+){0,2}$/.test(core)) return null;
  const [a = 0, b = 0, c = 0] = core.split(".").map(Number);
  return [a, b, c];
}

/**
 * Cere serverul acordul pentru această cerere? Da pentru iPhone (nicio versiune de iPhone nu a fost lansată înainte
 * de acord) și pentru orice versiune mai nouă decât 2.0.1. Aplicația Android instalată (2.0.1 și mai vechi), site-ul
 * și o cerere fără versiune merg ca până acum.
 */
export function aiConsentRequired(platform: string | null | undefined, appVersion: string | null | undefined): boolean {
  if ((platform ?? "").trim().toLowerCase() === "ios") return true;
  const parts = versionParts(appVersion);
  if (!parts) return false;
  const last = AI_CONSENT_LAST_VERSION_WITHOUT;
  for (let i = 0; i < 3; i += 1) {
    if (parts[i]! > last[i]!) return true;
    if (parts[i]! < last[i]!) return false;
  }
  return false;
}

export type AiConsentRow = { version: string; accepted_at: string | null; withdrawn_at: string | null } | null;

/** Acordul este valabil numai pentru versiunea de azi a textului și numai dacă nu a fost retras. */
export function aiConsentGiven(row: AiConsentRow, version: string): boolean {
  return Boolean(row && row.accepted_at && !row.withdrawn_at && row.version === version);
}

const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

/** „31 decembrie 2026”, după data României. */
export function romanianDay(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return `${get("day")} ${MONTHS[get("month") - 1] ?? ""} ${get("year")}`;
}

export type AiConsentView = {
  required: boolean;
  accepted: boolean;
  version: string;
  status: string;
  title: string;
  intro: string;
  sections: { title: string; lines: string[] }[];
  providersTitle: string;
  providers: AiConsentProvider[];
  accept: string;
  decline: string;
  withdraw: string;
  privacyLabel: string;
  privacyUrl: string;
};

/** Tot ce arată ecranul de acord, scris de server. */
export function aiConsentView(input: { row: AiConsentRow; museOn: boolean; required: boolean; privacyUrl: string }): AiConsentView {
  const version = aiConsentVersion(input.museOn);
  const accepted = aiConsentGiven(input.row, version);
  const t = AI_CONSENT_TEXT;
  const stale = Boolean(input.row?.accepted_at && !input.row.withdrawn_at && input.row.version !== version);
  return {
    required: input.required,
    accepted,
    version,
    status: accepted ? t.accepted(romanianDay(input.row!.accepted_at!)) : stale ? t.renewed : t.notAccepted,
    title: t.title,
    intro: t.intro,
    sections: [
      { title: t.whatTitle, lines: [...t.what] },
      { title: t.whyTitle, lines: [t.why] },
      { title: t.withoutTitle, lines: [t.without] },
    ],
    providersTitle: t.whoTitle,
    providers: aiConsentProviders(input.museOn),
    accept: t.accept,
    decline: t.decline,
    withdraw: t.withdraw,
    privacyLabel: t.privacy,
    privacyUrl: input.privacyUrl,
  };
}
