// The platform administrator's Acasă and requests, without interface: the model's „Administrator platformă” account.
// Words about a request come written by the CRM; here are the grid, the figures and the bar. No React Native imports.
import type {
  DecideMobilePlatformRegistrationOutput,
  DecideMobilePlatformSubscriptionOutput,
  GetMobilePlatformHomeOutput,
  GetMobilePlatformRegistrationOutput,
  ListMobilePlatformRegistrationsOutput,
  ListMobilePlatformSubscriptionsOutput,
} from "./api.gen";
import { NO_FIGURE } from "./home";

export type PlatformHome = GetMobilePlatformHomeOutput;
export type PlatformRegistrations = ListMobilePlatformRegistrationsOutput;
export type PlatformRegistrationRow = PlatformRegistrations["requests"][number];
export type PlatformRegistration = GetMobilePlatformRegistrationOutput;
export type PlatformRegistrationDecision = DecideMobilePlatformRegistrationOutput;
export type PlatformSubscriptions = ListMobilePlatformSubscriptionsOutput;
export type PlatformSubscriptionRow = PlatformSubscriptions["requests"][number];
export type PlatformSubscriptionDecision = DecideMobilePlatformSubscriptionOutput;
export type PlatformDecision = "approve" | "reject";
export type PlatformLink = keyof PlatformHome["links"];

export const PLATFORM_HELLO = "Administrare";
export const PLATFORM_NAME = "Platforma Habitoo";
export const REGISTRATIONS_TITLE = "Cereri de înscriere";
export const SUBSCRIPTIONS_TITLE = "Cereri abonament";
export const PLATFORM_LINK_FAILED = "Pagina nu a putut fi deschisă";

/** Where an icon or a figure leads: a screen of the app, or a SuperAdmin page of the site, opened in the browser. */
export type PlatformScreen = "/platform/registrations" | "/platform/subscriptions" | "/platform/tickets" | "/platform/portals" | "/platform/agencies" | "/platform/users" | "/platform/stats" | "/notification-settings";
export type PlatformTarget = { screen: PlatformScreen } | { link: PlatformLink };

export interface PlatformGridItem {
  /** Its drawing and colours are in lib/home-icons.ts, by `key`. */
  key: string;
  label: string;
  /** The full name, for a screen reader; a page of the site says so. */
  name: string;
  target: PlatformTarget;
}

const inBrowser = (name: string) => `${name}, se deschide în browser`;
export const AGENCIES_TITLE = "Agenții";
export const USERS_TITLE = "Utilizatori";
export const TICKETS_TITLE = "Tichete";
export const PORTALS_TITLE = "Activări portaluri";
export const STATS_TITLE = "Statistici";

/** The model's groups, in its order and with its names. Only „Mai mult în browser” leaves the app. */
export const PLATFORM_GROUPS: { title: string; items: PlatformGridItem[] }[] = [
  {
    title: "De rezolvat",
    items: [
      { key: "platform-registrations", label: "Cereri de înscriere", name: "Cereri de înscriere", target: { screen: "/platform/registrations" } },
      { key: "platform-subscriptions", label: "Cereri abonament", name: "Cereri abonament", target: { screen: "/platform/subscriptions" } },
      { key: "platform-tickets", label: TICKETS_TITLE, name: TICKETS_TITLE, target: { screen: "/platform/tickets" } },
      { key: "platform-portals", label: PORTALS_TITLE, name: PORTALS_TITLE, target: { screen: "/platform/portals" } },
    ],
  },
  {
    title: "Platformă",
    items: [
      { key: "platform-agencies", label: AGENCIES_TITLE, name: AGENCIES_TITLE, target: { screen: "/platform/agencies" } },
      { key: "platform-users", label: USERS_TITLE, name: USERS_TITLE, target: { screen: "/platform/users" } },
      { key: "platform-stats", label: STATS_TITLE, name: STATS_TITLE, target: { screen: "/platform/stats" } },
      { key: "platform-web", label: "Mai mult în browser", name: inBrowser("Mai mult în browser"), target: { link: "web" } },
    ],
  },
  { title: "Cont", items: [{ key: "notification-settings", label: "Setări notificări", name: "Setări notificări", target: { screen: "/notification-settings" } }] },
];

