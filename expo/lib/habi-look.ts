// How Habi looks on the phone: the same list of models, colours and faces as the site (src/lib/habi/habi-look.ts,
// compared in lib/habi-look.test.ts), and the pure rules around the choice. No React Native imports: `bun test`.

/** The models, in the approved model's order (docs/model-habi.html). */
export const HABI_MODELS = { cls: "Clasic", cas: "Căsuță", blc: "Bloc", rot: "Rotund", pis: "Pisică", ast: "Astronaut" } as const;

/** The colours: name, gradient (light → dark), pastel shade and deep shade. */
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

/** The faces: `d` dark, `l` light. */
export const HABI_FACES = { d: "Închisă", l: "Deschisă" } as const;

export type HabiModel = keyof typeof HABI_MODELS;
export type HabiColor = keyof typeof HABI_COLORS;
export type HabiFace = keyof typeof HABI_FACES;
export type HabiLook = { m: HabiModel; c: HabiColor; f: HabiFace };
/** Greets once, waits, thinks, glad. */
export type HabiState = "hi" | "idle" | "think" | "ok";

export const HABI_MODEL_KEYS = Object.keys(HABI_MODELS) as HabiModel[];
export const HABI_COLOR_KEYS = Object.keys(HABI_COLORS) as HabiColor[];
export const HABI_FACE_KEYS = Object.keys(HABI_FACES) as HabiFace[];

/** Standard Habi: Clasic, gold, dark face. */
export const HABI_STANDARD: HabiLook = Object.freeze({ m: "cls", c: "aur", f: "d" }) as HabiLook;

const has = <T extends string>(keys: readonly T[], value: unknown): value is T => typeof value === "string" && (keys as readonly string[]).includes(value);

/** The choice when all three values are from the list, else null. */
export function parseHabiLook(input: unknown): HabiLook | null {
  if (!input || typeof input !== "object") return null;
  const row = input as Record<string, unknown>;
  const { m, c, f } = row;
  return has(HABI_MODEL_KEYS, m) && has(HABI_COLOR_KEYS, c) && has(HABI_FACE_KEYS, f) ? { m, c, f } : null;
}

/** A missing or unknown value is standard Habi. */
export function habiLookOr(input: unknown): HabiLook {
  return parseHabiLook(input) ?? HABI_STANDARD;
}

export function sameHabiLook(a: HabiLook, b: HabiLook): boolean {
  return a.m === b.m && a.c === b.c && a.f === b.f;
}

/** „Clasic, auriu”: under the preview and for the screen reader. */
export function habiLookName(look: HabiLook): string {
  return `${HABI_MODELS[look.m]}, ${HABI_COLORS[look.c].name.toLowerCase()}`;
}

/** „Surprinde-mă”: one from the list at random. */
export function randomHabiLook(random: () => number = Math.random): HabiLook {
  const pick = <T>(keys: readonly T[]): T => keys[Math.min(keys.length - 1, Math.floor(random() * keys.length))] as T;
  return { m: pick(HABI_MODEL_KEYS), c: pick(HABI_COLOR_KEYS), f: random() < 0.5 ? "d" : "l" };
}

/**
 * The pastel parts (ears, arms): the model's `color-mix(light var(--hm), a)`, 100% in the dark appearance and 25% in the light one.
 */
