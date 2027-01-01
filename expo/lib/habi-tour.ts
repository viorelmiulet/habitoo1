// TR3 — „Turul cu Habi” on the phone: the texts, the parts and every rule, with no React Native imports (`bun test`).
// The texts, the parts and their order are the approved model's (docs/model-tur.md: `T`, `N`, `CH.tel`); each
// account's list is made from the real grid of Acasă (lib/home-grid.ts) and the bottom bar. The texts are fixed:
// the tour uses no credits and changes nothing.

import type { GridGroup } from "./home-grid";

/** The options' titles (`N` in the model), word for word. */
export const TOUR_NAMES = {
  habi: "Habi",
  pro: "Proprietăți",
  add: "Butonul „Adaugă”",
  lea: "Lead-uri",
  cli: "Clienți",
  ans: "Ansambluri",
  clip: "Clipurile mele",
  cal: "Calendar",
  con: "Contracte",
  col: "Colaborare",
  own: "Anunțuri particulari",
  acp: "ACP",
  stu: "Studio AI",
  pln: "Floor Planner",
  com: "Comisioane",
  rap: "Rapoarte",
  obi: "Obiective",
  set: "Setări agenție",
  usr: "Agenți",
  tic: "Tichetele mele",
  bel: "Setări notificări",
} as const;
export type TourKey = keyof typeof TOUR_NAMES;

/** What Habi says (`T` in the model), word for word. */
export const TOUR_TEXTS: Record<TourKey, string> = {
  habi: "Aici mă găsești. Întreabă-mă de anunțuri, clienți sau program. Când propun o schimbare, aștept aprobarea ta.",
  pro: "Anunțurile la care ai acces. De aici le modifici și le trimiți pe portaluri.",
  add: "Pornești un anunț, un client, un lead sau o vizionare, din orice pagină.",
  lea: "Cererile primite, pe etape: de la primul contact până la tranzacție.",
  cli: "Aici sunt contactele tale și cererile lor, adică ce caută fiecare.",
  ans: "Ansamblurile rezidențiale, cu apartamentele fiecăruia la un loc.",
  clip: "Istoricul clipurilor pe care le-ai făcut pentru anunțuri.",
  cal: "Vizionările, apelurile și întâlnirile tale, pe zile și pe săptămâni.",
  con: "Pregătești contractul, îl trimiți la semnat și vezi cine a semnat.",
  col: "Ofertele altor agenții deschise la colaborare, cu comisionul afișat.",
  own: "Anunțuri de la proprietari. Le imporți doar cu acordul lor, iar la tine ajung ca ciornă.",
  acp: "Compar proprietatea cu oferte asemănătoare și îți dau un interval de preț orientativ.",
  stu: "Îmbunătățești poze și faci clipuri sau imagini de promovare. Generarea folosește credite.",
  pln: "Din schița cadastrală iese un plan 3D al apartamentului.",
  com: "Comisioanele încasate și cele de încasat, cu export în Excel.",
  rap: "Lead-uri, conversie și activitate, pe perioada pe care o alegi.",
  obi: "Ținte lunare pentru un agent sau pentru toată agenția.",
  set: "Datele agenției, logo-ul, portalurile și abonamentul.",
  usr: "Inviți colegi și vezi portofoliul fiecăruia.",
  tic: "Ne scrii când ai o problemă și urmărești răspunsul.",
  bel: "Alegi ce alerte primești pe telefon.",
};

/** Which option of the tour stands for an item of the grid of Acasă, by the item's `key`. */
export const TOUR_OF_GRID: Record<string, TourKey> = {
  "habi": "habi",
  "developments": "ans",
  "clips": "clip",
  "calendar": "cal",
  "contracts": "con",
  "collaboration": "col",
  "owner-listings": "own",
  "acp": "acp",
  "studio": "stu",
  "floor-planner": "pln",
  "commissions": "com",
  "reports": "rap",
  "goals": "obi",
  "agency-settings": "set",
  "team": "usr",
  "tickets": "tic",
  "notification-settings": "bel",
};

/** The round „+” of the bottom bar, which is not a tab. */
export const TOUR_BAR_PLUS = "plus";
/** Which option stands for an item of the bottom bar, by the tab's `name`. */
export const TOUR_OF_BAR: Record<string, TourKey> = { properties: "pro", [TOUR_BAR_PLUS]: "add", leads: "lea", clients: "cli" };
/** Acasă is where the tour stands, so the model does not point at its own tab. */
export const TOUR_BAR_SKIPPED: readonly string[] = ["index"];

