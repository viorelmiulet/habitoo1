/**
 * HP2 — citirile lui Habi despre portaluri: publicările programate și numărătoarea anunțurilor pe un portal.
 * Modul pur: zilele pe data României, starea unei programări și grupele de stare ale unui anunț. Datele vin din
 * `reads.server.ts`, citite cu drepturile utilizatorului. Nimic de aici nu scrie.
 */
import { bucharestLocalToUtc, utcToBucharestParts } from "@/lib/portals/publish-schedule";
import { portalStateBucket, type PortalSelectionState } from "@/lib/portals/portal-state";

export const PORTAL_READ_TOOLS = ["list_portal_schedules", "count_portal_listings", "list_agency_portals"] as const;

/** Până la această oră a României, „mâine” poate însemna și ziua care tocmai a început. */
export const NIGHT_END_HOUR = 5;
/** Cel mai lung interval de zile citit dintr-o cerere. */
export const SCHEDULE_MAX_RANGE_DAYS = 366;

export const SCHEDULE_STATUSES = ["scheduled", "executed", "failed", "cancelled"] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];
export const SCHEDULE_STATUS_LABELS: Record<ScheduleStatus, string> = {
  scheduled: "Programată",
  executed: "Executată",
  failed: "Eșuată",
  cancelled: "Anulată",
};

export const DAY_PARTS = { morning: ["05:00", "12:00"], afternoon: ["12:00", "18:00"], evening: ["18:00", "24:00"] } as const;
export type DayPart = keyof typeof DAY_PARTS;
const DAY_PART_LABELS: Record<DayPart, string> = { morning: "dimineața (05:00–12:00)", afternoon: "după-amiaza (12:00–18:00)", evening: "seara (18:00–24:00)" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** „2026-12-31” + 1 → „2027-01-01”. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** „31 decembrie”; cu anul când `withYear`. */
export function romaniaDayName(date: string, withYear = false): string {
  return new Intl.DateTimeFormat("ro-RO", { timeZone: "UTC", day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}) }).format(new Date(`${date}T12:00:00Z`));
}

/** Data și ora României la momentul dat. */
export function romaniaToday(now: number): { date: string; hour: number } {
  const { date, time } = utcToBucharestParts(new Date(now).toISOString());
  return { date, hour: Number(time.slice(0, 2)) };
}

export type ScheduleWindow = {
  /** Ziua României, când fereastra este o singură zi. */
  date: string | null;
  /** Cum se numește în răspuns: „azi, 31 decembrie”, „1 ianuarie”, „31 decembrie – 2 ianuarie”. */
  label: string;
  fromIso: string | null;
  toIso: string | null;
};

export type ScheduleWindows =
  | { ok: true; today: string; windows: ScheduleWindow[]; ambiguous: boolean; note: string | null }
  | { ok: false; message: string };

function dayWindow(date: string, label: string, part: DayPart | undefined): ScheduleWindow | null {
  const [start, end] = part ? DAY_PARTS[part] : ["00:00", "24:00"];
  const fromIso = bucharestLocalToUtc(date, start);
  const toIso = end === "24:00" ? bucharestLocalToUtc(addDays(date, 1), "00:00") : bucharestLocalToUtc(date, end);
  if (!fromIso || !toIso) return null;
  return { date, label: part ? `${label}, ${DAY_PART_LABELS[part]}` : label, fromIso, toIso };
}

/**
 * Intervalul cerut, pe data României. „Azi” și „mâine” se socotesc aici, nu de către model. Între 00:00 și 05:00,
 * „mâine” este ambiguu: se citește ziua care tocmai a început și, separat, ziua următoare, iar răspunsul spune
 * data exactă a fiecăreia.
 */
