// Rules of the Notificări screen without interface. No React Native imports: they run under `bun test`.
import type { IconName } from "@/components/app/Icon";

import type { ListMobileNotificationsOutput } from "./api.gen";
import { counted, type WaitingTone, whole } from "./home";
import type { Notice } from "./inbox";
import { startOfDay } from "./schedule";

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

export type NoticeRow = { type: "day"; key: string; title: string } | { type: "notice"; key: string; notice: Notice; first: boolean };

/** The list as rows: a small title before each run of notifications from the same day. The order stays as it came. */
export function noticeRows(list: readonly Notice[], now: Date): NoticeRow[] {
  const rows: NoticeRow[] = [];
  let current: string | null = null;
  for (const notice of list) {
    const title = noticeDayTitle(notice.createdAt, now);
    const first = title !== current;
    if (first) {
      rows.push({ type: "day", key: `day-${notice.id}`, title });
      current = title;
    }
    rows.push({ type: "notice", key: notice.id, notice, first });
  }
  return rows;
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

/** The first row of „Toate” (any portal notification) and of „Necitite” (an unread one); none on „Portaluri” or without counts. */
export function portalSummary(tab: NoticeTab, portal: PortalNotices | null | undefined): PortalSummary | null {
  if (tab === "portal" || !portal) return null;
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

/** The app's own line icon of a notification (components/app/Icon.tsx). */
export function noticeIcon(kind: Notice["kind"]): IconName {
  if (kind === "lead") return "userplus";
  if (kind === "match") return "sparkles";
  if (kind === "activity") return "calendar";
  if (kind === "portal") return "globe";
  return "bell";
}

/**
 * The number beside „Necitite”: the unread notifications that list holds, which leaves the portal ones out.
 * Null at zero, and without the server's portal counts, when the share of portal ones is unknown.
 */
export function unreadTabCount(unread: number | null | undefined, portal: PortalNotices | null | undefined): string | null {
  if (!portal) return null;
  const count = Math.max(0, whole(unread) - whole(portal.unread));
  return count === 0 ? null : count > 999 ? "999+" : String(count);
}

export const NOTICE_EMPTY: Record<NoticeTab, { title: string; description?: string }> = {
  main: { title: "Nicio notificare", description: "Ești la zi cu tot. Lead-urile noi, potrivirile și veștile de pe portaluri apar aici." },
  unread: { title: "Ești la zi cu tot", description: "Nu ai nicio notificare necitită." },
  portal: { title: "Nicio notificare despre portaluri" },
};