export type TourPartId = "pornire" | "proprietati" | "organizare" | "piata" | "cont";
/** `CH.tel` in the model: the part's title, its icon and its options, in order. */
export const TOUR_CHAPTERS: readonly { id: TourPartId; title: string; icon: TourKey; keys: readonly TourKey[] }[] = [
  { id: "pornire", title: "Pornire", icon: "habi", keys: ["habi", "pro", "add", "lea", "cli"] },
  { id: "proprietati", title: "Proprietăți", icon: "ans", keys: ["ans", "clip"] },
  { id: "organizare", title: "Organizare", icon: "cal", keys: ["cal", "con"] },
  { id: "piata", title: "Piață și marketing", icon: "own", keys: ["col", "own", "acp", "stu", "pln"] },
  { id: "cont", title: "Cont", icon: "set", keys: ["com", "rap", "obi", "set", "usr", "tic", "bel"] },
];

export type TourStep = {
  key: TourKey;
  title: string;
  text: string;
  /** An icon of the grid of Acasă, an item of the bottom bar, or Habi's bubble in the corner (HM2). */
  place: "grid" | "bar" | "corner";
  /** The grid item's `key` or the tab's `name`: what the screen marks as this step's target. */
  target: string;
};
export type TourPart = { id: TourPartId; title: string; icon: TourStep; steps: TourStep[] };

/** What the tour is made from: Habi's bubble, the grid as this account sees it, and the bottom bar. */
export type TourSource = {
  /** Whether the account has Habi's bubble in the corner (the assistant is on for the agency): the „Habi” option points at it. */
  corner: boolean;
  groups: readonly Pick<GridGroup, "items">[];
  /** The names of the tabs on the bar, with the „+”. */
  bar: readonly string[];
};

const isTourKey = (key: string | undefined): key is TourKey => typeof key === "string" && Object.prototype.hasOwnProperty.call(TOUR_NAMES, key);

/** Grid items and bar items the tour has no text or no part for. A new function must show up here in a test. */
export function itemsWithoutTour(source: TourSource): string[] {
  const placed = new Set<string>(TOUR_CHAPTERS.flatMap((chapter) => chapter.keys));
  const missing = (key: string | undefined) => !isTourKey(key) || !placed.has(key);
  const grid = source.groups.flatMap((group) => group.items).map((item) => item.key).filter((key) => missing(TOUR_OF_GRID[key]));
  const bar = source.bar.filter((name) => !TOUR_BAR_SKIPPED.includes(name) && missing(TOUR_OF_BAR[name]));
  return [...grid, ...bar];
}

/** The parts of the tour for one account: the model's order, with only what stands on its Acasă and its bar. */
export function buildPhoneTour(source: TourSource): TourPart[] {
  const targets = new Map<TourKey, { place: TourStep["place"]; target: string }>();
  // HM2: Habi is no longer an icon of the grid; its option shows the bubble's place, in the corner.
  if (source.corner) targets.set("habi", { place: "corner", target: "habi" });
  for (const item of source.groups.flatMap((group) => group.items)) {
    const key = TOUR_OF_GRID[item.key];
    if (key && !targets.has(key)) targets.set(key, { place: "grid", target: item.key });
  }
  for (const name of source.bar) {
    const key = TOUR_OF_BAR[name];
    if (key && !targets.has(key)) targets.set(key, { place: "bar", target: name });
  }
  const parts: TourPart[] = [];
  for (const chapter of TOUR_CHAPTERS) {
    const steps: TourStep[] = [];
    for (const key of chapter.keys) {
      const found = targets.get(key);
      if (found) steps.push({ key, title: TOUR_NAMES[key], text: TOUR_TEXTS[key], ...found });
    }
    const first = steps[0];
    if (!first) continue;
    parts.push({ id: chapter.id, title: chapter.title, icon: steps.find((step) => step.key === chapter.icon) ?? first, steps });
  }
  return parts;
}

export function tourStepCount(parts: readonly TourPart[]): number {
  return parts.reduce((sum, part) => sum + part.steps.length, 0);
}

