import type { IconName } from "@/components/app/Icon";

import { agoLabel, isSameDay, untilLabel } from "./schedule";

// Rules of the Acasă screen without interface. No React Native imports: they run under `bun test`.

/** „Bună dimineața” 05:00–11:59, „Bună ziua” 12:00–17:59, „Bună seara” otherwise; the first name follows when known. */
export function greeting(now: Date, name?: string | null): string {
  const hour = now.getHours();
  const hello = hour >= 5 && hour < 12 ? "Bună dimineața" : hour >= 12 && hour < 18 ? "Bună ziua" : "Bună seara";
  const firstName = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return firstName ? `${hello}, ${firstName}` : hello;
}

export interface HomeShortcut {
  label: string;
  /** What a screen reader says; the same names the header buttons had. */
  accessibilityLabel: string;
  /** The app's own line icon (components/app/Icon.tsx). */
  icon: IconName;
  pathname: "/habi" | "/whatsapp" | "/calendar";
  params?: Record<string, string>;
  /** Which unread count of the inbox the shortcut carries. */
  badge?: "whatsapp";
}

/** The row under the next viewing, in this order. */
export const HOME_SHORTCUTS: HomeShortcut[] = [
  { label: "Habi", accessibilityLabel: "Habi – asistentul AI", icon: "sparkles", pathname: "/habi", params: { home: "1" } },
  { label: "WhatsApp", accessibilityLabel: "WhatsApp", icon: "chat", pathname: "/whatsapp", badge: "whatsapp" },
  { label: "Calendar", accessibilityLabel: "Calendar și activități", icon: "calendar", pathname: "/calendar" },
];

/** A count that may be missing (an older server) or broken: a whole number, never below zero. */
export function whole(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export interface CountedNoun {
  /** „un lead nou” */
  one: string;
  /** „lead-uri noi”, after the number */
  many: string;
}

/** Romanian counting: 1 has its own form; „de” follows a number whose last two digits are 00 or 20–99. */
export function counted(count: number, noun: CountedNoun): string {
  if (count === 1) return noun.one;
  const tail = count % 100;
  const de = count > 0 && (tail === 0 || tail >= 20);
  return `${count} ${de ? "de " : ""}${noun.many}`;
}

/** A count written with its digit, for a row's title: „1 potrivire nouă”, „3 lead-uri noi”, „20 de lead-uri noi”. */
export function tally(count: number, one: string, many: string): string {
  if (count === 1) return `1 ${one}`;
  const tail = count % 100;
  return `${count} ${tail === 0 || tail >= 20 ? "de " : ""}${many}`;
}

export const newLeadsLabel = (count: number) => counted(count, { one: "un lead nou", many: "lead-uri noi" });
export const newMatchesLabel = (count: number) => counted(count, { one: "o potrivire nouă", many: "potriviri noi" });
export const unreadChatsLabel = (count: number) => counted(count, { one: "o conversație necitită", many: "conversații necitite" });

const MINUTES: CountedNoun = { one: "un minut", many: "minute" };

/** „acum 12 minute”, „acum o oră”: an age in full words, as the rows of Acasă and the lead page say it. */
export function agoWords(iso: string, now: Date): string {
  const minutes = Math.max(1, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  return minutes < 60 ? `acum ${counted(minutes, MINUTES)}` : agoLabel(iso, now);
}

/** How soon the viewing on the plate starts: in full words under an hour („peste 40 de minute”), as `untilLabel` says it otherwise. */
export function soonLabel(at: Date, now: Date): string {
  const minutes = Math.round((at.getTime() - now.getTime()) / 60_000);
  return isSameDay(at, now) && minutes > 5 && minutes < 60 ? `peste ${counted(minutes, MINUTES)}` : untilLabel(at, now);
}

/** A stretch of the sentence under the greeting; `strong` marks the counts and the hour, which stand out. */
export interface SummaryPart {
  text: string;
  strong?: boolean;
}

/** The sentence under the greeting, in parts. `viewingTime` is the clock of the next viewing left today, or null. */
export function daySummaryParts(newLeads: number | null | undefined, viewingTime: string | null | undefined): SummaryPart[] {
  const leads = whole(newLeads);
  const time = viewingTime || null;
  if (leads > 0 && time) return [{ text: "Ai " }, { text: newLeadsLabel(leads), strong: true }, { text: " și o vizionare la " }, { text: time, strong: true }, { text: "." }];
  if (leads > 0) return [{ text: "Ai " }, { text: newLeadsLabel(leads), strong: true }, { text: "." }];
  if (time) return [{ text: "Ai o vizionare la " }, { text: time, strong: true }, { text: "." }];
  return [{ text: "Nu ai nimic urgent acum." }];
}

/** The same sentence as one string, for a screen reader. */
export function daySummary(newLeads: number | null | undefined, viewingTime: string | null | undefined): string {
  return daySummaryParts(newLeads, viewingTime)
    .map((part) => part.text)
    .join("");
}

/** The tint of a row's circle; the colors live once in `lib/theme.ts`. */
export type WaitingTone = "copper" | "green" | "teal";

export interface WaitingRow {
  key: "leads" | "whatsapp" | "matches";
  title: string;
  subtitle: string | null;
  /** The app's own line icon (components/app/Icon.tsx). */
  icon: IconName;
  tone: WaitingTone;
  pathname: "/leads" | "/whatsapp" | "/clients";
}

/** The inbox counts as they may arrive: any of them can be missing. */
export interface WaitingCounts {
  newLeads?: number | null;
  oldestNewLeadAt?: string | null;
  whatsapp?: number | null;
  whatsappConnected?: boolean | null;
  newMatches?: number | null;
}

/** The rows of „Te așteaptă”, in order: new leads, unread WhatsApp, new matches. Empty when nothing waits. */
export function waitingRows(counts: WaitingCounts, now: Date): WaitingRow[] {
  const rows: WaitingRow[] = [];
  const leads = whole(counts.newLeads);
  if (leads > 0) {
    const oldest = typeof counts.oldestNewLeadAt === "string" && !Number.isNaN(new Date(counts.oldestNewLeadAt).getTime()) ? counts.oldestNewLeadAt : null;
    rows.push({
      key: "leads",
      title: tally(leads, "lead nou", "lead-uri noi"),
      subtitle: oldest ? `cel mai vechi a venit ${agoWords(oldest, now)}` : null,
      icon: "userplus",
      tone: "copper",
      pathname: "/leads",
    });
  }
  const chats = whole(counts.whatsapp);
  if (counts.whatsappConnected === true && chats > 0) {
    rows.push({ key: "whatsapp", title: tally(chats, "conversație necitită", "conversații necitite"), subtitle: "pe WhatsApp", icon: "chat", tone: "green", pathname: "/whatsapp" });
  }
  const matches = whole(counts.newMatches);
  if (matches > 0) {
    rows.push({ key: "matches", title: tally(matches, "potrivire nouă", "potriviri noi"), subtitle: "pentru cererile clienților tăi", icon: "sparkles", tone: "teal", pathname: "/clients" });
  }
  return rows;
}
