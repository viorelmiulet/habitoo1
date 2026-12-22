import type { SFSymbol } from "expo-symbols";

import type { ActivityKind } from "./agenda";

export const QUICK_ADD_TITLE = "Adăugare rapidă";
export const QUICK_ADD_CANCEL = "Renunță";

/** The activity kind a viewing is saved with (`ACTIVITY_KINDS` in `lib/agenda`). */
export const VIEWING_KIND: ActivityKind = "viewing";

export type QuickAddRoute = "/property-form" | "/contact-form" | "/new-lead" | "/request-form" | "/activity-form";

export interface QuickAddOption {
  label: string;
  /** SF Symbol; Android and Quick view draw its Material twin from `lib/symbols`. */
  icon: SFSymbol;
  pathname: QuickAddRoute;
  params?: Record<string, string>;
}

/** What the bottom "+" offers, in the order of the site's „Adăugare rapidă”. Contract has no screen on the phone. */
export const QUICK_ADD: QuickAddOption[] = [
  { label: "Proprietate", icon: "house", pathname: "/property-form" },
  { label: "Contact", icon: "person", pathname: "/contact-form" },
  { label: "Lead", icon: "person.badge.plus", pathname: "/new-lead" },
  { label: "Cerere", icon: "magnifyingglass", pathname: "/request-form" },
  { label: "Activitate", icon: "checklist", pathname: "/activity-form" },
  { label: "Vizionare", icon: "calendar", pathname: "/activity-form", params: { kind: VIEWING_KIND, title: "Vizionare" } },
];