export function scheduleWindows(ask: { day?: unknown; from?: unknown; to?: unknown; part?: unknown }, now: number): ScheduleWindows {
  const { date: today, hour } = romaniaToday(now);
  const part = typeof ask.part === "string" && ask.part in DAY_PARTS ? (ask.part as DayPart) : undefined;
  const bad: ScheduleWindows = { ok: false, message: "Ziua cerută nu este o dată reală. Întreabă utilizatorul la ce zi se referă." };

  if (ask.day === "today") {
    const window = dayWindow(today, `azi, ${romaniaDayName(today)}`, part);
    return window ? { ok: true, today, windows: [window], ambiguous: false, note: null } : bad;
  }
  if (ask.day === "tomorrow") {
    const next = addDays(today, 1);
    if (hour < NIGHT_END_HOUR) {
      const first = dayWindow(today, `azi, ${romaniaDayName(today)}`, part);
      const second = dayWindow(next, romaniaDayName(next), part);
      if (!first || !second) return bad;
      return {
        ok: true, today, windows: [first, second], ambiguous: true,
        note: `Este după miezul nopții, așa că „mâine” a fost luat ca ziua care a început: azi, ${romaniaDayName(today)}. Spune data exactă și spune separat și ce este pentru ${romaniaDayName(next)}, chiar dacă nu este nimic.`,
      };
    }
    const window = dayWindow(next, `mâine, ${romaniaDayName(next)}`, part);
    return window ? { ok: true, today, windows: [window], ambiguous: false, note: null } : bad;
  }

  const from = typeof ask.from === "string" && DATE.test(ask.from) ? ask.from : null;
  const to = typeof ask.to === "string" && DATE.test(ask.to) ? ask.to : null;
  if ((ask.from !== undefined && ask.from !== null && ask.from !== "" && !from) || (ask.to !== undefined && ask.to !== null && ask.to !== "" && !to)) return bad;
  if (!from && !to) return { ok: true, today, windows: [{ date: null, label: "toate zilele", fromIso: null, toIso: null }], ambiguous: false, note: null };
  const first = from ?? today;
  const last = to ?? first;
  if (last < first) return { ok: false, message: "Intervalul cerut se termină înainte să înceapă. Întreabă utilizatorul zilele." };
  if ((Date.parse(`${last}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / 86_400_000 > SCHEDULE_MAX_RANGE_DAYS) {
    return { ok: false, message: "Intervalul cerut este mai lung de un an. Cere un interval mai scurt." };
  }
  if (first === last) {
    const window = dayWindow(first, romaniaDayName(first, true), part);
    return window ? { ok: true, today, windows: [window], ambiguous: false, note: null } : bad;
  }
  const fromIso = bucharestLocalToUtc(first, "00:00");
  const toIso = bucharestLocalToUtc(addDays(last, 1), "00:00");
  if (!fromIso || !toIso) return bad;
  return { ok: true, today, windows: [{ date: null, label: `${romaniaDayName(first, true)} – ${romaniaDayName(last, true)}`, fromIso, toIso }], ambiguous: false, note: null };
}

/** Grupele de stare ale unui anunț pe un portal. „Publicat” este cel al ecranelor: `portalStateBucket`. */
export const PORTAL_COUNT_STATES = ["published", "unpublished", "in_progress", "error"] as const;
export type PortalCountState = (typeof PORTAL_COUNT_STATES)[number];

export type PortalCounts = {
  /** Publicate: publicat sau preluat în feed, ca filtrul „Publicate” din lista Proprietăți. */
  published: number;
  /** Nepublicate, ca filtrul „Nepublicate”: tot ce nu este publicat și nu are eroare; include cele în curs. */
  unpublished: number;
  /** Din cele nepublicate: trimise, portalul nu a răspuns încă. */
  inProgress: number;
  error: number;
  total: number;
};

export function matchesCountState(state: PortalSelectionState | undefined, wanted: PortalCountState): boolean {
  if (wanted === "in_progress") return state === "syncing";
  return (state ? portalStateBucket(state) : "unpublished") === wanted;
}

/** Totalurile unui portal peste anunțurile pe care le vede utilizatorul. Un anunț fără stare este nepublicat. */
export function countPortalStates(states: readonly (PortalSelectionState | undefined)[]): PortalCounts {
  const counts: PortalCounts = { published: 0, unpublished: 0, inProgress: 0, error: 0, total: states.length };
  for (const state of states) {
    if (matchesCountState(state, "published")) counts.published += 1;
    else if (matchesCountState(state, "error")) counts.error += 1;
    else counts.unpublished += 1;
    if (state === "syncing") counts.inProgress += 1;
  }
  return counts;
}

export const SCHEDULES_UNREADABLE = "Publicările programate nu au putut fi citite acum, așa că nu pot spune câte sunt. Încearcă din nou.";
export const PORTAL_COUNTS_UNREADABLE = "Starea anunțurilor pe portaluri nu a putut fi citită complet, așa că nu dau cifre parțiale. Încearcă din nou.";
export const AGENCY_PORTALS_UNREADABLE = "Nu am putut citi acum portalurile activate ale agenției. Încearcă din nou peste puțin timp.";
