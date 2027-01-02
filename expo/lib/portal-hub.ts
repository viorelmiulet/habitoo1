// MB3 — portals on the phone: the agency's catalog and activation, the scheduled publication, work on several
// listings at once and the republication. Every rule, number and sentence is the CRM's; this file only decides what
// the screens send and how they arrange what they got. No React Native imports: the rules run under `bun test`.
import type {
  GetMobileAgencyPortalOutput,
  GetMobilePortalBulkActivityOutput,
  GetMobilePortalBulkStateOutput,
  GetMobilePropertyPortalsOutput,
  GetMobileRepublishOutput,
  ListMobileAgencyPortalsOutput,
  SetMobileAgencyPortalInput,
  StartMobilePortalBulkInput,
} from "./api.gen";

export type HubList = ListMobileAgencyPortalsOutput;
export type HubRow = HubList["portals"][number];
export type HubDetail = GetMobileAgencyPortalOutput;
export type HubAction = HubDetail["actions"][number];
export type BulkState = GetMobilePortalBulkStateOutput;
export type BulkPortal = BulkState["portals"][number];
export type BulkActivity = GetMobilePortalBulkActivityOutput;
export type Republish = GetMobileRepublishOutput;
type Portal = GetMobilePropertyPortalsOutput["portals"][number];

export const PORTALS_ROW = { label: "Portaluri", detail: "Activare și stare" } as const;
export const PORTALS_TITLE = "Portaluri";

/** The colour of a state: the four tones the CRM sends; anything else reads as quiet. */
export function hubTone(tone: string): "good" | "waiting" | "bad" | "quiet" {
  return tone === "good" || tone === "waiting" || tone === "bad" ? tone : "quiet";
}

/**
 * What a button of a portal's page sends; null while it may not be sent: the agreement is not ticked, the button is
 * switched off, or its question was not answered. `answered` is true only from the question the screen showed.
 */
export function hubRequest(id: string, action: HubAction, state: { consent: boolean; answered: boolean }): SetMobileAgencyPortalInput | null {
  if (action.disabled) return null;
  if (action.needsConsent && !state.consent) return null;
  if (action.question && !state.answered) return null;
  // The enum of an unknown newer action is never sent back.
  if (action.id === "__unknown__") return null;
  return { id, action: action.id, ...(action.needsConsent ? { consent: true } : {}), ...(action.question ? { confirmed: true } : {}) };
}

/** Why a button cannot be pressed now, in the CRM's words or the agreement's. */
export function hubBlocked(action: HubAction, consent: boolean): string | null {
  if (action.disabled) return action.disabled;
  return action.needsConsent && !consent ? "Bifează acordul de mai sus." : null;
}

/* ---------------------------------- Scheduled publication ---------------------------------- */

const two = (n: number) => String(n).padStart(2, "0");

/** The day and the time the agent picked, as the CRM wants them: Romania's wall clock, read off the picker as shown. */
export function scheduleInput(at: Date): { date: string; time: string } {
  return { date: `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`, time: `${two(at.getHours())}:${two(at.getMinutes())}` };
}

/** Where the picker starts: the portal's own schedule when it has one, else what the CRM proposes; null on an older server. */
export function scheduleStart(portal: Portal, scheduling: GetMobilePropertyPortalsOutput["scheduling"] | undefined): Date | null {
  const from = portal.schedule ?? scheduling;
  if (!from) return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from.date);
  const time = /^(\d{2}):(\d{2})$/.exec(from.time);
  if (!day || !time) return null;
  return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), Number(time[1]), Number(time[2]), 0, 0);
}

/** What the card offers for a schedule: nothing on an older server, which sends neither the words nor the rights. */
export function scheduleOffer(portal: Portal, scheduling: GetMobilePropertyPortalsOutput["scheduling"] | undefined): { line: string | null; create: string | null; change: string | null; publishNow: string | null; cancel: string | null } {
  const none = { line: null, create: null, change: null, publishNow: null, cancel: null };
  if (!scheduling) return none;
  if (portal.schedule) {
    const manage = portal.canManageSchedule === true;
    return { line: portal.schedule.label, create: null, change: manage ? scheduling.change : null, publishNow: manage ? scheduling.publishNow : null, cancel: manage ? scheduling.cancel : null };
  }
  return { ...none, create: portal.canSchedule === true ? scheduling.button : null };
}

