/**
 * HB2 — cum arată Habi: singura listă de modele, culori și fețe, cu regulile pure din jurul ei.
 * Fără importuri, ca să poată fi folosită la fel de server, de platforma web și de aplicația de telefon.
 * Valorile sunt cele din `docs/model-habi.html` (obiectele `M` și `C`); cheile scurte se salvează în baza de date.
 */

/** Modelele, în ordinea din model. */
export const HABI_MODELS = { cls: "Clasic", cas: "Căsuță", blc: "Bloc", rot: "Rotund", pis: "Pisică", ast: "Astronaut" } as const;

/** Culorile: nume, gradient (deschis → închis), nuanța pastel și nuanța închisă. */
export const HABI_COLORS = {
  aur: { name: "Auriu", a: "#ffd98a", b: "#c08a2c", light: "#fff1cf", deep: "#8a5a10" },
  vio: { name: "Violet", a: "#b9a2ff", b: "#6d3fe0", light: "#ddd0ff", deep: "#5b2fd0" },
  alb: { name: "Albastru", a: "#8cc8ff", b: "#2563d6", light: "#d2e8ff", deep: "#1c4fb0" },
  tur: { name: "Turcoaz", a: "#7be3de", b: "#0b8a92", light: "#d0f6f3", deep: "#08686f" },
  ver: { name: "Verde", a: "#8fe3a0", b: "#23904a", light: "#d7f6dd", deep: "#196e38" },
  cor: { name: "Coral", a: "#ffb08a", b: "#dc4b22", light: "#ffe0d1", deep: "#a93310" },
  roz: { name: "Roz", a: "#ffabd3", b: "#cb3482", light: "#ffdcec", deep: "#a02264" },
  gri: { name: "Grafit", a: "#8fa6ba", b: "#2f475c", light: "#dbe4ec", deep: "#24384a" },
} as const;

/** Fețele: `d` închisă, `l` deschisă. */
export const HABI_FACES = { d: "Închisă", l: "Deschisă" } as const;

export type HabiModel = keyof typeof HABI_MODELS;
export type HabiColor = keyof typeof HABI_COLORS;
export type HabiFace = keyof typeof HABI_FACES;
export type HabiLook = { m: HabiModel; c: HabiColor; f: HabiFace };

export const HABI_MODEL_KEYS = Object.keys(HABI_MODELS) as HabiModel[];
export const HABI_COLOR_KEYS = Object.keys(HABI_COLORS) as HabiColor[];
export const HABI_FACE_KEYS = Object.keys(HABI_FACES) as HabiFace[];

/** Habi standard: Clasic, auriu, fața închisă. Site-ul public îl arată mereu pe acesta. */
export const HABI_STANDARD: HabiLook = Object.freeze({ m: "cls", c: "aur", f: "d" }) as HabiLook;

/** Stările robotului: salută o dată, așteaptă, se gândește, bucuros. */
export type HabiState = "hi" | "idle" | "think" | "ok";

