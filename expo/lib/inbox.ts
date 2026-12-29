// Notifications: shapes from the CRM and the words shown for them.
import type { SFSymbol } from "expo-symbols";

import type { GetMobileInboxCountsOutput, ListMobileNotificationsOutput } from "./api.gen";

export type Notice = ListMobileNotificationsOutput["notifications"][number];
export type InboxCounts = GetMobileInboxCountsOutput;
/** The CRM still counts WhatsApp conversations for installed builds; this one shows none of them. */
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

/** „Viorel Popescu” → first name „Viorel”, last name „Popescu”. */
export function splitName(full: string | null | undefined): { first: string; last: string } {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

/** „9+” past nine, nothing at zero. */
export function badgeText(count: number): string | null {
  if (count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}
