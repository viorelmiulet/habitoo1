// NU2 — the app's texts in which the assistant's name appears. They are written once, here, with „Habi”; `habiNamed`
// puts the name the account chose in them, with the site's rule (src/lib/habi/habi-texts.ts, compared in
// lib/habi-name.test.ts). Screens never write „Habi” themselves: lib/habi-name.test.ts fails when one does.
// No React Native imports: `bun test`.
//
// What always stays „Habi” is not written here: the app's name, the sign-in screen and anything sent to other people.
import { HABI_DEFAULT_NAME } from "./habi-look";
import { HABI_STOPPED_EMPTY } from "./habi-stream";

/** „Habi standard” names the standard look and the standard name, not the assistant the account chose. */
const KEEP = "Habi standard";

export const HABI_TEXT = {
  /** In the tour and in the conversation's header. */
  short: "Habi",
  full: "Habi – asistentul AI",
  ask: "Întreabă-l pe Habi",
  off: "Habi nu este pornit",
  notOpened: "Habi nu a putut fi deschis. Verifică internetul și încearcă din nou.",
  noAnswer: "Habi nu a putut răspunde. Verifică internetul și încearcă din nou.",
  historyEmpty: "Conversațiile tale cu Habi apar aici.",
  write: "Scrie-i lui Habi",
  field: "Scrie-i lui Habi…",
  fieldSaid: "Mesaj pentru Habi",
  /** A message read by VoiceOver or TalkBack: who wrote it. */
  speaker: "Habi",
  reply: "Habi îți propune un răspuns",
  autofillIntro: "Spune sau scrie ce știi despre proprietate. Habi propune valori doar pentru câmpurile goale; în anunț ajunge numai ce bifezi și salvezi.",
  autofillBusy: "Habi citește anunțul…",
  autofillNoPhotos: "Habi a lucrat fără poze.",
  callNoteBusy: "Habi citește notița…",
  callNoteEmpty: "Habi nu a găsit nimic de propus în notiță. Adaugă detalii și analizează din nou.",
} as const;

/** What the CRM or the app puts in a conversation in place of an answer, and the title of a conversation without text. */
export const HABI_CHAT_ERROR = "Habi nu a putut răspunde. Încearcă din nou.";
export const HABI_CONVERSATION_TITLE = "Conversație cu Habi";
export const HABI_FIXED: readonly string[] = [HABI_CHAT_ERROR, HABI_STOPPED_EMPTY, HABI_CONVERSATION_TITLE, HABI_TEXT.noAnswer];

export const habiAutofillPhotos = (n: number) => `Habi s-a uitat la ${n === 1 ? "o poză" : `${n} poze`}.`;
export const habiCallNoteIntro = (who: string) => `Scrie sau dictează ce ați vorbit${who}. Habi propune activitatea, pasul următor și cererea; nimic nu se salvează fără tine.`;

/**
 * The wordings that do not fit every name („întreabă-l pe”, „lui”, an adjective that agrees): for a name other than
 * „Habi” the one on the right is used, with the name in the nominative or after „cu”. `{n}` = the name.
 */
export const HABI_NEUTRAL: readonly (readonly [string, string])[] = [
  ["Întreabă-l pe Habi", "Vorbește cu {n}"],
  ["Scrie-i lui Habi…", "Mesaj pentru {n}…"],
  ["Scrie-i lui Habi", "Vorbește cu {n}"],
  ["Habi nu este pornit", "Asistentul tău nu este pornit"],
  ["Habi nu a putut fi deschis.", "Conversația cu {n} nu a putut fi deschisă."],
];

/**
 * One of the app's own texts, with the chosen name. With „Habi” it stays as it is. For any other name the wordings in
 * `HABI_NEUTRAL` are replaced whole, then „Habi” becomes the name; „Habi standard” stays.
 * Only for texts written by us, never for the model's answer or for what the agent wrote.
 */
export function habiNamed(text: string, name: string): string {
  if (name === HABI_DEFAULT_NAME || !text.includes(HABI_DEFAULT_NAME)) return text;
  let out = text.split(KEEP).join("\u0000");
  for (const [from, to] of HABI_NEUTRAL) out = out.split(from).join(to.replace("{n}", () => name));
  // No lookbehind: the character before is kept by hand.
  out = out.replace(/(^|[^\p{L}\p{N}_])Habi(?![\p{L}\p{N}_])/gu, (_match, before: string) => before + name);
  return out.split("\u0000").join(KEEP);
}

/** A saved answer: the name is put only when it is exactly one of our fixed texts, never in what the model wrote. */
export function habiNamedFixed(text: string, fixed: readonly string[], name: string): string {
  return fixed.includes(text) ? habiNamed(text, name) : text;
}
