import type { ViewingSlot } from "./data";

export type Viewing = ViewingSlot & { at: Date; done: boolean };

const GRACE_MS = 30 * 60_000;

/**
 * Viewings with real times for the day `launch` falls on. A slot more than half an hour before `launch` counts as
 * done unless the person reopened it.
 */
export function buildViewings(slots: readonly ViewingSlot[], launch: Date, done: readonly string[], reopened: readonly string[]): Viewing[] {
  return slots
    .map((slot) => {
      const at = new Date(launch);
      at.setDate(at.getDate() + slot.day);
      at.setHours(slot.h, slot.m, 0, 0);
      const past = at.getTime() < launch.getTime() - GRACE_MS;
      return { ...slot, at, done: done.includes(slot.id) || (past && !reopened.includes(slot.id)) };
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function nextViewing(viewings: readonly Viewing[]): Viewing | undefined {
  return viewings.find((v) => !v.done);
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function clock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** How far away a viewing is, in the words an agent would say. */
export function untilLabel(at: Date, now: Date): string {
  if (!isSameDay(at, now)) return at.getTime() > now.getTime() ? "mâine" : "ieri";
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

/** 94500 → "94.500 €"; a rent adds "/ lună". */
export function price(amount: number, deal: "vanzare" | "inchiriere"): string {
  const grouped = String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return deal === "inchiriere" ? `${grouped} € / lună` : `${grouped} €`;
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
