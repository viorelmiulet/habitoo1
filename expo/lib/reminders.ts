// Reminders on this phone before a viewing: which viewings get one, when, with what words, and what the Cont
// section shows. No React Native imports: the rules run under `bun test`.
import { clock, type Viewing } from "./schedule";

/** The key under which the switch is kept on the phone; not tied to an account. */
export const REMINDERS_STORAGE_KEY = "habitoo.viewingReminders";

export const REMINDER_LEAD_MINUTES = 30;
export const REMINDER_KIND = "viewing";
/** The name under which the phone keeps these reminders apart from anything else it has pending. */
export const REMINDER_SCOPE = "viewings";

export const REMINDER_TITLE = "Vizionare în 30 de minute";
/** All a locked screen with hidden previews shows. */
export const REMINDER_HIDDEN_PREVIEW = "Vizionare în curând";

export const REMINDERS_SECTION = "Notificări";
export const REMINDERS_LABEL = "Vizionări";
export const REMINDERS_DETAIL = "cu 30 de minute înainte, pe acest telefon";
export const REMINDERS_BLOCKED = "Notificările sunt oprite din setările telefonului.";
export const REMINDERS_OPEN_SETTINGS = "Deschide setările";
export const REMINDERS_WEB_ONLY = "Mementourile merg doar în aplicația instalată pe telefon.";

/** Only an explicit saved "on" turns the switch on; it starts off. */
export function parseRemindersWanted(saved: unknown): boolean {
  return saved === "on";
}

export interface ViewingReminder {
  /** The viewing's id: the same reminder keeps it at every calculation, so a moved viewing replaces its reminder. */
  id: string;
  kind: typeof REMINDER_KIND;
  title: string;
  body: string;
  at: Date;
  /** Where a tap goes; only the ids that exist. */
  data: { leadId?: string; propertyId?: string };
}

/** Half an hour before the viewing starts. */
export function reminderAt(viewing: Pick<Viewing, "at">): Date {
  return new Date(viewing.at.getTime() - REMINDER_LEAD_MINUTES * 60_000);
}

/** „11:30 · Apartament 2 camere, cu Ioana Marin”: the hour, the property (or the viewing's own title), then the person. */
export function reminderBody(viewing: Pick<Viewing, "at" | "title" | "property" | "person">): string {
  const what = viewing.property?.title?.trim() || viewing.title.trim();
  const who = viewing.person?.name?.trim();
  return `${clock(viewing.at)} · ${what}${who ? `, cu ${who}` : ""}`;
}

/** One reminder for each viewing not ticked as done whose reminder moment is still ahead. */
export function viewingReminders(viewings: readonly Viewing[], now: Date): ViewingReminder[] {
  const reminders: ViewingReminder[] = [];
  for (const viewing of viewings) {
    if (viewing.done) continue;
    const at = reminderAt(viewing);
    if (!(at.getTime() > now.getTime())) continue;
    const data: ViewingReminder["data"] = {};
    if (viewing.person?.leadId) data.leadId = viewing.person.leadId;
    if (viewing.property?.id) data.propertyId = viewing.property.id;
    reminders.push({ id: viewing.id, kind: REMINDER_KIND, title: REMINDER_TITLE, body: reminderBody(viewing), at, data });
  }
  return reminders;
}

/** What a tapped reminder opens: the lead when the viewing has one, else the property, else the calendar. */
export function reminderRoute(data: Record<string, unknown>): string {
  if (typeof data.leadId === "string" && data.leadId) return `/lead/${data.leadId}`;
  if (typeof data.propertyId === "string" && data.propertyId) return `/property/${data.propertyId}`;
  return "/calendar";
}

/** The phone's answer about notifications; "unknown" until it was read. */
export type ReminderPermission = "unknown" | "undetermined" | "granted" | "provisional" | "denied";

export function remindersAllowed(permission: ReminderPermission): boolean {
  return permission === "granted" || permission === "provisional";
}

/**
 * What the Cont section shows. The switch shows what the agent wants, not whether the phone allows it. Wanted but not
 * allowed keeps it on, with the way to the phone's settings; turning it off clears that. `refused` is true only right
 * after the agent declined the phone's prompt, while the screen stays open: nothing was saved, the switch stays off.
 * Quick view schedules nothing.
 */
export function remindersView(input: { wanted: boolean; native: boolean; permission: ReminderPermission; refused?: boolean }): { on: boolean; note: string | null; settings: boolean } {
  if (!input.native) return { on: input.wanted, note: REMINDERS_WEB_ONLY, settings: false };
  const blocked = input.wanted ? input.permission !== "unknown" && !remindersAllowed(input.permission) : input.refused === true;
  return { on: input.wanted, note: blocked ? REMINDERS_BLOCKED : null, settings: blocked };
}

/**
 * What the plate of „Setări notificări” and the row in Cont say. On only when the reminders really reach the agent:
 * the choice is on, the phone allows them and this is the installed app. The switch itself keeps showing the choice.
 */
export function remindersPlate(view: { on: boolean; settings: boolean }, native: boolean): { active: boolean; title: string; detail: string } {
  if (native && view.on && !view.settings) return { active: true, title: "Notificările sunt pornite", detail: "Le primești și când aplicația e închisă." };
  const detail = !native ? "Merg doar în aplicația instalată pe telefon." : view.settings ? "Le permiți din setările telefonului." : "Le pornești de mai jos.";
  return { active: false, title: "Notificările sunt oprite", detail };
}
