// Rules of the Notificări screen without interface. No React Native imports: they run under `bun test`.
import type { IconName } from "@/components/app/Icon";

import type { ListMobileNotificationsOutput } from "./api.gen";
import { counted, tally, type WaitingTone, whole } from "./home";
import type { Conversation, Notice } from "./inbox";
import { clock, startOfDay } from "./schedule";

/** The three lists of the screen; the value is the `filter` the CRM takes. */
export type NoticeTab = "main" | "unread" | "portal";

export const NOTICE_TABS: { label: string; value: NoticeTab }[] = [
  { label: "Toate", value: "main" },
  { label: "Necitite", value: "unread" },
  { label: "Portaluri", value: "portal" },
];

/** How many portal notifications the agent has; missing from an older server, and on the „Portaluri” list. */
export type PortalNotices = NonNullable<ListMobileNotificationsOutput["portal"]>;

/** What a list shows, whatever the server sent: „Toate” without portals, „Necitite” unread and without portals, „Portaluri” only portals. */
export function noticesFor(tab: NoticeTab, list: readonly Notice[]): Notice[] {
  if (tab === "portal") return list.filter((n) => n.kind === "portal");
  if (tab === "unread") return list.filter((n) => n.kind !== "portal" && !n.read);
  return list.filter((n) => n.kind !== "portal");
}

/** Where the next page starts in the server's list: what is loaded, but on „Necitite” only what is still unread, since an opened notification leaves that list. */
export function nextNoticeOffset(tab: NoticeTab, items: readonly Pick<Notice, "read">[]): number {
  return tab === "unread" ? items.filter((n) => !n.read).length : items.length;
}

const DAYS = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];
const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

/** „Azi”, „Ieri”, then the written date: „luni, 21 decembrie”. */
export function noticeDayTitle(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "Mai demult";
  const days = Math.round((startOfDay(now).getTime() - startOfDay(at).getTime()) / 86_400_000);
  if (days <= 0) return "Azi";
  if (days === 1) return "Ieri";
  return `${DAYS[at.getDay()]}, ${at.getDate()} ${MONTHS[at.getMonth()]}`;
}

/** An unread WhatsApp conversation, shown among the notifications as in the model: who wrote, the last message, when. */
export interface ChatNotice extends Pick<Conversation, "phone" | "contactId" | "leadId" | "waName"> {
  id: string;
  name: string;
  text: string;
  at: string;
}

const validTime = (iso: string | null | undefined): iso is string => typeof iso === "string" && !Number.isNaN(new Date(iso).getTime());

/**
 * The conversations with something unread, the most recent first: the same ones the bell and Acasă count. The last
 * message is quoted only when it is the client's; a contact with two numbers has two conversations, so the key is the number.
 */
