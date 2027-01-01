// GB2 — postarea proprietății pe profilul Google al agenției: texte, tipuri și reguli pure (sigure pentru browser, fără secrete).
import { buildSocialPostText, type SocialPostData } from "@/lib/social-post";

export const GOOGLE_POST_MAX = 1500;
export const GOOGLE_POST_TITLE = "Google";
export const GOOGLE_POST_NEW_BADGE = "Nou";
export const GOOGLE_POST_NEW_TEXT = "Apare pe profilul agenției, în Search și Maps.";
export const GOOGLE_POST_ACTION = "Postează pe Google";
export const GOOGLE_POST_NOT_YET = "Nepostat încă";
export const GOOGLE_POST_LIVE_BADGE = "Publicat";
export const GOOGLE_POST_VIEW = "Vezi pe Google";
export const GOOGLE_POST_EDIT = "Editează";
export const GOOGLE_POST_DELETE = "Șterge postarea";
export const GOOGLE_POST_NOT_CONNECTED = "Agenția nu și-a conectat încă profilul.";
export const GOOGLE_POST_CONNECT = "Conectează din Setări";
export const GOOGLE_POST_ADMIN_ONLY = "Doar administratorul poate conecta";
export const GOOGLE_POST_PROCESSING_BADGE = "În verificare";
export const GOOGLE_POST_PROCESSING = "Trimis la Google. Apare după verificarea lor.";
export const GOOGLE_POST_SENDING = "Se trimite la Google…";
export const GOOGLE_POST_REJECTED_BADGE = "Respinsă";
export const GOOGLE_POST_REJECTED = "Google a respins postarea. Editează textul sau fotografia și trimite din nou.";
export const GOOGLE_POST_GONE = "Postarea nu mai există la Google.";
export const GOOGLE_POST_OWN_ONLY = "Poți posta doar pentru proprietățile tale.";
export const GOOGLE_POST_NOT_PUBLIC = "Oferta nu este publică.";
export const GOOGLE_POST_NO_PHONE = "Google nu acceptă numere de telefon în text.";
export const GOOGLE_POST_IN_PROGRESS = "Postarea este deja în curs de trimitere.";

// Fereastra.
export const GOOGLE_POST_DIALOG_EDIT = "Editează postarea";
export const GOOGLE_POST_PHOTO = "Fotografia";
export const GOOGLE_POST_TEXT = "Textul";
/** Numele asistentului este pus de `useHabiNamed` la afișare (NU1). */
export const GOOGLE_POST_REWRITE = "Rescrie cu Habi";
export const GOOGLE_POST_BUTTON = "Butonul din postare";
export const GOOGLE_POST_PREVIEW = "Așa va arăta";
export const GOOGLE_POST_PUBLISH = "Publică pe Google";
export const GOOGLE_POST_SAVE = "Salvează modificările";
export const GOOGLE_POST_NOTHING_LEAVES = "Nimic nu pleacă până nu apeși „Publică pe Google”.";
export const GOOGLE_POST_NOTHING_CHANGES = "Nimic nu se schimbă la Google până nu apeși „Salvează modificările”.";
export const GOOGLE_POST_NO_PHOTOS = "Anunțul nu are fotografii publicabile.";
export const GOOGLE_POST_CALL_NO_PHONE = "Profilul Google al agenției nu are număr de telefon, deci „Sună acum” nu poate fi folosit.";

export type GooglePostCta = "learn_more" | "call";
export const GOOGLE_POST_CTA_LABELS: Record<GooglePostCta, string> = { learn_more: "Află mai multe", call: "Sună acum" };
export const GOOGLE_POST_CTA_HINTS: Record<GooglePostCta, string> = {
  learn_more: "Deschide pagina publică a ofertei.",
  call: "Sună la numărul din profilul Google al agenției.",
};

export type GooglePostStatus = "sending" | "processing" | "live" | "rejected";
export type GooglePostView = {
  status: GooglePostStatus;
  text: string;
  cta: GooglePostCta;
  imageId: string | null;
  searchUrl: string | null;
  postedAt: string | null;
  postedByName: string | null;
};
export type GooglePostingContext =
  | { available: false }
  | {
      available: true;
      connection: "connected" | "expired" | "none";
      /** Administratorul agenției: singurul care poate conecta profilul din Setări. */
      isAdmin: boolean;
      /** Agentul doar pe proprietățile lui; administratorul pe toate. */
      canPost: boolean;
      offerLink: string | null;
      profile: { name: string; address: string; hasPhone: boolean } | null;
      post: GooglePostView | null;
    };
