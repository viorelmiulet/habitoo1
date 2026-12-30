/**
 * Regulile pure ale paginii Acasă din platforma web (modelul aprobat `docs/model-web.html`, vederile
 * `V.hom` și `V.sa`): cifrele, „Te așteaptă”, vizionarea următoare, graficul pe 7 zile și „Toate funcțiile”.
 * O parte care nu s-a putut citi lipsește (`undefined`): pagina arată „–” și „Reîncearcă”, niciodată zero.
 */
import type { HbGlyph } from "@/components/icons/hb-glyphs";

export const NO_FIGURE = "–";
export const RETRY_LABEL = "Reîncearcă";
export const CHART_DAYS = 7;
/** Cât timp după ora de început mai rămâne o vizionare „următoarea” (ca în aplicația de telefon). */
export const VIEWING_GRACE_MS = 15 * 60_000;

/** Numai un număr întreg, nenegativ, e o cifră; orice altceva înseamnă „necunoscut”. */
export function known(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** „1 lead nou”, „3 lead-uri noi”, „20 de lead-uri noi” (aceeași regulă ca pe telefon). */
export function tally(count: number, one: string, many: string): string {
  if (count === 1) return `1 ${one}`;
  const tail = count % 100;
  return `${count} ${tail === 0 || tail >= 20 ? "de " : ""}${many}`;
}

/** Cele 8 margini de zi (miezul nopții local) pentru ultimele 7 zile: prima e acum 6 zile, ultima e mâine. */
export function dayBounds(now: Date): string[] {
  const out: string[] = [];
  for (let i = CHART_DAYS - 1; i >= -1; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    out.push(d.toISOString());
  }
  return out;
}

/** Marginile primite de la browser: 8 momente crescătoare, la cel mult 26 de ore distanță. */
export function validDayBounds(days: readonly string[]): boolean {
  if (days.length !== CHART_DAYS + 1) return false;
  const times = days.map((day) => Date.parse(day));
  return times.every((time, i) => Number.isFinite(time) && (i === 0 || (time > times[i - 1]! && time - times[i - 1]! <= 26 * 3_600_000)));
}

const DAY_LETTER = ["D", "L", "Ma", "Mi", "J", "V", "S"] as const;
const DAY_NAME = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"] as const;

export type ChartBar = { value: number; label: string; day: string; height: number };

/** Coloanele graficului: valoarea scrisă, litera zilei și înălțimea (cea mai mare are 105 px, ca în model). */
export function chartBars(values: readonly number[], days: readonly string[], maxHeight = 105): ChartBar[] {
  const max = Math.max(0, ...values);
  return values.map((value, i) => {
    const weekday = new Date(days[i] ?? "").getDay();
    const index = Number.isFinite(weekday) ? weekday : 0;
    return { value, label: DAY_LETTER[index] ?? "", day: DAY_NAME[index] ?? "", height: max > 0 ? (value / max) * maxHeight : 0 };
  });
}

/** Descrierea graficului pentru cititorul de ecran: fiecare zi cu valoarea ei. */
export function chartSummary(title: string, bars: readonly ChartBar[]): string {
  return `${title}: ${bars.map((bar) => `${bar.day} ${bar.value}`).join(", ")}.`;
}

export type HomeViewing = {
  id: string;
  at: string;
  title: string;
  done: boolean;
  propertyId: string | null;
  propertyTitle: string | null;
  zone: string | null;
  address: string | null;
  person: string | null;
  phone: string | null;
};

export type HomeAgendaItem = { id: string; at: string; title: string; note: string | null };

export type HomeFrameData = {
  leads?: number;
  oldestNewLeadAt?: string | null;
  viewingsToday?: number;
  contracts?: number;
  matches?: number;
  noDescription?: number;
  /** Vizionările de azi și din următoarele 7 zile, în ordine. */
  viewings?: HomeViewing[];
  /** Activitățile de azi, în ordine. */
  agenda?: HomeAgendaItem[];
  /** Lead-uri primite pe zi, pentru marginile cerute. */
  leadsPerDay?: number[];
};

/** Următoarea vizionare nefăcută, de azi sau de mai târziu (regula ecranului „Astăzi” de pe telefon). */
export function nextViewing(viewings: readonly HomeViewing[] | undefined, now: Date): HomeViewing | undefined {
  return viewings?.find((viewing) => !viewing.done && Date.parse(viewing.at) >= now.getTime() - VIEWING_GRACE_MS);
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** „în 45 de minute”, „în 2 ore”, „mâine”, „joi, 2 ianuarie”; „acum” când a început deja. */
export function soonLabel(at: string, now: Date): string {
  const when = new Date(at);
  const minutes = Math.round((when.getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return "acum";
  if (sameDay(when, now)) {
    if (minutes < 60) return `în ${minutes === 1 ? "un minut" : tally(minutes, "minut", "minute")}`;
    const hours = Math.round(minutes / 60);
    return `în ${hours === 1 ? "o oră" : tally(hours, "oră", "ore")}`;
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (sameDay(when, tomorrow)) return "mâine";
  return new Intl.DateTimeFormat("ro-RO", { weekday: "long", day: "numeric", month: "long" }).format(when);
}

export function clock(at: string): string {
  return new Intl.DateTimeFormat("ro-RO", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(at));
}

/** Rândul de sub titlul vizionării: zona, clientul și cât mai e până atunci. */
export function viewingLine(viewing: HomeViewing, now: Date): string {
  return [viewing.zone, viewing.person ? `cu ${viewing.person}` : null, soonLabel(viewing.at, now)].filter(Boolean).join(", ");
}

/** Adresa de pe hartă pentru „Traseu”; nimic fără adresă. */
export function routeUrl(address: string | null | undefined): string | null {
  const text = address?.trim();
  return text ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}` : null;
}

/** Adresa `tel:` pentru „Sună”; nimic fără un număr cu cifre. */
export function callUrl(phone: string | null | undefined): string | null {
  const text = phone?.trim() ?? "";
  const digits = text.replace(/[^\d+]/g, "");
  return digits.replace(/\D/g, "").length >= 3 ? `tel:${digits}` : null;
}

export type WaitingKey = "leads" | "contracts" | "matches" | "descriptions";
export type WaitingItem = { key: WaitingKey; glyph: HbGlyph; title: string; subtitle: string };

/**
 * „Te așteaptă”, în ordine: lead-uri noi și potriviri noi (regulile de pe telefon), contracte de semnat
 * și anunțuri active fără descriere. O cifră necunoscută sau zero nu dă rând.
 */
/** Vechimea, ca în model: „de 12 minute”, „de o oră”, „de 2 ore”, „de ieri”, „de 3 zile”. */
export function ageWords(iso: string, now: Date): string {
  const minutes = Math.max(1, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `de ${minutes === 1 ? "un minut" : tally(minutes, "minut", "minute")}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `de ${hours === 1 ? "o oră" : tally(hours, "oră", "ore")}`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "de ieri" : `de ${tally(days, "zi", "zile")}`;
}

export function waitingItems(data: HomeFrameData | undefined, now: Date, options: { habi: boolean }): WaitingItem[] {
  const rows: WaitingItem[] = [];
  if (!data) return rows;
  if (known(data.leads) && data.leads > 0) {
    const oldest = data.oldestNewLeadAt && Number.isFinite(Date.parse(data.oldestNewLeadAt)) ? data.oldestNewLeadAt : null;
    rows.push({ key: "leads", glyph: "lea", title: tally(data.leads, "lead fără răspuns", "lead-uri fără răspuns"), subtitle: oldest ? `Cel mai vechi, ${ageWords(oldest, now)}` : "Așteaptă primul răspuns" });
  }
  if (known(data.contracts) && data.contracts > 0) {
    rows.push({ key: "contracts", glyph: "con", title: data.contracts === 1 ? "Un contract de semnat" : tally(data.contracts, "contract de semnat", "contracte de semnat"), subtitle: "Așteaptă semnăturile părților" });
  }
  if (known(data.matches) && data.matches > 0) {
    rows.push({ key: "matches", glyph: "mat", title: tally(data.matches, "potrivire nouă", "potriviri noi"), subtitle: "Pentru cererile clienților tăi" });
  }
  if (known(data.noDescription) && data.noDescription > 0) {
    rows.push({ key: "descriptions", glyph: "clip", title: tally(data.noDescription, "anunț fără descriere", "anunțuri fără descriere"), subtitle: options.habi ? "Habi le poate completa" : "Completează descrierea în anunț" });
  }
  return rows;
}

export const HABI_ASK = "Cu ce te ajut?";

/** Propunerea lui Habi de lângă salut: prima recomandare din „Te așteaptă”; fără niciuna, întrebarea lui. */
export function habiHint(data: HomeFrameData | undefined, now: Date): string {
  return waitingItems(data, now, { habi: true })[0]?.title ?? HABI_ASK;
}

/** „Agenția Exemplu, marți, 29 decembrie” */
export function homeSubLine(agency: string | null | undefined, now: Date): string {
  const date = new Intl.DateTimeFormat("ro-RO", { weekday: "long", day: "numeric", month: "long" }).format(now);
  return [agency?.trim() || null, date].filter(Boolean).join(", ");
}

export type QuickSource = { label: string; to: unknown; icon: HbGlyph; hash?: string };
export type QuickItem = { key: string; label: string; glyph: HbGlyph; to: string; hash?: string };

/** „Toate funcțiile”: intrările meniului pe care rolul și abonamentul le au deja, fără primul grup (Acasă). */
export function quickItems(groups: readonly { items: readonly QuickSource[] }[]): QuickItem[] {
  return groups.slice(1).flatMap((group) =>
    group.items.map((item) => ({
      key: item.hash ? `${String(item.to)}#${item.hash}` : String(item.to),
      label: item.label,
      glyph: item.icon,
      to: String(item.to),
      ...(item.hash ? { hash: item.hash } : {}),
    })),
  );
}

/* ── Administrare platformă ─────────────────────────────────────────────────────────────── */

export type PlatformTaskKind = "registration" | "subscription" | "ticket" | "portal";
export type PlatformTask = { kind: PlatformTaskKind; id: string; title: string; note: string | null; at: string };

export type PlatformHomeData = {
  registrations?: number;
  subscriptions?: number;
  tickets?: number;
  portals?: number;
  /** Cele mai vechi cereri în așteptare. */
  tasks?: PlatformTask[];
  /** Agenții, după ziua ultimei intrări în cont a unui utilizator al lor. */
  lastSignIns?: number[];
};

export const PLATFORM_TASK_GLYPH: Record<PlatformTaskKind, HbGlyph> = { registration: "inb", subscription: "abo", ticket: "tic", portal: "por" };
export const PLATFORM_TASK_LIMIT = 4;

/** Cele mai vechi cereri, de la toate felurile, cea mai veche prima. */
export function oldestTasks(tasks: readonly PlatformTask[], limit = PLATFORM_TASK_LIMIT): PlatformTask[] {
  return [...tasks]
    .filter((task) => Number.isFinite(Date.parse(task.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/**
 * Agenții pe zi, după ultima intrare în cont: fiecare agenție se numără o singură dată, în ziua celei mai
 * recente intrări a unui utilizator al ei. Nu este numărul agențiilor active din fiecare zi.
 */
export function lastSignInsPerDay(lastByAgency: Iterable<string | null | undefined>, days: readonly string[]): number[] {
  const bounds = days.map((day) => Date.parse(day));
  const out = new Array<number>(Math.max(0, bounds.length - 1)).fill(0);
  for (const value of lastByAgency) {
    const time = value ? Date.parse(value) : NaN;
    if (!Number.isFinite(time)) continue;
    for (let i = 0; i < out.length; i++) {
      if (time >= bounds[i]! && time < bounds[i + 1]!) {
        out[i]! += 1;
        break;
      }
    }
  }
  return out;
}

export const PLATFORM_CHART_TITLE = "Ultima intrare în cont, pe zile";
export const PLATFORM_CHART_NOTE = "Agenții, după ziua ultimei intrări a unui utilizator al lor.";
export const AGENCY_CHART_TITLE = "Lead-uri în ultimele 7 zile";
