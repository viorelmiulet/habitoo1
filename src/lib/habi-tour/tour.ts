/**
 * TR1 — Turul aplicației ghidat de Habi, pe web: textele, părțile și regulile, fără nicio dependență de pagină.
 * Textele, părțile și ordinea sunt cele din modelul aprobat (`docs/model-tur.md`: `T`, `N`, `CH.web`);
 * lista fiecărui utilizator se face însă din meniul lui real. Textele sunt fixe: turul nu consumă credite.
 */

/** Titlurile opțiunilor (`N` din model), cuvânt cu cuvânt. */
export const TOUR_NAMES = {
  hom: "Acasă",
  habi: "Habi",
  wha: "WhatsApp",
  q: "Căutarea",
  add: "Butonul „Adaugă”",
  bell: "Notificările",
  pro: "Proprietăți",
  ans: "Ansambluri",
  lea: "Lead-uri",
  cli: "Clienți",
  mat: "Matching",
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
  usr: "Agenți",
  tic: "Tichetele mele",
  set: "Setări agenție",
} as const;
export type TourKey = keyof typeof TOUR_NAMES;

/** Replicile lui Habi (`T` din model), cuvânt cu cuvânt. */
export const TOUR_TEXTS: Record<TourKey, string> = {
  hom: "De aici începi ziua: lead-urile fără răspuns, vizionările de azi și ce ai de semnat.",
  habi: "Aici mă găsești. Întreabă-mă de anunțuri, clienți sau program. Când propun o schimbare, aștept aprobarea ta.",
  wha: "Conversațiile tale cu clienții, chiar și cu numerele care nu sunt încă în CRM.",
  q: "Scrii un nume, un telefon sau un cod de anunț și găsești în tot CRM-ul.",
  add: "Pornești un anunț, un client, un lead sau o vizionare, din orice pagină.",
  bell: "Numărul îți arată câte alerte nu ai citit.",
  pro: "Anunțurile la care ai acces. De aici le modifici și le trimiți pe portaluri.",
  ans: "Ansamblurile rezidențiale, cu apartamentele fiecăruia la un loc.",
  lea: "Cererile primite, pe etape: de la primul contact până la tranzacție.",
  cli: "Aici sunt contactele tale și cererile lor, adică ce caută fiecare.",
  mat: "Pun cererile clienților lângă anunțuri și îți arăt ce se potrivește, cu scor și motive.",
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
  usr: "Inviți colegi și vezi portofoliul fiecăruia.",
  tic: "Ne scrii când ai o problemă și urmărești răspunsul.",
  set: "Datele agenției, logo-ul, portalurile și abonamentul.",
};

/** Agentul nu are „Setări agenție”: în locul ei vede „Profilul meu”, cu textul lui. */
export const TOUR_PROFILE_LABEL = "Profilul meu";
export const TOUR_PROFILE_TEXT = "Datele tale, notificările și asistentul Habi.";

/** Opțiunile care nu sunt rânduri de meniu: rândul „Habi” și cele trei din bara de sus. */
export const TOUR_TOP_KEYS = ["q", "add", "bell"] as const;

export type TourPartId = "pornire" | "vanzari" | "organizare" | "piata" | "cont";
/** `CH.web` din model: titlul părții, iconița ei și opțiunile, în ordine. */
export const TOUR_CHAPTERS: readonly { id: TourPartId; title: string; icon: TourKey; keys: readonly TourKey[] }[] = [
  { id: "pornire", title: "Pornire", icon: "hom", keys: ["hom", "habi", "wha", "q", "add", "bell"] },
  { id: "vanzari", title: "Vânzări", icon: "pro", keys: ["pro", "ans", "lea", "cli", "mat", "clip"] },
  { id: "organizare", title: "Organizare", icon: "cal", keys: ["cal", "con"] },
  { id: "piata", title: "Piață și marketing", icon: "own", keys: ["col", "own", "acp", "stu", "pln"] },
  { id: "cont", title: "Cont", icon: "set", keys: ["com", "rap", "obi", "usr", "tic", "set"] },
];

