import type { SFSymbol } from "expo-symbols";

import type { ActivityKind } from "./agenda";
import type { WaitingTone } from "./home";

export const QUICK_ADD_TITLE = "Adăugare rapidă";
export const QUICK_ADD_CANCEL = "Renunță";
export const QUICK_ADD_HEADING = "Ce vrei să adaugi?";

/** The activity kind a viewing is saved with (`ACTIVITY_KINDS` in `lib/agenda`). */
export const VIEWING_KIND: ActivityKind = "viewing";

export type QuickAddRoute = "/property-form" | "/contact-form" | "/new-lead" | "/request-form" | "/activity-form";

export interface QuickAddOption {
  label: string;
  /** A few words under the name: what the form asks for. */
  hint: string;
  /** The tint of the tile's circle; the colors live once in `lib/theme.ts`. */
  tone: WaitingTone;
  /** SF Symbol; Android and Quick view draw its Material twin from `lib/symbols`. */
  icon: SFSymbol;
  pathname: QuickAddRoute;
  params?: Record<string, string>;
}

/** What the bottom "+" offers, in the order of the site's „Adăugare rapidă”. Contract has no screen on the phone. */
export const QUICK_ADD: QuickAddOption[] = [
  { label: "Proprietate", hint: "apartament, casă, teren", tone: "copper", icon: "house", pathname: "/property-form" },
  { label: "Contact", hint: "proprietar sau client", tone: "teal", icon: "person", pathname: "/contact-form" },
  { label: "Lead", hint: "nume și telefon", tone: "green", icon: "person.badge.plus", pathname: "/new-lead" },
  { label: "Cerere", hint: "ce caută un client", tone: "copper", icon: "magnifyingglass", pathname: "/request-form" },
  { label: "Activitate", hint: "apel, întâlnire, task", tone: "teal", icon: "checklist", pathname: "/activity-form" },
  { label: "Vizionare", hint: "zi, oră, client", tone: "green", icon: "calendar", pathname: "/activity-form", params: { kind: VIEWING_KIND, title: "Vizionare" } },
];

/** What a screen reader says for a tile: the name, then the hint. */
export const quickAddLabel = (option: QuickAddOption) => `${option.label}, ${option.hint}`;