/** „de” after numbers whose last two digits are 00 or 20–99 („20 de opțiuni”, „101 opțiuni”). */
function withDe(n: number): boolean {
  const last = Math.abs(n) % 100;
  return n !== 0 && (last === 0 || last >= 20);
}
/** „o opțiune”, „2 opțiuni”, „20 de opțiuni”. */
export function optionsLabel(n: number): string {
  if (n === 1) return "o opțiune";
  return `${n} ${withDe(n) ? "de " : ""}opțiuni`;
}

/** The first name, for the greeting. */
export function tourFirstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

/** The words of the first screen, the pause and the end, with the numbers of the real list. The same as on the site. */
export const tourCopy = {
  title: "Turul aplicației",
  hello: (firstName: string) => (firstName ? `Bună, ${firstName}! Facem un tur?` : "Bună! Facem un tur?"),
  again: "Continuăm turul?",
  done: "Gata, știi unde e tot",
  intro: (n: number) => `${n === 1 ? "Îți arăt o opțiune" : `Îți arăt pe rând cele ${optionsLabel(n)}`}. Te oprești când vrei, iar eu țin minte unde am rămas.`,
  outro: "Mă găsești în meniu. Poți relua orice parte de aici.",
  seen: "Văzut",
  start: "Începe turul",
  later: "Mai târziu",
  work: "Încep lucrul",
  next: "Înainte",
  prev: "Înapoi",
  stop: "Oprește turul",
  ask: "Am o întrebare",
  partDone: (title: string) => `${title}: gata`,
  partNext: (title: string, n: number) => `Mergem la „${title}”? ${n === 1 ? "Este o opțiune" : `Sunt ${optionsLabel(n)}`}.`,
  partCount: (i: number, n: number) => `${i} din ${n} părți`,
  stepCount: (i: number, n: number) => `${i} din ${n}`,
  go: "Continuăm",
  halt: "Mă opresc aici",
  /** The row in Cont. */
  menu: "Turul cu Habi",
  /** Above the message field of the conversation opened from the tour. */
  about: (title: string) => `Întrebi despre „${title}”. Când termini, apasă Înapoi și continuăm turul.`,
} as const;

/** What a screen reader hears for a step: the title and the text, once. */
export function tourSaid(title: string, text: string): string {
  return `${title}. ${text}`;
}

/** The question asked from the tour leaves on the usual way, with the option the tour stands at. The same as on the site. */
export function tourQuestion(optionTitle: string, question: string): string {
  return `Sunt în turul aplicației, la opțiunea „${optionTitle}”. ${question.trim()}`;
}

/* ---------- progress ---------- */

/** What the CRM said (`getMobileHabiTour`); `null` while it has not answered, or when it cannot (an older server). */
export type TourServer = { offer: boolean; done: readonly string[] } | null;

/** The parts seen to the end; a part this build does not know is ignored. */
export function tourPartsDone(parts: readonly TourPart[], done: readonly string[]): Set<TourPartId> {
  return new Set(parts.filter((part) => done.includes(part.id)).map((part) => part.id));
}

/** Where „Începe turul” begins: the first part not seen yet, else the first. */
export function tourStartPart(parts: readonly TourPart[], done: ReadonlySet<TourPartId>): number {
  const index = parts.findIndex((part) => !done.has(part.id));
  return index < 0 ? 0 : index;
}

/** The screen the tour stands on. */
export const TOUR_HOME = "/";
export function onTourHome(pathname: string): boolean {
  return (pathname.replace(/\/+$/, "") || "/") === TOUR_HOME;
}

/**
 * Whether the tour starts by itself: once per account, on Acasă, after „Alege-ți asistentul”. Never for the platform
 * administrator, never over the made-up records of the store screenshots, never when the CRM did not answer (an
 * older server knows nothing of the tour), and at most once per opening of the app.
 */
export function tourStartsItself(input: {
  server: TourServer;
  workspace: "agency" | "platform";
  /** The platform's administrator never sees the tour, in either interface. */
  platformAdmin: boolean;
  hasAgency: boolean;
  /** Whether the account has answered „Alege-ți asistentul”, or will not be asked (the assistant is off for the agency). */
  habiAnswered: boolean;
  /** The app was opened from a notification: the tour waits for the next opening, as „Alege-ți asistentul” does. */
  openedFromNotification: boolean;
  sample: boolean;
  pathname: string;
  hasSteps: boolean;
  /** The tour has already been opened since the app started. */
  shown: boolean;
}): boolean {
  if (!input.server || input.server.offer !== true) return false;
  if (!tourForAccount(input.workspace, input.platformAdmin) || !input.hasAgency) return false;
  if (!input.habiAnswered || input.openedFromNotification || input.sample) return false;
  if (!input.hasSteps || input.shown) return false;
  return onTourHome(input.pathname);
}

