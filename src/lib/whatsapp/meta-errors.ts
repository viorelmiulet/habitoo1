// Erorile Meta (Cloud API) traduse în mesaje clare, cu codul erorii. Sigur pentru browser.

export type MetaErrorInfo = { code: number | null; subcode: number | null };

const BY_CODE: Record<number, string> = {
  100: "WhatsApp a respins cererea: un câmp este invalid.",
  190: "Conexiunea WhatsApp a expirat. Reconectează WhatsApp în Setări → Integrări.",
  200: "Contul conectat nu are permisiunea necesară. Reconectează WhatsApp în Setări → Integrări.",
  368: "Contul WhatsApp Business este restricționat temporar pentru încălcarea regulilor Meta.",
  4: "Prea multe cereri către WhatsApp. Încearcă din nou peste câteva minute.",
  80007: "Prea multe cereri către WhatsApp. Încearcă din nou peste câteva minute.",
  130429: "Prea multe mesaje trimise într-un timp scurt. Încearcă din nou peste câteva minute.",
  130472: "Mesajul nu a fost livrat: numărul face parte dintr-un experiment Meta.",
  131000: "WhatsApp nu a putut trimite mesajul. Încearcă din nou.",
  131005: "Contul conectat nu are permisiunea necesară. Reconectează WhatsApp în Setări → Integrări.",
  131008: "WhatsApp a respins cererea: lipsește un câmp obligatoriu.",
  131009: "WhatsApp a respins cererea: un câmp este invalid.",
  131016: "Serviciul WhatsApp este indisponibil momentan. Încearcă din nou.",
  131021: "Nu poți trimite un mesaj către propriul număr.",
  131026: "Număr invalid: clientul nu are WhatsApp pe acest număr sau nu poate primi mesajul.",
  131030: "Număr invalid: destinatarul nu este în lista numerelor de test permise.",
  131031: "Contul WhatsApp Business este blocat.",
  131042: "Lipsă metodă de plată: adaugă o metodă de plată în contul WhatsApp Business (Meta Business Suite).",
  131045: "Numărul de telefon nu este înregistrat corect la WhatsApp. Reconectează WhatsApp în Setări → Integrări.",
  131047: "Fereastra de 24 de ore a expirat. Trimite un șablon aprobat.",
  131048: "Limită de trimitere atinsă din cauza semnalărilor de spam.",
  131049: "Meta nu a livrat mesajul pentru a proteja clientul de prea multe mesaje de marketing.",
  131051: "Tip de mesaj neacceptat.",
  131052: "Fișierul trimis de client nu a putut fi descărcat.",
  131053: "Fișierul nu a putut fi încărcat.",
  131056: "Prea multe mesaje către același număr într-un timp scurt. Încearcă din nou peste câteva minute.",
  131057: "Contul WhatsApp Business este în mentenanță. Încearcă din nou.",
  132000: "Numărul de variabile completate nu corespunde șablonului.",
  132001: "Șablon neaprobat sau inexistent în limba aleasă.",
  132005: "Textul șablonului completat este prea lung.",
  132007: "Șablonul încalcă regulile WhatsApp.",
  132012: "Formatul variabilelor nu corespunde șablonului.",
  132015: "Șablonul este pus pe pauză de Meta din cauza calității scăzute.",
  132016: "Șablonul a fost dezactivat de Meta din cauza calității scăzute.",
  133010: "Numărul de telefon nu este înregistrat la WhatsApp Cloud API. Reconectează WhatsApp în Setări → Integrări.",
  135000: "WhatsApp nu a putut trimite mesajul. Încearcă din nou.",
};

const BY_SUBCODE: Record<number, string> = {
  2388023: "Un șablon cu acest nume este în curs de ștergere. Alege alt nume sau încearcă peste 4 săptămâni.",
  2388024: "Există deja un șablon cu acest nume în limba română.",
  2388019: "Ai atins numărul maxim de șabloane al contului WhatsApp Business.",
  2388040: "Un câmp al șablonului depășește lungimea permisă.",
  2388047: "Antetul șablonului are un format invalid.",
  2388072: "Textul șablonului are un format invalid.",
  2388073: "Footerul șablonului are un format invalid.",
  2388293: "Șablonul are prea multe variabile față de lungimea textului. Scrie o propoziție mai lungă în jurul variabilelor.",
  2388299: "Variabilele nu pot fi la începutul sau la sfârșitul textului.",
  2593002: "Șablonul nu poate fi șters acum. Încearcă din nou.",
};

const FALLBACK = "WhatsApp a respins cererea.";

/** Mesajul în română pentru o eroare Meta, urmat de codul erorii. */
export function whatsappMetaErrorMessage(e: MetaErrorInfo): string {
  const text = (e.subcode != null && BY_SUBCODE[e.subcode]) || (e.code != null && BY_CODE[e.code]) || FALLBACK;
  if (e.code == null) return text;
  return `${text} (cod ${e.code}${e.subcode != null ? `/${e.subcode}` : ""})`;
}

type Rec = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);

/** Corpul unei erori Graph (`{ error: { code, error_subcode } }`) → cod și subcod. Nu păstrează textul Meta. */
export function parseMetaError(body: unknown): MetaErrorInfo {
  const err = body && typeof body === "object" ? ((body as Rec)["error"] as Rec | undefined) : undefined;
  if (!err || typeof err !== "object") return { code: null, subcode: null };
  return { code: num(err["code"]), subcode: num(err["error_subcode"]) };
}

/** Eroarea unui mesaj eșuat, din `status_errors` salvat de webhook (`[{ code, title }]`). */
export function whatsappStatusErrorMessage(errors: unknown): string | null {
  const first = Array.isArray(errors) ? (errors[0] as Rec | undefined) : undefined;
  if (!first || typeof first !== "object") return null;
  return whatsappMetaErrorMessage({ code: num(first["code"]), subcode: null });
}