export interface PlatformFigure {
  key: "registrations" | "subscriptions" | "tickets";
  value: string;
  label: string;
  said: string;
  target: PlatformTarget;
}

const known = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** The three figures, in the model's order. A number the CRM did not give shows „–”, never a made-up zero. */
export function platformFigures(home: Pick<PlatformHome, "registrations" | "subscriptions" | "tickets"> | null | undefined): PlatformFigure[] {
  const figure = (value: unknown) => (known(value) ? String(Math.floor(value)) : NO_FIGURE);
  const said = (value: string, label: string, opens: string) => `${value === NO_FIGURE ? "Număr necunoscut" : value} ${label}. Deschide ${opens}`;
  const registrations = figure(home?.registrations);
  const subscriptions = figure(home?.subscriptions);
  const tickets = figure(home?.tickets);
  return [
    { key: "registrations", value: registrations, label: "înscrieri", said: said(registrations, "cereri de înscriere", REGISTRATIONS_TITLE), target: { screen: "/platform/registrations" } },
    { key: "subscriptions", value: subscriptions, label: "abonamente", said: said(subscriptions, "cereri de abonament", SUBSCRIPTIONS_TITLE), target: { screen: "/platform/subscriptions" } },
    { key: "tickets", value: tickets, label: "tichete", said: said(tickets, "tichete deschise", TICKETS_TITLE), target: { screen: "/platform/tickets" } },
  ];
}

/** The bottom bar of the administrator, as in the model: each item is a screen of the app. */
export const PLATFORM_BAR: { key: "home" | "agencies" | "tickets" | "users"; title: string; screen: PlatformScreen | null }[] = [
  { key: "home", title: "Acasă", screen: null },
  { key: "agencies", title: AGENCIES_TITLE, screen: "/platform/agencies" },
  { key: "tickets", title: TICKETS_TITLE, screen: "/platform/tickets" },
  { key: "users", title: USERS_TITLE, screen: "/platform/users" },
];

/**
 * What the administrator's „+” does. The site's only creating action for an administrator is „Agenție nouă”, a long
 * form with an account and a company lookup that stays on the site, so the „+” opens the requests waiting for an answer.
 */
export const PLATFORM_PLUS = { title: REGISTRATIONS_TITLE, screen: "/platform/registrations" } as const;

/** Where an administrator's notification leads on the phone; null for every other notification and for an agency account. */
export function platformNoticeRoute(
  notice: { platform?: { kind: string; id: string | null } | null | undefined },
  isPlatformAdmin: boolean | null | undefined,
): "/platform/registrations" | "/platform/subscriptions" | { pathname: "/platform/subscriptions"; params: { focus: string } } | null {
  if (isPlatformAdmin !== true || !notice.platform) return null;
  if (notice.platform.kind === "registration") return "/platform/registrations";
  if (notice.platform.kind === "subscription") return notice.platform.id ? { pathname: "/platform/subscriptions", params: { focus: notice.platform.id } } : "/platform/subscriptions";
  return null;
}

/** Whether a rejection may be sent: a required reason must be written. */
export function reasonMissing(ask: { reasonRequired: boolean } | null | undefined, reason: string): boolean {
  return ask?.reasonRequired === true && reason.trim() === "";
}

export type PlatformFilter = "pending" | "all";
export const PLATFORM_FILTERS: readonly { value: PlatformFilter; label: string }[] = [
  { value: "pending", label: "În așteptare" },
  { value: "all", label: "Toate" },
];

/**
 * The subscription requests a filter shows. A request a notification points at, and one just answered on this screen,
 * stay in „În așteptare” even when no longer waiting, so their result can be read.
 */
export function shownSubscriptions(rows: readonly PlatformSubscriptionRow[], filter: PlatformFilter, keep: readonly (string | null | undefined)[] = []): PlatformSubscriptionRow[] {
  return filter === "all" ? [...rows] : rows.filter((row) => row.pending || keep.includes(row.id));
}
