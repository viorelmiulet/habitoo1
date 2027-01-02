import type { Deal, Property } from "./data";

/** A viewing from the CRM calendar, with its property and the person who comes to see it. */
export type Viewing = {
  id: string;
  at: Date;
  title: string;
  done: boolean;
  property: Property | null;
  person: { name: string; phone: string | null; leadId: string | null } | null;
};

const GRACE_MS = 30 * 60_000;

/** The first viewing still open that has not started more than half an hour ago. */
export function nextViewing(viewings: readonly Viewing[], now: Date): Viewing | undefined {
  return viewings.find((v) => !v.done && v.at.getTime() >= now.getTime() - GRACE_MS);
}

/** Midnight at the start of `date`'s day, in the phone's own time zone. */
export function startOfDay(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function clock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** How far away a viewing is, in the words an agent would say. */
export function untilLabel(at: Date, now: Date): string {
  if (!isSameDay(at, now)) {
    const days = Math.round((startOfDay(at).getTime() - startOfDay(now).getTime()) / 86_400_000);
    if (days === 1) return "mâine";
    if (days === -1) return "ieri";
    return days > 0 ? `peste ${days} zile` : `acum ${-days} zile`;
  }
  const minutes = Math.round((at.getTime() - now.getTime()) / 60_000);
  if (minutes < -5) return "trebuia să înceapă";
  if (minutes <= 5) return "acum";
  if (minutes < 60) return `peste ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `peste ${h} h ${m} min` : `peste ${h} h`;
}

export function agoLabel(iso: string, now: Date): string {
  const minutes = Math.max(1, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `acum ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "acum o oră" : `acum ${hours} ore`;
  const days = Math.round(hours / 24);
  return days === 1 ? "ieri" : `acum ${days} zile`;
}

const DAYS = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];
const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

export function longDate(date: Date): string {
  const day = DAYS[date.getDay()];
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

const CURRENCY_SIGNS: Record<string, string> = { EUR: "€", USD: "$", RON: "lei", GBP: "£" };

/** The site's words for the pressed „+ TVA” button (`PLUS_VAT_LABEL` in src/lib/price-vat.ts). */
export const PLUS_VAT_LABEL = "+ TVA";

/**
 * 94500 → "94.500 €"; a rent adds "/ lună"; a property without a price says so. With the „+ TVA” button pressed
 * (MA2) the words follow the amount, as on the site: "94.500 € + TVA", "500 € + TVA / lună".
 */
export function price(amount: number | null, deal: Deal, currency = "EUR", plusVat: boolean | null | undefined = false): string {
  if (amount === null) return "Preț nesetat";
  const grouped = String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const sign = CURRENCY_SIGNS[currency.toUpperCase()] ?? currency;
  const sum = plusVat === true ? `${grouped} ${sign} ${PLUS_VAT_LABEL}` : `${grouped} ${sign}`;
  return deal === "rent" ? `${sum} / lună` : sum;
}

/** "Luni, 21 decembrie" for a day in the agenda; "Mâine" for the day after `now`. */
export function dayTitle(date: Date, now: Date): string {
  const days = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / 86_400_000);
  return days === 1 ? "Mâine" : longDate(date);
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

/** Digits only, with Romania's prefix, for a call or a WhatsApp link. */
export function dialable(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("0") ? `4${digits}` : digits;
}