export function habiPastel(color: HabiColor, dark: boolean): string {
  const { a, light } = HABI_COLORS[color];
  if (dark) return light;
  const part = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mixed = [0, 1, 2].map((i) => Math.round(part(light, i) * 0.25 + part(a, i) * 0.75));
  return `#${mixed.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

// ── The name ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The same rules as the site and the database (compared in lib/habi-name.test.ts): 2–16 letters, space or hyphen, a letter first. */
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

/** A letter typed as base + accent counts once; a phone without the conversion keeps what was typed. */
function composed(text: string): string {
  try {
    return text.normalize("NFC");
  } catch {
    return text;
  }
}

export type HabiNameCheck = { ok: true; name: string } | { ok: false; error: string };

/** What the agent typed → the name that is saved, or the message under the field. */
export function checkHabiName(input: unknown): HabiNameCheck {
  const name = typeof input === "string" ? composed(input).trim() : "";
  const length = [...name].length;
  if (length < HABI_NAME_MIN) return { ok: false, error: HABI_NAME_ERRORS.short };
  if (!HABI_NAME_SHAPE.test(name)) return { ok: false, error: HABI_NAME_ERRORS.letters };
  if (length > HABI_NAME_MAX) return { ok: false, error: HABI_NAME_ERRORS.long };
  return { ok: true, name };
}

/** A missing, empty or unfit value is „Habi”. */
export function habiNameOr(input: unknown): string {
  const check = checkHabiName(input);
  return check.ok ? check.name : HABI_DEFAULT_NAME;
}

/** What is sent to the CRM: `null` for „Habi”. */
export function habiNameColumn(name: string): string | null {
  return name === HABI_DEFAULT_NAME ? null : name;
}

// ── What the phone keeps ────────────────────────────────────────────────────────────────────────────────────────

/** What the CRM says with the profile; missing on a server older than the field. */
export type ServerHabi = { m?: unknown; c?: unknown; f?: unknown; asked?: unknown; name?: unknown } | null | undefined;

/** What the phone knows about the signed-in account's Habi. */
export type MyHabi = {
  look: HabiLook;
  /** The name the account gave its assistant; „Habi” when none, and always on a server older than the field. */
  name: string;
  /** The CRM told this phone the name at least once: only then can a name be chosen and sent. */
  named: boolean;
  /** The account already answered „Alege-ți asistentul”, here or on the site. */
  asked: boolean;
  /** The CRM has told this phone about the choice at least once; false on an older server, where nothing can be saved. */
  known: boolean;
};

export const HABI_UNKNOWN: MyHabi = { look: HABI_STANDARD, name: HABI_DEFAULT_NAME, named: false, asked: false, known: false };

/** `n`: the name, written only when the CRM knows about names. */
type Kept = { u?: unknown; m?: unknown; c?: unknown; f?: unknown; n?: unknown; asked?: unknown; here?: unknown };

function kept(raw: string | null | undefined, userId: string | null | undefined): Kept | null {
  if (!raw || !userId) return null;
  try {
    const value = JSON.parse(raw) as Kept | null;
    return value && typeof value === "object" && value.u === userId ? value : null;
  } catch {
    return null;
  }
}

/** The kept choice of this account; another account's, or nothing kept, is standard Habi and not known. */
export function readHabi(raw: string | null | undefined, userId: string | null | undefined): MyHabi {
  const value = kept(raw, userId);
  if (!value) return HABI_UNKNOWN;
  return { look: habiLookOr(value), name: habiNameOr(value.n), named: typeof value.n === "string", asked: value.asked === true || value.here === true, known: true };
}

/** What is written on the phone, with the account it belongs to. `here`: answered on this phone while the save did not get through. */
export function writeHabi(userId: string, look: HabiLook, asked: boolean, here = false, name?: string): string {
  return JSON.stringify({ u: userId, m: look.m, c: look.c, f: look.f, ...(name === undefined ? {} : { n: habiNameOr(name) }), asked, ...(here ? { here: true } : {}) });
}

/**
 * What to keep after the CRM answered with the profile. A server without the field changes nothing (standard Habi on
 * a phone that never heard of a choice), and an answer without the name (a server older than names) is „Habi” with
 * nothing to choose. An answer given on this phone that never reached the CRM is not asked again.
 */
export function keepServerHabi(raw: string | null, userId: string, server: ServerHabi): string | null {
  if (!server || typeof server !== "object") return raw;
  const before = kept(raw, userId);
  const here = before?.here === true && server.asked !== true;
  return writeHabi(userId, habiLookOr(server), server.asked === true || here, here, typeof server.name === "string" ? server.name : undefined);
}

// ── „Alege-ți asistentul” ───────────────────────────────────────────────────────────────────────────────────────

/** Acasă: the only screen the question appears on, so a screen opened from a link is not interrupted. */
export const HABI_CHOOSE_PATH = "/";

/**
 * Whether „Alege-ți asistentul” appears now: once per account, on Acasă, for an agency account whose agency has the
 * assistant on. Never for the platform administrator's interface, never in an app opened from a notification (it waits
 * for the next opening), never before the CRM said whether the account already answered.
 */
export function mustChooseHabi(input: {
  habi: MyHabi;
  workspace: "agency" | "platform";
  hasAgency: boolean;
  /** `null` while the CRM has not said yet. */
  assistantOn: boolean | null;
  openedFromNotification: boolean;
  /** Whether the phone has finished finding out how it was opened. */
  launchChecked: boolean;
  pathname: string;
}): boolean {
  if (!input.habi.known || input.habi.asked) return false;
  if (input.workspace !== "agency" || !input.hasAgency) return false;
  if (input.assistantOn !== true) return false;
  if (!input.launchChecked || input.openedFromNotification) return false;
  return (input.pathname.replace(/\/+$/, "") || "/") === HABI_CHOOSE_PATH;
}

/** `name`: already checked with `checkHabiName`; left out, the saved name stays (and nothing about names is sent). */
export type HabiSave = { kind: "look"; look: HabiLook; first: boolean; name?: string } | { kind: "standard"; name?: string } | { kind: "later" };

/** What the phone shows at once for a save, before the CRM answers. A name is shown only where the CRM knows about names. */
export function habiAfterSave(save: HabiSave, before: MyHabi): MyHabi {
  const { named } = before;
  if (save.kind === "later") return { look: before.look, name: before.name, named, asked: true, known: true };
  const name = named && save.name !== undefined ? habiNameOr(save.name) : before.name;
  return { look: save.kind === "look" ? save.look : HABI_STANDARD, name, named, asked: true, known: true };
}

/** What `saveMobileHabiLook` gets: the name only where the CRM knows about names, so an older server is sent what it always was. */
export function habiSaveRequest(save: HabiSave, named: boolean): { kind: "look" | "standard" | "later"; m?: HabiModel; c?: HabiColor; f?: HabiFace; first?: boolean; name?: string | null } {
  if (save.kind === "later") return { kind: "later" };
  const name = named && save.name !== undefined ? { name: habiNameColumn(habiNameOr(save.name)) } : {};
  return save.kind === "look" ? { kind: "look", m: save.look.m, c: save.look.c, f: save.look.f, first: save.first, ...name } : { kind: "standard", ...name };
}

export const HABI_CHOOSE_TITLE = "Alege-ți asistentul";
export const HABI_CHOOSE_HINT = "Îl schimbi oricând din Cont.";
/** Where a name can be chosen as well. */
export const HABI_CHOOSE_HINT_NAMED = "Numele și aspectul se schimbă oricând din Cont.";
export const HABI_NAME_HEADING = "Numele";
export const HABI_CHOOSE_YES = "Așa îl vreau";
export const HABI_CHOOSE_RANDOM = "Surprinde-mă";
export const HABI_CHOOSE_LATER = "Îl aleg mai târziu";
export const HABI_MINE = "Asistentul meu";
export const HABI_MINE_HINT = "Îl vezi doar tu. Colegii și-l aleg pe al lor.";
export const HABI_SAVE = "Salvează";
export const HABI_SAVED = "Salvat";
export const HABI_SAVING = "Se salvează…";
export const HABI_BACK_TO_STANDARD = "Revino la Habi standard";
export const HABI_SAVE_ERROR = "Alegerea nu a putut fi salvată. Îl poți alege oricând din Cont.";
export const HABI_SAVE_RETRY = "Alegerea nu a putut fi salvată. Verifică internetul și încearcă din nou.";

/** What Habi says on the choosing screen, as in the model. */
export const HABI_SAYS = "Salut! Sunt Habi, asistentul tău. Cum vrei să arăt?";
/** With the name section: what it says at every letter. A field that is empty or unfit shows „Habi”. */
export function habiChooseSay(typed: string): string {
  return `Salut! Sunt ${habiNameOr(typed)}. Cum vrei să mă cheme și cum să arăt?`;
}

// ── Motion, as the model's keyframes ────────────────────────────────────────────────────────────────────────────

export const HABI_MOTION = {
  /** Up 4 units and back, 3.4 s; the star turns on the same beat. */
  bob: { ms: 3400, rise: 4, starScale: 0.2, starTurn: 45 },
  /** The eyes close for a blink once every 5 s. */
  blink: { ms: 5000, closed: 0.1, shut: 125 },
  /** The arm waves six half-swings of 0.45 s to -28°. */
  wave: { ms: 450, swings: 6, turn: -28 },
  /** Two jumps of 0.6 s, 16 units up at 40%. */
  jump: { ms: 600, times: 2, rise: 16, top: 0.4 },
  /** Three dots, one after another: 7 units up at 30% of a second, each 0.16 s after the one before. */
  think: { ms: 1000, rise: 7, top: 0.3, back: 0.6, gap: 0.16 },
  /** How long Habi stays glad after a save or a finished action. */
  joyMs: 1400,
} as const;

/** Whether Habi moves at all: never with „Reducere mișcare”, never in a list of options. */
export function habiMoves(reduceMotion: boolean, still: boolean): boolean {
  return !reduceMotion && !still;
}

/** A thinking dot's lift (0 to 1) at `t` (0 to 1 of the second), for dot `i`. */
export function thinkLift(t: number, i: number): number {
  "worklet";
  const local = (((t - i * 0.16) % 1) + 1) % 1;
  if (local >= 0.6) return 0;
  const p = local < 0.3 ? local / 0.3 : 1 - (local - 0.3) / 0.3;
  // ease-in-out
  return p * p * (3 - 2 * p);
}