export type GooglePostInput = { text: string; cta: GooglePostCta; imageId: string };
export type GooglePostResult = { ok: true; gone: boolean; post: GooglePostView | null };

// ── Telefon în text ─────────────────────────────────────────────────────────
// Recunoaște numere românești (07…, 02…, 03…, +40…, 0040…) scrise legat sau cu spații, puncte, liniuțe ori paranteze.
// Suprafața, anul și prețul („54 mp”, „2019”, „98.500 €”, „125 000 EUR”, „1.250.000 lei”) nu încep cu 0 sau cu +, deci nu sunt prinse.
const SEP = "[\\s.\\-/()]{0,2}";
const PHONE_PATTERNS = [
  new RegExp(`(?:\\+|(?<![\\d.,])00)${SEP}\\d(?:${SEP}\\d){8,13}(?!\\d)`),
  new RegExp(`(?<![\\d.,])0${SEP}(?:7${SEP}[2-9]|[23]${SEP}\\d)(?:${SEP}\\d){7}(?!${SEP}\\d)`),
  /(?<![\d.,+])7[2-9]\d{7}(?!\d)/,
];
const DATE = /\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/g;

export function googleTextHasPhone(text: string): boolean {
  const t = text.replace(DATE, " ");
  return PHONE_PATTERNS.some((p) => p.test(t));
}

export function googlePostTextError(text: string): string | null {
  const t = text.trim();
  if (!t) return "Scrie textul postării.";
  if (t.length > GOOGLE_POST_MAX) return "Textul depășește 1.500 de caractere.";
  if (googleTextHasPhone(t)) return GOOGLE_POST_NO_PHONE;
  return null;
}

/** „204 / 1.500” */
export function googlePostCounter(text: string): string {
  return `${text.length.toLocaleString("ro-RO")} / ${GOOGLE_POST_MAX.toLocaleString("ro-RO")}`;
}

/** Textul completat automat din datele proprietății: fără telefon, fără numele agentului, cel mult 1.500 de caractere. */
export function buildGooglePostText(d: SocialPostData): string {
  const base = buildSocialPostText("whatsapp", { ...d, agentName: null, agentPhone: null });
  const lines = [base, "Programează o vizionare sau vezi toate fotografiile pe pagina ofertei."]
    .join("\n\n")
    .split("\n")
    // O dotare scrisă de agent poate conține un număr; rândul acela nu intră în text.
    .filter((line) => !googleTextHasPhone(line));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, GOOGLE_POST_MAX).trim();
}

const RO_TZ = "Europe/Bucharest";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: RO_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** „Postat azi, la 12:40, de Ana Exemplu.” — ora României. */
export function googlePostedLine(postedAt: string | null, name: string | null, now: Date = new Date()): string {
  const by = name?.trim() ? `, de ${name.trim()}` : "";
  const at = postedAt ? new Date(postedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return `Postat${by}.`;
  const time = new Intl.DateTimeFormat("ro-RO", { timeZone: RO_TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
  const key = dayKey(at);
  const day =
    key === dayKey(now)
      ? "azi"
      : key === dayKey(new Date(now.getTime() - 24 * 3600 * 1000))
        ? "ieri"
        : `pe ${new Intl.DateTimeFormat("ro-RO", { timeZone: RO_TZ, day: "numeric", month: "long", year: "numeric" }).format(at)}`;
  return `Postat ${day}, la ${time}${by}.`;
}

/** Starea postării la Google; „publicat” numai când Google spune LIVE. */
export function googlePostStatus(state: unknown): Exclude<GooglePostStatus, "sending"> {
  return state === "LIVE" ? "live" : state === "REJECTED" ? "rejected" : "processing";
}

/** Corpul trimis la `localPosts` (v4): tip STANDARD, limba `ro`, o fotografie prin adresă publică; CALL nu are link. */
export function googleLocalPostBody(input: { text: string; cta: GooglePostCta; link: string; photoUrl: string }) {
  return {
    languageCode: "ro",
    topicType: "STANDARD",
    summary: input.text.trim(),
    callToAction: input.cta === "call" ? { actionType: "CALL" } : { actionType: "LEARN_MORE", url: input.link },
    media: [{ mediaFormat: "PHOTO", sourceUrl: input.photoUrl }],
  };
}
