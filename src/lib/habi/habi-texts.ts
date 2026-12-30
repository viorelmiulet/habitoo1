/**
 * NU1 — textele platformei în care apare numele asistentului. Sunt scrise o singură dată, aici, cu „Habi”;
 * `habiNamed` pune în ele numele ales de utilizator. Ecranele platformei nu scriu „Habi” direct
 * (`src/test/nu1-habi-name-scan.test.ts` pică dacă o fac). Fără importuri de server: îl citesc și ecranele.
 *
 * Ce rămâne mereu „Habi” nu trece pe aici: site-ul public, setările agenției, SuperAdmin, rapoartele și emailurile.
 */
import { CHAT_ERROR } from "@/lib/ai/assistant/turn-text";
import { HABI_STOPPED_EMPTY } from "@/lib/ai/assistant/habi-stream";
import { HABI_DEFAULT_NAME } from "./habi-look";

/** Butonul din „Asistentul meu”: „Habi standard” este numele aspectului și al numelui de bază, nu al asistentului ales. */
export const HABI_STANDARD_BUTTON = "Revino la Habi standard";
const KEEP = "Habi standard";

/** Titlul unei conversații fără text (`createConversation`). */
export const HABI_CONVERSATION_TITLE = "Conversație cu Habi";

export const HABI_COPY = {
  menu: "Habi",
  full: "Habi – asistentul AI",
  open: "Deschide Habi – asistentul AI",
  greet: "Salut, sunt Habi. Cu ce te ajut?",
  writing: "Habi scrie",
  writingSpoken: "Habi scrie răspunsul.",
  withProperty: "Habi lucrează cu proprietatea deschisă.",
  field: "Mesaj pentru Habi – asistentul AI",
  search: "Caută sau întreabă-l pe Habi",
  searchAsk: "Întreabă Habi",
  guidesSwitch: "Habi îmi propune ghidul paginilor noi",
  recommends: "Habi – asistentul AI recomandă",
  workflow: "Habi – asistentul AI propune ce date să citească, iar tu aprobi înainte de execuție.",
} as const;
export type HabiCopy = { readonly [K in keyof typeof HABI_COPY]: string };

/**
 * Formulările de acum care nu se potrivesc oricărui nume („întreabă-l pe”, „al tău”): pentru un alt nume decât
 * „Habi” se folosește varianta din dreapta, cu numele la nominativ sau după „cu”. `{n}` = numele.
 */
export const HABI_NEUTRAL: readonly (readonly [string, string])[] = [
  ["Caută sau întreabă-l pe Habi", "Caută sau vorbește cu {n}"],
  ["Întreabă Habi", "Vorbește cu {n}"],
  ["Alegi cum arată Habi al tău. Îl vezi doar tu; colegii și-l aleg pe al lor.", "Alegi numele și aspectul asistentului tău. Le vezi doar tu; colegii le aleg pe ale lor."],
  ["Datele tale, notificările și asistentul Habi.", "Datele tale, notificările și asistentul tău, {n}."],
  ["Turul cu Habi", "Turul cu {n}"],
];

/**
 * Un text al platformei, cu numele ales. Cu „Habi”, textul rămâne cel de acum. Pentru orice alt nume, formulările
 * din `HABI_NEUTRAL` se înlocuiesc întregi, apoi „Habi” devine numele; „Habi standard” rămâne.
 * Numai pentru texte scrise de noi, niciodată pentru răspunsul modelului sau pentru ce a scris utilizatorul.
 */
export function habiNamed(text: string, name: string): string {
  if (name === HABI_DEFAULT_NAME || !text.includes(HABI_DEFAULT_NAME)) return text;
  let out = text.split(KEEP).join("\u0000");
  for (const [from, to] of HABI_NEUTRAL) out = out.split(from).join(to.replace("{n}", () => name));
  out = out.replace(/(?<![\p{L}\p{N}_])Habi(?![\p{L}\p{N}_])/gu, () => name);
  return out.split("\u0000").join(KEEP);
}

/** Textele fixe pe care serverul le pune în conversație în locul unui răspuns; restul conținutului nu se atinge. */
const FIXED = new Set<string>([CHAT_ERROR, HABI_STOPPED_EMPTY, HABI_CONVERSATION_TITLE]);

/** Un răspuns sau un titlu salvat: numele se pune numai dacă este exact unul dintre textele noastre fixe. */
export function habiNamedFixed(text: string, name: string): string {
  return FIXED.has(text) ? habiNamed(text, name) : text;
}

export function habiCopy(name: string): HabiCopy {
  const out: Record<string, string> = {};
  for (const [key, text] of Object.entries(HABI_COPY)) out[key] = habiNamed(text, name);
  return out as HabiCopy;
}

/** „Alege-ți asistentul”: ce spune robotul, la fiecare literă scrisă. Un câmp gol sau nevalid arată numele de bază. */
export function habiChooseSay(name: string): string {
  return `Salut! Sunt ${name}. Cum vrei să mă cheme și cum să arăt?`;
}
export const HABI_CHOOSE_SUB = "Numele și aspectul se schimbă oricând din Profilul meu.";