const has = <T extends string>(keys: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (keys as readonly string[]).includes(value);

/** Alegerea validă sau `null`: toate cele trei valori trebuie să fie din listă. */
export function parseHabiLook(input: unknown): HabiLook | null {
  if (!input || typeof input !== "object") return null;
  const row = input as Record<string, unknown>;
  const m = row["m"] ?? row["model"];
  const c = row["c"] ?? row["color"];
  const f = row["f"] ?? row["face"];
  return has(HABI_MODEL_KEYS, m) && has(HABI_COLOR_KEYS, c) && has(HABI_FACE_KEYS, f) ? { m, c, f } : null;
}

/** O valoare lipsă sau necunoscută înseamnă Habi standard. */
export function habiLookOr(input: unknown): HabiLook {
  return parseHabiLook(input) ?? HABI_STANDARD;
}

export function sameHabiLook(a: HabiLook, b: HabiLook): boolean {
  return a.m === b.m && a.c === b.c && a.f === b.f;
}

/** „Clasic, auriu” — numele citit sub previzualizare și de cititorul de ecran. */
export function habiLookName(look: HabiLook): string {
  return `${HABI_MODELS[look.m]}, ${HABI_COLORS[look.c].name.toLowerCase()}`;
}

/** „Surprinde-mă”: o alegere la întâmplare din listă; `random` e injectat ca să poată fi testat. */
export function randomHabiLook(random: () => number = Math.random): HabiLook {
  const pick = <T>(keys: readonly T[]): T => keys[Math.min(keys.length - 1, Math.floor(random() * keys.length))] as T;
  return { m: pick(HABI_MODEL_KEYS), c: pick(HABI_COLOR_KEYS), f: random() < 0.5 ? "d" : "l" };
}

/**
 * NU1 — numele asistentului. Gol înseamnă „Habi”. Regulile sunt aceleași în baza de date (constrângerea
 * `user_habi_looks_name_check`), pe server și pe ecran: 2–16 caractere după tăierea spațiilor de la capete,
 * doar litere (și cu diacritice), spațiu sau cratimă, prima fiind o literă.
 */
export const HABI_DEFAULT_NAME = "Habi";
export const HABI_NAME_MIN = 2;
export const HABI_NAME_MAX = 16;
export const HABI_NAME_SUGGESTIONS = [HABI_DEFAULT_NAME, "Max", "Sofia", "Robi"] as const;
export const HABI_NAME_ERRORS = {
  short: "Scrie cel puțin 2 litere.",
  long: "Cel mult 16 caractere.",
  letters: "Folosește doar litere, spațiu sau cratimă.",
} as const;
const HABI_NAME_SHAPE = /^\p{L}[\p{L} -]*$/u;

export type HabiNameCheck = { ok: true; name: string } | { ok: false; error: string };

/** Numele scris de utilizator → numele salvat, sau mesajul de sub câmp. */
export function checkHabiName(input: unknown): HabiNameCheck {
  const name = typeof input === "string" ? input.normalize("NFC").trim() : "";
  const length = [...name].length;
  if (length < HABI_NAME_MIN) return { ok: false, error: HABI_NAME_ERRORS.short };
  if (!HABI_NAME_SHAPE.test(name)) return { ok: false, error: HABI_NAME_ERRORS.letters };
  if (length > HABI_NAME_MAX) return { ok: false, error: HABI_NAME_ERRORS.long };
  return { ok: true, name };
}

/** Singurul loc care dă numele: o valoare lipsă, goală sau nevalidă înseamnă „Habi”. */
export function habiNameOr(input: unknown): string {
  const check = checkHabiName(input);
  return check.ok ? check.name : HABI_DEFAULT_NAME;
}

/** Ce se scrie în coloana `name`: `null` pentru „Habi”, ca numele standard să nu ocupe un rând anume. */
export function habiNameColumn(name: string): string | null {
  return name === HABI_DEFAULT_NAME ? null : name;
}

/** Ce știe platforma despre alegerea utilizatorului conectat. */
export type HabiChoice = {
  look: HabiLook;
  /** Numele ales; „Habi” când nu a ales unul. */
  name: string;
  /** Utilizatorul a răspuns deja la „Alege-ți asistentul” (a ales sau a amânat). */
  asked: boolean;
  /** Momentul alegerii, sau `null` când nu a ales nimic. */
  chosenAt: string | null;
};

export const HABI_NO_CHOICE: HabiChoice = { look: HABI_STANDARD, name: HABI_DEFAULT_NAME, asked: false, chosenAt: null };
/** Când alegerea nu se poate citi (eroare, acces temporar în contul altcuiva): standard și fără întrebare. */
export const HABI_SILENT: HabiChoice = { look: HABI_STANDARD, name: HABI_DEFAULT_NAME, asked: true, chosenAt: null };

/** Rândul din baza de date → alegerea afișată. Fără rând: nu a fost întrebat încă. */
export function habiChoiceFromRow(row: { model?: unknown; color?: unknown; face?: unknown; name?: unknown; chosen_at?: unknown } | null | undefined): HabiChoice {
  if (!row) return HABI_NO_CHOICE;
  return { look: habiLookOr(row), name: habiNameOr(row.name), asked: true, chosenAt: typeof row.chosen_at === "string" ? row.chosen_at : null };
}

/** Pagina pe care apare întrebarea: numai Acasă, ca un link deschis direct să nu fie întrerupt. */
export const HABI_CHOOSE_PATH = "/app";

/**
 * Ecranul „Alege-ți asistentul” apare o singură dată, după pașii obligatorii, pe Acasă,
 * numai cu asistentul pornit pe agenție și niciodată când un superadmin lucrează în contul altcuiva.
 */
export function mustChooseHabi(input: {
  asked: boolean;
  /** Răspunsul a fost dat în această sesiune (și când salvarea a dat eroare). */
  answeredHere: boolean;
  assistantOn: boolean;
  assistantLoading: boolean;
  impersonating: boolean;
  hasAgency: boolean;
  pathname: string;
}): boolean {
  if (input.asked || input.answeredHere) return false;
  if (input.impersonating || !input.hasAgency) return false;
  if (input.assistantLoading || !input.assistantOn) return false;
  return input.pathname.replace(/\/+$/, "") === HABI_CHOOSE_PATH;
}

/**
 * Ce trimite interfața la salvare: alegerea, „standard” sau „mai târziu”.
 * `name` lipsă = numele salvat rămâne (aplicația de telefon instalată nu îl trimite); `null` = din nou „Habi”;
 * un text = numele nou, deja verificat cu `checkHabiName`.
 */
export type HabiSaveInput =
  | { kind: "look"; look: HabiLook; first: boolean; name?: string | null }
  | { kind: "standard"; name?: string | null }
  | { kind: "later" };

/** Cheia locală care ține minte răspunsul când salvarea nu a reușit, ca întrebarea să nu se repete pe acest dispozitiv. */
export function habiAskedKey(userId: string): string {
  return `habitoo:habi-asked:${userId}`;
}