/** Whether the account has the tour at all, and „Turul cu Habi” in Cont: an agency account that is not the platform's administrator. */
export function tourForAccount(workspace: "agency" | "platform", platformAdmin: boolean | null | undefined): boolean {
  return workspace === "agency" && platformAdmin !== true;
}

/* ---------- where the highlight, the robot and the words stand (`place` in the model, the `tel` branches) ---------- */

export type TourBox = { x: number; y: number; w: number; h: number };
/** The pointing arm: up-left, up-right under an icon; down above the bottom bar. */
export type TourPoint = "ul" | "ur" | "d";
export type TourLayout = { spot: TourBox; robot: TourBox & { p: TourPoint }; say: { x: number; y: number } };

/** The guide's width on a phone, as in the model under 760 px; the height follows the drawing (130 × 160). */
export const TOUR_ROBOT = { w: 88, h: (88 * 160) / 130 } as const;
/** The words' plate: 352 pt wide, never closer than 12 pt to the screen's sides. */
export const TOUR_SAY_WIDTH = 352;
export const TOUR_EDGE = 12;
/** The room left under the grid while the tour runs, so the last icons can be brought up (the model's 420). */
export const TOUR_SCROLL_ROOM = 420;

export function tourSayWidth(width: number): number {
  return Math.max(0, Math.min(TOUR_SAY_WIDTH, width - 2 * TOUR_EDGE));
}
/** The tallest the plate may be; beyond it its text scrolls (a large text size). */
export function tourSayMaxHeight(height: number, top: number, bottom: number): number {
  return Math.max(120, height - top - bottom - 2 * TOUR_EDGE);
}

/** How far from the top of the scrolling area an icon is brought before Habi points at it (`show` in the model). */
export function tourScrollOffset(viewHeight: number): number {
  return Math.max(40, (viewHeight - 430) / 2 + 40);
}

const overlapY = (top: number, height: number, from: number, to: number) => Math.max(0, Math.min(top + height, to) - Math.max(top, from));

export function boxesOverlap(a: TourBox, b: TourBox): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function placePhoneTour(input: {
  /** The screen. */
  W: number;
  H: number;
  /** The status bar and the home indicator: nothing of the tour stands under them. */
  top?: number;
  bottom?: number;
  /** The option pointed at, in the screen's coordinates. */
  target: TourBox;
  /** The option is on the bottom bar or is the bubble in the corner: Habi stands above it and points down. */
  inBar: boolean;
  /** The plate's size, measured. */
  say: { w: number; h: number };
}): TourLayout {
  const { W, H } = input;
  const top = input.top ?? 0;
  const bottom = input.bottom ?? 0;
  const R = { x: input.target.x, y: input.target.y, w: input.target.w, h: Math.min(input.target.h, 120) };
  const { w, h } = TOUR_ROBOT;
  const k = w / 130;
  const P = 5;
  const left = Math.max(3, R.x - P);
  const spot = { x: left, y: R.y - P, w: Math.min(W - 3, R.x + R.w + P) - left, h: R.h + 2 * P };
  const cx = R.x + R.w / 2;
  const sw = input.say.w;
  const sh = input.say.h;
  let p: TourPoint;
  let x: number;
  let y: number;
  if (input.inBar) {
    p = "d";
    x = cx - 17 * k;
    y = R.y - P - 10 - h;
  } else {
    p = cx > W / 2 ? "ur" : "ul";
    if (cx - 2 * k + w > W - 8) p = "ur";
    if (cx - 128 * k < 8) p = "ul";
    x = cx - (p === "ur" ? 128 : 2) * k;
    y = R.y + R.h + P + 10;
  }
  x = Math.max(6, Math.min(x, W - w - 6));
  y = Math.max(top + 6, Math.min(y, H - bottom - h - 6));

  const lo = top + TOUR_EDGE;
  const hi = H - bottom - sh - TOUR_EDGE;
  // As in the model, but the option pointed at is never covered: the words would rather stand over Habi.
  const cost = (b: number) => {
    const onTarget = overlapY(b, sh, R.y - P, R.y + R.h + P);
    return (b < lo - 4 || b > hi + 4 ? 5000 : 0) + (onTarget > 0 ? 1000 + 3 * onTarget : 0) + overlapY(b, sh, y, y + h);
  };
  const tries = [p === "d" ? y - sh - 10 : hi, hi, y + h + 8, y - sh - 10, R.y - P - sh - 10, lo];
  let by = tries.reduce((best, candidate) => (cost(candidate) < cost(best) ? candidate : best));
  const bx = Math.max(TOUR_EDGE, Math.min((W - sw) / 2, W - sw - TOUR_EDGE));
  by = Math.max(lo, Math.min(by, Math.max(lo, hi)));
  return { spot, robot: { x, y, w, h, p }, say: { x: bx, y: by } };
}