export type TourStep = {
  key: TourKey;
  title: string;
  text: string;
  /** Rând din meniu (și rândul „Habi”) sau element din bara de sus. */
  place: "menu" | "top";
  /** Adresa paginii, pentru „Arată pagina”; lipsește la opțiunile care nu sunt pagini. */
  to?: string;
};
export type TourPart = { id: TourPartId; title: string; icon: TourKey; steps: TourStep[] };

/** Forma minimă a meniului: aceeași cu `NavGroup`, fără să lege acest fișier de componente. */
export type TourMenu = readonly { readonly items: readonly { readonly label: string; readonly to: unknown; readonly icon: string }[] }[];

function isTourKey(key: string): key is TourKey {
  return Object.prototype.hasOwnProperty.call(TOUR_NAMES, key);
}

/** Intrările din meniu pentru care turul nu are text sau loc într-o parte. O intrare nouă trebuie să apară aici într-un test. */
export function menuEntriesWithoutTour(menu: TourMenu): string[] {
  const placed = new Set<string>(TOUR_CHAPTERS.flatMap((chapter) => chapter.keys));
  return menu.flatMap((group) => group.items).filter((item) => !isTourKey(item.icon) || !placed.has(item.icon)).map((item) => item.label);
}

/**
 * Părțile turului pentru un utilizator: ordinea din model, dar numai cu ce are el în meniu.
 * `habi` spune dacă asistentul e pornit pe agenție; `top` care elemente există în bara de sus.
 */
export function buildTour(input: { menu: TourMenu; habi: boolean; top?: readonly TourKey[] }): TourPart[] {
  const rows = new Map<string, { label: string; to: string }>();
  for (const group of input.menu) for (const item of group.items) if (!rows.has(item.icon)) rows.set(item.icon, { label: item.label, to: String(item.to) });
  const top = new Set<string>(input.top ?? TOUR_TOP_KEYS);
  const parts: TourPart[] = [];
  for (const chapter of TOUR_CHAPTERS) {
    const steps: TourStep[] = [];
    for (const key of chapter.keys) {
      if (key === "habi") {
        if (input.habi) steps.push({ key, title: TOUR_NAMES[key], text: TOUR_TEXTS[key], place: "menu" });
        continue;
      }
      if ((TOUR_TOP_KEYS as readonly string[]).includes(key)) {
        if (top.has(key)) steps.push({ key, title: TOUR_NAMES[key], text: TOUR_TEXTS[key], place: "top" });
        continue;
      }
      const row = rows.get(key);
      if (!row) continue;
      const profile = key === "set" && row.label === TOUR_PROFILE_LABEL;
      steps.push({ key, title: row.label, text: profile ? TOUR_PROFILE_TEXT : TOUR_TEXTS[key], place: "menu", to: row.to });
    }
    const first = steps[0];
    if (!first) continue;
    parts.push({ id: chapter.id, title: chapter.title, icon: steps.some((step) => step.key === chapter.icon) ? chapter.icon : first.key, steps });
  }
  return parts;
}

export function tourStepCount(parts: readonly TourPart[]): number {
  return parts.reduce((sum, part) => sum + part.steps.length, 0);
}

/** „de” după numerele ale căror ultime două cifre sunt 00 sau 20–99 („20 de opțiuni”, „101 opțiuni”). */
function withDe(n: number): boolean {
  const last = Math.abs(n) % 100;
  return n !== 0 && (last === 0 || last >= 20);
}
/** „o opțiune”, „2 opțiuni”, „20 de opțiuni”. */
export function optionsLabel(n: number): string {
  if (n === 1) return "o opțiune";
  return `${n} ${withDe(n) ? "de " : ""}opțiuni`;
}

