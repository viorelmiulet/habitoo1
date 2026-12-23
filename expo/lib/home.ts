import type { SFSymbol } from "expo-symbols";

import { WHATSAPP_SYMBOL } from "./inbox";
import { agoLabel } from "./schedule";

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
  /** SF Symbol; Android and Quick view draw its Material twin from `lib/symbols`. */
  icon: SFSymbol;
  pathname: "/habi" | "/whatsapp" | "/calendar";
  params?: Record<string, string>;
  /** Which unread count of the inbox the shortcut carries. */
  badge?: "whatsapp";
}

/** The row under the next viewing, in this order. */
export const HOME_SHORTCUTS: HomeShortcut[] = [
  { label: "Habi", accessibilityLabel: "Habi – asistentul AI", icon: "sparkles", pathname: "/habi", params: { home: "1" } },
  { label: "WhatsApp", accessibilityLabel: "WhatsApp", icon: WHATSAPP_SYMBOL, pathname: "/whatsapp", badge: "whatsapp" },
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

export const newLeadsLabel = (count: number) => counted(count, { one: "un lead nou", many: "lead-uri noi" });
export const newMatchesLabel = (count: number) => counted(count, { one: "o potrivire nouă", many: "potriviri noi" });
export const unreadChatsLabel = (count: number) => counted(count, { one: "o conversație necitită", many: "conversații necitite" });

/** The sentence under the greeting. `viewingTime` is the clock of the next viewing left today, or null. */
export function daySummary(newLeads: number | null | undefined, viewingTime: string | null | undefined): string {
  const leads = whole(newLeads);
  const viewing = viewingTime ? `o vizionare la ${viewingTime}` : "";
  if (leads > 0 && viewing) return `Ai ${newLeadsLabel(leads)} și ${viewing}.`;
  if (leads > 0) return `Ai ${newLeadsLabel(leads)}.`;
  if (viewing) return `Ai ${viewing}.`;
  return "Nu ai nimic urgent acum.";
}

/** The tint of a row's circle; the colors live once in `lib/theme.ts`. */
export type WaitingTone = "copper" | "green" | "teal";

export interface WaitingRow {
  key: "leads" | "whatsapp" | "matches";
  title: string;
  subtitle: string | null;
  icon: SFSymbol;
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
      title: newLeadsLabel(leads),
      subtitle: oldest ? `cel mai vechi a venit ${agoLabel(oldest, now)}` : null,
      icon: "person.badge.plus",
      tone: "copper",
      pathname: "/leads",
    });
  }
  const chats = whole(counts.whatsapp);
  if (counts.whatsappConnected === true && chats > 0) {
    rows.push({ key: "whatsapp", title: unreadChatsLabel(chats), subtitle: "pe WhatsApp", icon: "message", tone: "green", pathname: "/whatsapp" });
  }
  const matches = whole(counts.newMatches);
  if (matches > 0) {
    rows.push({ key: "matches", title: newMatchesLabel(matches), subtitle: "pentru cererile clienților tăi", icon: "sparkles", tone: "teal", pathname: "/clients" });
  }
  return rows;
}