/* ---------------------------------- Several listings at once ---------------------------------- */

/** The most listings one action takes, as on the site. */
export const BULK_MAX = 1000;
export const BULK_SELECT = "Selectează";
export const BULK_DONE = "Gata";
export const BULK_PUBLISH = "Publică";
export const BULK_WITHDRAW = "Retrage";
export const BULK_TOO_MANY = `Poți alege cel mult ${BULK_MAX} de anunțuri odată.`;

/** The chosen listings after a tap on one; the list never grows past the limit. */
export function toggleListing(chosen: readonly string[], id: string): string[] {
  if (chosen.includes(id)) return chosen.filter((item) => item !== id);
  return chosen.length >= BULK_MAX ? [...chosen] : [...chosen, id];
}

export function selectionLine(count: number): string {
  if (count === 0) return "Atinge anunțurile pe care le alegi.";
  return count === 1 ? "1 anunț ales" : `${count} ${count % 100 === 0 || count % 100 >= 20 ? "de " : ""}anunțuri alese`;
}

/** The ticked portals that can really be applied: configured and with a state read by the CRM. */
export function bulkChosen(portals: readonly BulkPortal[], ticked: Readonly<Record<string, boolean>>): BulkPortal[] {
  return portals.filter((portal) => portal.selectable && ticked[portal.id] === true);
}

/** How many changes „Aplică” makes, by the CRM's numbers. */
export function bulkChanged(portals: readonly BulkPortal[], ticked: Readonly<Record<string, boolean>>): number {
  return bulkChosen(portals, ticked).reduce((sum, portal) => sum + portal.change, 0);
}

/** The refusal of the first ticked portal that would pass its limit of slots; null when none does. */
export function bulkExceeded(portals: readonly BulkPortal[], ticked: Readonly<Record<string, boolean>>): string | null {
  return bulkChosen(portals, ticked).find((portal) => portal.exceeded)?.exceeded ?? null;
}

export function bulkApplyLabel(changed: number): string {
  return `Aplică ${changed} modificări`;
}

/**
 * What „Aplică” sends; null while nothing may start: no state from the CRM, nothing to change, a limit passed, or
 * the button was not the one pressed. The listings and the ticked portals travel whole; the CRM reads the state again.
 */
export function bulkRequest(input: { ids: readonly string[]; state: BulkState | null; ticked: Readonly<Record<string, boolean>>; promoted: Readonly<Record<string, boolean>>; enabled: boolean; pressed: boolean }): StartMobilePortalBulkInput | null {
  if (!input.pressed || !input.state || input.ids.length === 0) return null;
  const chosen = bulkChosen(input.state.portals, input.ticked);
  if (chosen.length === 0 || bulkChanged(input.state.portals, input.ticked) === 0 || bulkExceeded(input.state.portals, input.ticked)) return null;
  return {
    propertyIds: [...input.ids],
    portals: chosen.map((portal) => ({ portalId: portal.id, ...(input.enabled && portal.promotion ? { promoted: input.promoted[portal.id] === true } : {}) })),
    enabled: input.enabled,
    confirmed: true,
  };
}

/** Whether the progress screen keeps asking: while something runs, and once more after a start that is not visible yet. */
export function bulkPolls(activity: BulkActivity | null, justStarted: boolean): boolean {
  if (!activity) return justStarted;
  return activity.active || (justStarted && activity.actions.length === 0);
}

/** The share of an action that is done, for its bar. */
export function bulkShare(action: { total: number; finished: number }): number {
  return action.total > 0 ? Math.min(1, Math.max(0, action.finished / action.total)) : 0;
}

/* ---------------------------------- Republication ---------------------------------- */

/** What „Republică” sends; null unless the button shown with the CRM's numbers was pressed and it may start. */
export function republishRequest(view: Republish | null, pressed: boolean): { scope: "mine" | "all"; confirmed: true } | null {
  if (!view || !pressed || !view.canStart || view.scope === "__unknown__") return null;
  return { scope: view.scope, confirmed: true };
}

/** The republication keeps being read while one runs. */
export function republishPolls(view: Republish | null): boolean {
  return view?.batch != null && !view.batch.done;
}