/** Textele ecranului de început, ale pauzei și ale finalului, cu numerele listei reale. */
export const tourCopy = {
  title: "Turul aplicației",
  hello: (firstName: string) => (firstName ? `Bună, ${firstName}! Facem un tur?` : "Bună! Facem un tur?"),
  again: "Continuăm turul?",
  done: "Gata, știi unde e tot",
  intro: (n: number) =>
    `${n === 1 ? "Îți arăt o opțiune" : `Îți arăt pe rând cele ${optionsLabel(n)}`}. Te oprești când vrei, iar eu țin minte unde am rămas.`,
  outro: "Mă găsești în meniu. Poți relua orice parte de aici.",
  seen: "Văzut",
  start: "Începe turul",
  later: "Mai târziu",
  work: "Încep lucrul",
  next: "Înainte",
  prev: "Înapoi",
  stop: "Oprește turul",
  page: "Arată pagina",
  /** Ghidul unei pagini (TR2): ultimul buton, venit din tur sau pornit singur, și închiderea. */
  pageBack: "Înapoi la meniu",
  pageDone: "Am înțeles",
  pageStop: "Închide ghidul",
  ask: "Am o întrebare",
  askLabel: "Întrebarea ta",
  askHint: "Ce vrei să știi?",
  askSend: "Întreabă",
  askWait: "Mă gândesc…",
  askFailed: "Nu am putut răspunde acum. Încearcă din nou din conversația cu mine.",
  askProposal: "Propunerea mea te așteaptă în conversația cu mine.",
  partDone: (title: string) => `${title}: gata`,
  partNext: (title: string, n: number) => `Mergem la „${title}”? ${n === 1 ? "Este o opțiune" : `Sunt ${optionsLabel(n)}`}.`,
  partCount: (i: number, n: number) => `${i} din ${n} părți`,
  stepCount: (i: number, n: number) => `${i} din ${n}`,
  go: "Continuăm",
  halt: "Mă opresc aici",
  row: "Vrei un tur? Ți-l fac eu.",
  rowStart: "Începe turul",
  rowClose: "Nu mai arăta",
  menu: "Turul cu Habi",
} as const;

/* ---------- progresul, pe server ---------- */

/** Turul 2.0 are identificatorul lui: pornește o dată și pentru cine a văzut turul vechi. */
export const TOUR_ID = "tur-web";
/** Rândul de pe Acasă, închis definitiv. */
export const TOUR_ROW_ID = "tur-web:rand";
export type TourProgressId = typeof TOUR_ID | typeof TOUR_ROW_ID | `${typeof TOUR_ID}:${TourPartId}`;
export function tourPartProgressId(part: TourPartId): TourProgressId {
  return `${TOUR_ID}:${part}`;
}
export const TOUR_PROGRESS_IDS = [TOUR_ID, TOUR_ROW_ID, "tur-web:pornire", "tur-web:vanzari", "tur-web:organizare", "tur-web:piata", "tur-web:cont"] as const satisfies readonly TourProgressId[];

export type TourProgressRow = { guide_id: string; status: string };

/** Părțile văzute până la capăt, pe orice calculator. */
export function tourPartsDone(progress: readonly TourProgressRow[]): Set<TourPartId> {
  const done = new Set<TourPartId>();
  for (const chapter of TOUR_CHAPTERS) {
    if (progress.some((row) => row.guide_id === tourPartProgressId(chapter.id) && row.status === "completed")) done.add(chapter.id);
  }
  return done;
}

/** Pagina pe care pornește singur turul. */
export const TOUR_HOME = "/app";

/**
 * Ce face platforma la intrarea pe Acasă:
 * - `auto`: turul pornește singur, o singură dată pe utilizator (și pentru cei care au văzut turul vechi);
 * - `row`: cine a oprit ghidurile automate vede numai rândul „Vrei un tur? Ți-l fac eu.”;
 * - `none`: nimic.
 * „Mai târziu” lasă o înregistrare, deci turul nu mai pornește singur.
 */
