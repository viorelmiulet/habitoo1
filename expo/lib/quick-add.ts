import type { IconName } from "@/components/app/Icon";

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
  /** The tint of the tile's circle: plain grey or one of the model's tints; the colors live once in `lib/theme.ts`. */
  tone: WaitingTone | "plain";
  /** The app's own line icon (components/app/Icon.tsx). */
  icon: IconName;
  pathname: QuickAddRoute;
  params?: Record<string, string>;
}

/** What the bottom "+" offers: the site's „Adăugare rapidă”, in the order of the approved model. Contract has no screen on the phone. */
export const QUICK_ADD: QuickAddOption[] = [
  { label: "Proprietate", hint: "apartament, casă, teren", tone: "plain", icon: "house", pathname: "/property-form" },
  { label: "Lead", hint: "nume și telefon", tone: "copper", icon: "userplus", pathname: "/new-lead" },
  { label: "Contact", hint: "proprietar, client", tone: "plain", icon: "user", pathname: "/contact-form" },
  { label: "Cerere", hint: "ce caută un client", tone: "teal", icon: "search", pathname: "/request-form" },
  { label: "Vizionare", hint: "zi, oră, client", tone: "plain", icon: "calendar", pathname: "/activity-form", params: { kind: VIEWING_KIND, title: "Vizionare" } },
  { label: "Activitate", hint: "apel sau întâlnire", tone: "plain", icon: "list", pathname: "/activity-form" },
];

/** What a screen reader says for a tile: the name, then the hint. */
export const quickAddLabel = (option: QuickAddOption) => `${option.label}, ${option.hint}`;