export function chatNotices(conversations: readonly Conversation[]): ChatNotice[] {
  return conversations
    .filter((c) => whole(c.unread) > 0 && validTime(c.lastAt))
    .map((c) => ({
      id: `chat-${c.phone}`,
      name: c.name.trim() || c.phone,
      text: c.lastMine ? "" : c.lastText.trim(),
      at: c.lastAt as string,
      phone: c.phone,
      contactId: c.contactId,
      leadId: c.leadId,
      waName: c.waName,
    }))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

/** A day's portal notifications of one kind, counted by the CRM. An older server does not send them. */
export type PortalDay = NonNullable<ListMobileNotificationsOutput["portalDays"]>[number];

/** A day's portal news as one row among the notifications, as in the model: what happened, to how many listings, when. */
export interface PortalNotice {
  id: string;
  title: string;
  body: string;
  at: string;
  unread: boolean;
  /** Something went wrong (listings with portal errors, a republish that sent nothing): the row is tinted and points to „Portaluri”. */
  failed: boolean;
}

/**
 * The rows for the portal groups the CRM sent; a group with nothing in it, or of a kind the app does not know, gives
 * none. A republish that sent nothing but had errors still gets its row: a whole failure must not go unseen.
 */
export function portalNotices(days: readonly PortalDay[] | null | undefined): PortalNotice[] {
  return (days ?? []).flatMap((day): PortalNotice[] => {
    if (!validTime(day.at)) return [];
    const listings = whole(day.listings);
    const portals = whole(day.portals);
    const on = portals > 0 ? `Pe ${counted(portals, { one: "un portal", many: "portaluri" })}.` : null;
    const row = { id: `portal-${day.day}-${day.kind}`, at: day.at, unread: day.unread === true };
    if (day.kind === "republished") {
      const errors = whole(day.errors);
      const body = errors > 0 ? `Republicarea s-a încheiat cu ${counted(errors, { one: "o eroare", many: "erori" })}.` : "Republicarea s-a încheiat.";
      if (listings === 0) return errors > 0 ? [{ ...row, title: "Nicio republicare reușită", body, failed: true }] : [];
      // The CRM's report counts sendings (a listing on a portal), not listings: the title says so.
      return [{ ...row, title: tally(listings, "republicare reușită", "republicări reușite"), body, failed: false }];
    }
    if (listings === 0) return [];
    // The CRM counts here any portal error still open, also on a listing that is already published: „cu erori”, not „nepublicate”.
    if (day.kind === "failed") return [{ ...row, title: tally(listings, "anunț cu erori de publicare", "anunțuri cu erori de publicare"), body: on ? `${on} Vezi ce lipsește.` : "Vezi ce lipsește.", failed: true }];
    if (day.kind === "published") return [{ ...row, title: tally(listings, "anunț publicat", "anunțuri publicate"), body: on ?? "Publicarea s-a încheiat.", failed: false }];
    return [];
  });
}

export type NoticeEntry = { type: "notice"; notice: Notice } | { type: "chat"; chat: ChatNotice } | { type: "portal"; portal: PortalNotice };

/**
 * Notifications, unread conversations and the days' portal news as one list. The notifications keep the order they
 * came in; each of the others goes before the first notification older than it. „Portaluri” holds only notifications.
 */
export function noticeEntries(tab: NoticeTab, notices: readonly Notice[], chats: readonly ChatNotice[], portals: readonly PortalNotice[] = []): NoticeEntry[] {
  const time = (entry: NoticeEntry) => new Date(entry.type === "notice" ? entry.notice.createdAt : entry.type === "chat" ? entry.chat.at : entry.portal.at).getTime();
  const extra: NoticeEntry[] = tab === "portal" ? [] : [...chats.map((chat) => ({ type: "chat" as const, chat })), ...portals.filter((portal) => tab === "main" || portal.unread).map((portal) => ({ type: "portal" as const, portal }))];
  extra.sort((a, b) => time(b) - time(a));
  const entries: NoticeEntry[] = [];
  for (const notice of notices) {
    const at = new Date(notice.createdAt).getTime();
    while (extra[0] && !(time(extra[0]) < at)) entries.push(extra.shift() as NoticeEntry);
    entries.push({ type: "notice", notice });
  }
  return [...entries, ...extra];
}

export type NoticeRow =
  | { type: "day"; key: string; title: string }
  | { type: "notice"; key: string; notice: Notice; first: boolean }
  | { type: "chat"; key: string; chat: ChatNotice; first: boolean }
  | { type: "portal"; key: string; portal: PortalNotice; first: boolean };

/** The list as rows: a small title before each run of entries from the same day. The order stays as it came. */
export function entryRows(list: readonly NoticeEntry[], now: Date): NoticeRow[] {
  const rows: NoticeRow[] = [];
  let current: string | null = null;
  for (const entry of list) {
    const id = entry.type === "notice" ? entry.notice.id : entry.type === "chat" ? entry.chat.id : entry.portal.id;
    const title = noticeDayTitle(entry.type === "notice" ? entry.notice.createdAt : entry.type === "chat" ? entry.chat.at : entry.portal.at, now);
    const first = title !== current;
    if (first) {
      rows.push({ type: "day", key: `day-${id}`, title });
      current = title;
    }
    if (entry.type === "notice") rows.push({ type: "notice", key: id, notice: entry.notice, first });
    else if (entry.type === "chat") rows.push({ type: "chat", key: id, chat: entry.chat, first });
    else rows.push({ type: "portal", key: id, portal: entry.portal, first });
  }
  return rows;
}

/** The same for notifications alone. */
export function noticeRows(list: readonly Notice[], now: Date): NoticeRow[] {
  return entryRows(
    list.map((notice) => ({ type: "notice", notice })),
    now,
  );
}

/** When something came, as the model writes it: „acum 12 min”, „acum o oră”, then the hour; yesterday „ieri, 21:10”. */
export function noticeTime(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const days = Math.round((startOfDay(now).getTime() - startOfDay(at).getTime()) / 86_400_000);
  if (days === 1) return `ieri, ${clock(at)}`;
  if (days > 1) return clock(at);
  const minutes = Math.round((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "acum";
  if (minutes < 60) return `acum ${minutes} min`;
  return minutes < 120 ? "acum o oră" : clock(at);
}

/** The lead behind a notification that still waits for an answer: an unread „lead nou” that opens a lead. Null otherwise. */
export function noticeLeadId(notice: Pick<Notice, "kind" | "read" | "opens">): string | null {
  return !notice.read && notice.kind === "lead" && notice.opens?.screen === "lead" && notice.opens.id ? notice.opens.id : null;
}

/** „o notificare necitită”, „2 notificări necitite”, „20 de notificări necitite”; at zero, „nicio notificare nouă”. */
export function unreadNoticesLabel(count: number): string {
  const unread = whole(count);
  return unread === 0 ? "nicio notificare nouă" : counted(unread, { one: "o notificare necitită", many: "notificări necitite" });
}

export interface PortalSummary {
  title: "Portaluri";
  subtitle: string;
  /** Carries the unread dot. */
  unread: boolean;
}

/**
 * The first row of „Toate” (any portal notification) and of „Necitite” (an unread one); none on „Portaluri” or without
 * counts. It stands in for the days' portal rows: with those from the CRM (`days` not null) there is no such row.
 */
export function portalSummary(tab: NoticeTab, portal: PortalNotices | null | undefined, days?: readonly PortalDay[] | null): PortalSummary | null {
  if (tab === "portal" || !portal || days) return null;
  const unread = whole(portal.unread);
  if (tab === "main" ? whole(portal.total) === 0 : unread === 0) return null;
  return { title: "Portaluri", subtitle: unreadNoticesLabel(unread), unread: unread > 0 };
}

/** The counts after notifications were marked read: all of them without `opened`, else one less when it was an unread portal one. */
export function portalAfterRead(portal: PortalNotices | null, opened?: Pick<Notice, "kind" | "read">): PortalNotices | null {
  if (!portal) return null;
  if (!opened) return { ...portal, unread: 0 };
  if (opened.kind !== "portal" || opened.read) return portal;
  return { ...portal, unread: Math.max(0, whole(portal.unread) - 1) };
}

/** The tint of an unread notification's circle; null keeps the brass one. The colors live once in `lib/theme.ts`. */
export function noticeTone(kind: Notice["kind"]): WaitingTone | null {
  if (kind === "lead") return "copper";
  if (kind === "match") return "teal";
  return null;
}

export type NoticeToneName = "success" | "error" | "info" | "neutral";
/** The tone in words, read out before the title: tone is never told by colour alone. */
export const NOTICE_TONE_LABEL: Record<NoticeToneName, string> = { success: "Reușită", error: "Eroare", info: "Informare", neutral: "" };

/**
 * What a notification shows: the CRM's short title, detail and tone (the same rule as the site's bell). An older
 * server sends none, so the saved title and text are shown as they are; a tone the app does not know is neutral.
 */
export function noticeDisplay(notice: Pick<Notice, "title" | "body" | "display">): { title: string; detail: string | null; tone: NoticeToneName } {
  const sent = notice.display;
  if (!sent || typeof sent.title !== "string" || !sent.title.trim()) return { title: notice.title, detail: notice.body?.trim() || null, tone: "neutral" };
  const tone = sent.tone === "success" || sent.tone === "error" || sent.tone === "info" ? sent.tone : "neutral";
  return { title: sent.title.trim(), detail: sent.detail?.trim() || null, tone };
}

/** The icon says the tone by its shape: a tick for a success, a warning triangle for an error; other news keep their kind's icon. */
export function noticeToneIcon(tone: NoticeToneName, kind: Notice["kind"]): IconName {
  if (tone === "success") return "checkcircle";
  if (tone === "error") return "alert";
  if (tone === "info" && (kind === "portal" || kind === "other")) return "info";
  return noticeIcon(kind);
}

/** The app's own line icon of a notification (components/app/Icon.tsx). */
export function noticeIcon(kind: Notice["kind"]): IconName {
  if (kind === "lead") return "userplus";
  if (kind === "match") return "sparkles";
  if (kind === "activity") return "calendar";
  if (kind === "portal") return "globe";
  return "bell";
}

/**
 * The number beside „Necitite”: the unread notifications that list holds, which leaves the portal ones out, plus the
 * unread conversations and the unread portal rows shown among them (`extra`).
 * Null at zero, and without the server's portal counts, when the share of portal ones is unknown.
 */
export function unreadTabCount(unread: number | null | undefined, portal: PortalNotices | null | undefined, extra = 0): string | null {
  if (!portal) return null;
  const count = Math.max(0, whole(unread) - whole(portal.unread)) + whole(extra);
  return count === 0 ? null : count > 999 ? "999+" : String(count);
}

/**
 * The number beside „Portaluri”: the unread portal notifications. It takes over from the summary row once the days'
 * rows stand in for it (`days` not null), so that a portal notification outside those rows (about the account, an
 * older one) still shows somewhere. Null at zero, without the counts, and with an older server, which keeps the row.
 */
export function portalTabCount(portal: PortalNotices | null | undefined, days: readonly PortalDay[] | null | undefined): string | null {
  if (!portal || !days) return null;
  const count = whole(portal.unread);
  return count === 0 ? null : count > 99 ? "99+" : String(count);
}

export const NOTICE_EMPTY: Record<NoticeTab, { title: string; description?: string }> = {
  main: { title: "Nicio notificare", description: "Ești la zi cu tot. Lead-urile noi, potrivirile și veștile de pe portaluri apar aici." },
  unread: { title: "Ești la zi cu tot", description: "Nu ai nicio notificare necitită." },
  portal: { title: "Nicio notificare despre portaluri" },
};