/** The pause between parts (`brk` in the model): Habi stays where it is, glad, and the words stand beside it. */
export function placePhoneBreak(input: { W: number; H: number; top?: number; bottom?: number; robot: TourBox; say: { w: number; h: number } }): { robot: { x: number; y: number }; say: { x: number; y: number } } {
  const { W, H, robot } = input;
  const top = input.top ?? 0;
  const bottom = input.bottom ?? 0;
  const sw = input.say.w;
  const sh = input.say.h;
  const lo = top + TOUR_EDGE;
  const hi = Math.max(lo, H - bottom - sh - TOUR_EDGE);
  const low = robot.y > H / 2;
  const bx = Math.max(TOUR_EDGE, Math.min((W - sw) / 2, W - sw - TOUR_EDGE));
  const by = Math.max(lo, Math.min(low ? robot.y - sh - 10 : hi, hi));
  let ry = robot.y;
  if (!low && by < robot.y + robot.h) ry = Math.max(top + 6, by - robot.h - 8);
  if (low && by + sh > robot.y) ry = Math.min(H - bottom - robot.h - 6, by + sh + 8);
  return { robot: { x: robot.x, y: ry }, say: { x: bx, y: by } };
}

/** Which step a tap on the dimmed screen means: the option under the finger, if it is one of the tour's. */
export function tourStepAt(parts: readonly TourPart[], boxes: ReadonlyMap<string, TourBox>, point: { x: number; y: number }): { part: number; step: number } | null {
  for (let part = 0; part < parts.length; part++) {
    const steps = parts[part]?.steps ?? [];
    for (let step = 0; step < steps.length; step++) {
      const entry = steps[step];
      const box = entry ? boxes.get(`${entry.place}:${entry.target}`) : undefined;
      if (box && point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h) return { part, step };
    }
  }
  return null;
}

/** The pointing arm (`AR` in the model): the side it replaces, its line, its tip, the finger and how it nudges. */
export const TOUR_ARMS: Record<TourPoint, readonly [side: "L" | "R", d: string, x: number, y: number, fx: number, fy: number, px: number, py: number]> = {
  ul: ["L", "M39 111q-43 0-37-88", 2, 21, 0, -14, 0, -5],
  ur: ["R", "M91 111q43 0 37-88", 128, 21, 0, -14, 0, -5],
  d: ["L", "M39 111q-20 1-22 31", 17, 143, 0, 14, 0, 5],
};
/** Where the eyes look while Habi points: up, or down at the bar. */
export function tourGaze(point: TourPoint): { x: number; y: number } {
  return { x: 0, y: point === "d" ? 4 : -5 };
}
/** The model's motion: the arm nudges once a second; the highlight and Habi move in 0.5 s and 0.6 s on its curves. */
export const TOUR_MOTION = {
  nudgeMs: 1000,
  spotMs: 500,
  spotCurve: [0.3, 1, 0.4, 1],
  robotMs: 600,
  robotCurve: [0.35, 1.2, 0.45, 1],
  sayMs: 350,
  sayDelay: 120,
  sayCurve: [0.2, 1.2, 0.4, 1],
  sayFrom: { scale: 0.94, y: 8 },
} as const;

/** The dimmed ground and the ring around the option, in each appearance, as in the model. */
export const TOUR_PAINT = {
  dark: { dim: "#07101a94", ring: "#d6a85a", ok: "#6fcf9f" },
  light: { dim: "#0e1e2b70", ring: "#a8782c", ok: "#1b7a51" },
} as const;