export function tourOffer(input: {
  /** Progresul citit de pe server; `null` cât nu a sosit sau la eroare. */
  state: { autoStart: boolean; progress: readonly TourProgressRow[] } | null;
  pathname: string;
  /** Cont cu profil, în agenție, nu intrat în contul altcuiva. */
  eligible: boolean;
  /** Turul are cel puțin o opțiune de arătat. */
  hasSteps: boolean;
}): "auto" | "row" | "none" {
  if (!input.state || !input.eligible || !input.hasSteps) return "none";
  if (input.pathname.replace(/\/+$/, "") !== TOUR_HOME) return "none";
  const has = (id: string) => input.state?.progress.some((row) => row.guide_id === id) === true;
  if (has(TOUR_ID)) return "none";
  if (input.state.autoStart) return "auto";
  return has(TOUR_ROW_ID) ? "none" : "row";
}

/** „fă-mi un tur”, scris lui Habi: o comandă a ecranului, nu o întrebare pentru model. */
export function isTourRequest(text: string): boolean {
  const plain = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (plain === "" || plain.length > 48) return false;
  return /^(habi )?(te rog )?(fa mi|arata mi|vreau|as vrea|porneste|reia|da mi)( si mie)? (un tur|turul|un tur al aplicatiei|turul aplicatiei|turul cu habi|un tur cu habi|un tur al platformei|turul platformei)( te rog)?$/.test(plain);
}

/** Întrebarea din tur pleacă pe calea obișnuită, împreună cu opțiunea la care e turul. */
export function tourQuestion(optionTitle: string, question: string): string {
  return `Sunt în turul aplicației, la opțiunea „${optionTitle}”. ${question.trim()}`;
}

/* ---------- unde stau zona evidențiată, robotul și replica (`place` din model) ---------- */

export type TourBox = { x: number; y: number; w: number; h: number };
/** Brațul care arată: stânga, sus-stânga, sus-dreapta; în jos numai lângă bara de jos de pe telefon. */
export type TourPoint = "l" | "ul" | "ur" | "d";
export type TourLayout = { spot: TourBox; robot: TourBox & { p: TourPoint }; say: { x: number; y: number } };

export const TOUR_NARROW = 760;
/** Lățimea robotului-ghid: 122 px, sub 760 px 88 px; înălțimea urmează desenul (130 × 160). */
export function tourRobotSize(width: number): { w: number; h: number } {
  const w = width < TOUR_NARROW ? 88 : 122;
  return { w, h: (w * 160) / 130 };
}

const overlapY = (top: number, height: number, from: number, to: number) => Math.max(0, Math.min(top + height, to) - Math.max(top, from));

