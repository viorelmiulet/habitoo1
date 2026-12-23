// Notifications and WhatsApp: shapes from the CRM and the words shown for them.
import type { SFSymbol } from "expo-symbols";

import type { GetMobileInboxCountsOutput, GetMobileWhatsappInboxOutput, GetMobileWhatsappThreadOutput, ListMobileNotificationsOutput } from "./api.gen";

export type Notice = ListMobileNotificationsOutput["notifications"][number];
export type InboxCounts = GetMobileInboxCountsOutput;
export type WhatsappInbox = GetMobileWhatsappInboxOutput;
export type Conversation = WhatsappInbox["conversations"][number];
export type Thread = GetMobileWhatsappThreadOutput;
export type ThreadMessage = Thread["messages"][number];
/** Who a conversation is with: a contact, a lead, or just a number. */
export type ThreadTarget = { contactId: string } | { leadId: string } | { phone: string };

export const NO_COUNTS: InboxCounts = { notifications: 0, whatsapp: 0, whatsappConnected: false, newLeads: 0, oldestNewLeadAt: null, newMatches: 0 };

/** WhatsApp's own receiver-in-a-bubble shape, in the app's ink like every other symbol. */
export const WHATSAPP_SYMBOL: SFSymbol = "phone.bubble";

export function noticeSymbol(kind: Notice["kind"]): SFSymbol {
  if (kind === "lead") return "person.badge.plus";
  if (kind === "match") return "sparkles";
  if (kind === "activity") return "calendar";
  if (kind === "portal") return "globe";
  return "bell";
}

/** The screen a notification opens, or null when it lives only on the site. */
export function noticeRoute(opens: Notice["opens"]): { pathname: string; params?: Record<string, string> } | null {
  if (!opens) return null;
  const { screen, id } = opens;
  if (screen === "leads") return { pathname: "/leads" };
  if (screen === "matches") return { pathname: "/clients" };
  if (!id) return null;
  if (screen === "property") return { pathname: `/property/${id}` };
  if (screen === "portals") return { pathname: "/property-portals", params: { id } };
  if (screen === "request") return { pathname: `/request/${id}` };
  if (screen === "contact") return { pathname: `/contact/${id}` };
  if (screen === "lead") return { pathname: `/lead/${id}` };
  return null;
}

const two = (n: number) => String(n).padStart(2, "0");

/** Today: the hour. Otherwise: the day. */
export function inboxTime(iso: string | null, now: Date): string {
  if (!iso) return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const sameDay = at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === now.getDate();
  return sameDay ? `${two(at.getHours())}:${two(at.getMinutes())}` : `${two(at.getDate())}.${two(at.getMonth() + 1)}`;
}

/** Under a message: the hour today, the day and the hour otherwise. */
export function messageTime(iso: string | null, now: Date): string {
  if (!iso) return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const hour = `${two(at.getHours())}:${two(at.getMinutes())}`;
  const day = inboxTime(iso, now);
  return day === hour ? hour : `${day}, ${hour}`;
}

/** The same words as on the site; a QR connection says „Eșuat” for a message that did not leave. */
export function sentLabel(status: ThreadMessage["status"], viaQr: boolean): string {
  if (status === "pending") return "Se trimite…";
  if (status === "delivered") return "Livrat";
  if (status === "read") return "Citit";
  if (status === "failed") return viaQr ? "Eșuat" : "Netrimis";
  return "Trimis";
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** By name without diacritics, or by the digits of the number. */
export function findConversations(list: Conversation[], query: string): Conversation[] {
  const q = fold(query.trim());
  if (!q) return list;
  const digits = q.replace(/\D/g, "");
  return list.filter((c) => fold(c.name).includes(q) || (c.waName ? fold(c.waName).includes(q) : false) || (digits.length >= 2 && c.phone.replace(/\D/g, "").includes(digits)));
}

/** „Viorel Popescu” → first name „Viorel”, last name „Popescu”. */
export function splitName(full: string | null | undefined): { first: string; last: string } {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

export function threadTarget(params: { contactId?: string; leadId?: string; phone?: string }): ThreadTarget | null {
  if (params.contactId) return { contactId: params.contactId };
  if (params.leadId) return { leadId: params.leadId };
  if (params.phone) return { phone: params.phone };
  return null;
}

/** „9+” past nine, nothing at zero. */
export function badgeText(count: number): string | null {
  if (count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}
