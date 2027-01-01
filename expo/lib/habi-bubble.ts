// HM2 — Habi as a bubble on the phone, as on the site (src/components/app/ai-bubble/AiAgentBubble.tsx): where it
// stands, when it shows and what it opens. No React Native imports: the rules run under `bun test`.

/** The site's sizes: 70 pt wide and 12 pt from the right edge under 760 pt, 92 and 26 from there (`--habi-w`, `--habi-right`). */
export const BUBBLE_WIDE_FROM = 760;
export function bubbleSize(windowWidth: number): { width: number; height: number; right: number } {
  const wide = windowWidth >= BUBBLE_WIDE_FROM;
  const width = wide ? 92 : 70;
  // The drawing is 130 × 160.
  return { width, height: Math.round((width * 160) / 130), right: wide ? 26 : 12 };
}

/** The space kept between the bubble and whatever is fixed under it (the site's `BUBBLE_GAP`). */
export const BUBBLE_GAP = 12;

/**
 * How far the bubble's bottom edge stands from the screen's bottom edge: above the home indicator and above whatever
 * the shown screen has fixed at its bottom (the tab bar with its „+”, a row of buttons, a message field), which says
 * its height through `useToastClearance`, counted from the safe-area edge, as for the short messages.
 */
export function bubbleBottom(input: { inset: number; clearance: number }): number {
  return Math.max(0, input.inset) + Math.max(0, input.clearance) + BUBBLE_GAP;
}

/** The room a list leaves under its last row while the bubble is on screen, so the row can be scrolled above it (the site's `.hb-view` rule). */
export function bubbleRoom(windowWidth: number, shown: boolean): number {
  return shown ? bubbleSize(windowWidth).height + BUBBLE_GAP + 6 : 0;
}

const clean = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

/**
 * The screens that never have the bubble: the conversation itself, signing in, choosing Habi, the agreement for AI,
 * deleting the account, the windows opened over a screen and the platform administrator's screens.
 */
const WITHOUT = ["/habi", "/sign-in", "/my-habi", "/ai-consent", "/delete-account", "/quick-add", "/new-lead", "/oauth-callback", "/google-return", "/platform"] as const;
export function bubbleOnScreen(pathname: string): boolean {
  const path = clean(pathname);
  return !WITHOUT.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/**
 * Whether the assistant counts as switched on, by the site's rule (`assistantShown`): the CRM's answer has the last
 * word; while it has not answered, the last answer this account got on this phone. An older server that does not
 * say (`undefined`) hides nothing, as for the grid.
 */
export function bubbleAssistantOn(input: { answered: boolean; enabled: boolean | null | undefined; remembered: boolean | null }): boolean {
  return input.answered ? input.enabled !== false : input.remembered === true;
}

export type BubbleState = {
  signedIn: boolean;
  /** The agency's interface, not the platform administrator's. */
  workspace: "agency" | "platform";
  /** The role is known: before it, a loading screen stands in front. */
  roleKnown: boolean;
  assistantOn: boolean;
  pathname: string;
  keyboardUp: boolean;
  /** „Turul cu Habi” is open; `tourAtBubble` while it shows the bubble itself. */
  touring: boolean;
  tourAtBubble: boolean;
};
export function bubbleShown(state: BubbleState): boolean {
  if (!state.signedIn || !state.roleKnown || state.workspace !== "agency" || !state.assistantOn) return false;
  if (state.keyboardUp || !bubbleOnScreen(state.pathname)) return false;
  // In the tour Habi is the guide; the bubble shows only while the guide points at its place.
  return !state.touring || state.tourAtBubble;
}

const ID = /^\/(property|lead|contact)\/([^/]+)$/;
/** What the conversation is opened with, as on the site: Acasă, or the property, lead or contact on screen. */
export function bubbleOpens(pathname: string): { home?: "1"; propertyId?: string; leadId?: string; contactId?: string } {
  const path = clean(pathname);
  if (path === "/") return { home: "1" };
  const found = ID.exec(path);
  const id = found?.[2] ? decodeURIComponent(found[2]) : "";
  if (!found || !id || id.startsWith("[")) return {};
  return found[1] === "property" ? { propertyId: id } : found[1] === "lead" ? { leadId: id } : { contactId: id };
}

/** What the tour marks as the bubble's place. */
export const BUBBLE_TOUR = { place: "corner", target: "habi" } as const;