export function placeTour(input: {
  /** Ecranul. */
  W: number;
  H: number;
  /** Opțiunea arătată, în coordonatele ecranului. */
  target: TourBox;
  /** Opțiunea e în meniu: robotul stă în dreapta ei. */
  inMenu: boolean;
  /** Mărimea replicii, măsurată. */
  say: { w: number; h: number };
}): TourLayout {
  const { W, H } = input;
  const nar = W < TOUR_NARROW;
  const R = { x: input.target.x, y: input.target.y, w: input.target.w, h: Math.min(input.target.h, nar ? 120 : 200) };
  const { w, h } = tourRobotSize(W);
  const k = w / 130;
  const P = 5;
  const left = Math.max(3, R.x - P);
  const spot = { x: left, y: R.y - P, w: Math.min(W - 3, R.x + R.w + P) - left, h: R.h + 2 * P };
  const cx = R.x + R.w / 2;
  const cy = R.y + R.h / 2;
  const sw = input.say.w;
  const sh = input.say.h;
  let p = "l" as TourPoint;
  let x = 0;
  let y = 0;
  const below = () => {
    p = cx > W / 2 ? "ur" : "ul";
    if (cx - 2 * k + w > W - 8) p = "ur";
    if (cx - 128 * k < 8) p = "ul";
    x = cx - (p === "ur" ? 128 : 2) * k;
    y = R.y + R.h + P + 10;
    // Sub opțiune nu mai e loc (bara de jos de pe telefon): robotul stă deasupra și arată în jos.
    if (y + h > H - 6 && R.y - P - 10 - h >= 6) {
      p = "d";
      x = cx - 17 * k;
      y = R.y - P - 10 - h;
    }
  };
  if (input.inMenu || R.x + R.w + w + 30 + (nar ? 0 : sw) < W) {
    p = "l";
    x = R.x + R.w + P + 20 * k + 6;
    y = cy - 113 * k;
    // Lângă meniul de pe telefon nu încape robotul: coboară sub opțiune.
    if (x + w > W - 6) below();
  } else below();
  x = Math.max(6, Math.min(x, W - w - 6));
  y = Math.max(6, Math.min(y, H - h - 6));

  let bx: number;
  let by: number;
  if (nar) {
    bx = (W - sw) / 2;
    // Ca în model, dar opțiunea arătată nu se acoperă niciodată: mai degrabă replica stă peste robot.
    const cost = (b: number) => {
      const onTarget = overlapY(b, sh, R.y - P, R.y + R.h + P);
      return (b < 8 || b + sh > H - 8 ? 5000 : 0) + (onTarget > 0 ? 1000 + 3 * onTarget : 0) + overlapY(b, sh, y, y + h);
    };
    const tries = [p === "d" ? y - sh - 10 : H - sh - 12, H - sh - 12, y + h + 8, y - sh - 10, R.y - P - sh - 10, 12];
    by = tries.reduce((best, candidate) => (cost(candidate) < cost(best) ? candidate : best));
  } else if (p === "l") {
    bx = x + w + 22;
    by = y + h * 0.42 - sh * 0.45;
  } else if (p === "ur") {
    bx = x - sw - 16;
    by = y + 14;
  } else {
    bx = x + w + 22;
    by = y + 14;
  }
  bx = Math.max(12, Math.min(bx, W - sw - 12));
  by = Math.max(12, Math.min(by, H - sh - 12));
  // Pe ecran lat, lângă un element mare (o secțiune de pagină) replica ar putea ajunge peste el: se mută deasupra,
  // dedesubt sau lângă el, în primul loc liber; elementul arătat nu se acoperă.
  if (!nar && boxesOverlap({ x: bx, y: by, w: sw, h: sh }, spot)) {
    const fit = (px: number, py: number) => ({ x: Math.max(12, Math.min(px, W - sw - 12)), y: Math.max(12, Math.min(py, H - sh - 12)) });
    const free = [fit(bx, spot.y - sh - 10), fit(bx, spot.y + spot.h + 10), fit(spot.x - sw - 12, by), fit(spot.x + spot.w + 12, by), fit(spot.x + spot.w + 12, spot.y), fit(spot.x - sw - 12, spot.y)]
      .filter((place) => !boxesOverlap({ ...place, w: sw, h: sh }, spot));
    const robot = { x, y, w, h };
    const best = free.find((place) => !boxesOverlap({ ...place, w: sw, h: sh }, robot)) ?? free[0];
    if (best) {
      bx = best.x;
      by = best.y;
    }
  }
  return { spot, robot: { x, y, w, h, p }, say: { x: bx, y: by } };
}

/** Pauza dintre părți (`brk` din model): robotul rămâne pe loc, replica stă lângă el. */
export function placeTourBreak(input: { W: number; H: number; robot: TourBox; say: { w: number; h: number } }): { robot: { x: number; y: number }; say: { x: number; y: number } } {
  const { W, H, robot } = input;
  const sw = input.say.w;
  const sh = input.say.h;
  const nar = W < TOUR_NARROW;
  const low = robot.y > H / 2;
  let bx = nar ? (W - sw) / 2 : robot.x + robot.w + 22;
  let by = nar ? (low ? robot.y - sh - 10 : H - sh - 12) : robot.y + 10;
  if (bx + sw > W - 12) bx = robot.x - sw - 16;
  bx = Math.max(12, Math.min(bx, W - sw - 12));
  by = Math.max(12, Math.min(by, H - sh - 12));
  let ry = robot.y;
  if (nar && !low && by < robot.y + robot.h) ry = Math.max(6, by - robot.h - 8);
  if (nar && low && by + sh > robot.y) ry = Math.min(H - robot.h - 6, by + sh + 8);
  return { robot: { x: robot.x, y: ry }, say: { x: bx, y: by } };
}

export function boxesOverlap(a: TourBox, b: TourBox): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
