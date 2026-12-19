// Matches and the calendar: names, labels and the small rules their screens share. No React Native imports.
import type {
  CreateMobileActivityInput,
  ListMobileActivitiesOutput,
  ListMobileAgentsOutput,
  ListMobileMatchAlertsOutput,
  ListMobileMatchesOutput,
  PrepareMobileMatchAlertDraftOutput,
} from "./api.gen";

export type Activity = ListMobileActivitiesOutput["activities"][number];
export type ActivityFields = Partial<CreateMobileActivityInput>;
export type ActivityKind = CreateMobileActivityInput["kind"];
export type ActivityStatus = NonNullable<CreateMobileActivityInput["status"]>;
export type Agent = ListMobileAgentsOutput["agents"][number];
export type MatchAlert = ListMobileMatchAlertsOutput["alerts"][number];
export type AlertStatus = "new" | "sent" | "ignored";
export type AlertDraft = PrepareMobileMatchAlertDraftOutput;
export type MatchPair = ListMobileMatchesOutput["matches"][number];

type Choice<T extends string> = { value: T; label: string };

/** The CRM's activity kinds, with the same names as on the site. */
export const ACTIVITY_KINDS: Choice<ActivityKind>[] = [
  { value: "call", label: "Apel" },
  { value: "meeting", label: "Întâlnire" },
  { value: "viewing", label: "Vizionare" },
  { value: "task", label: "Task" },
  { value: "email", label: "Email" },
  { value: "followup", label: "Follow-up" },
  { value: "note", label: "Notă" },
];

export const ACTIVITY_STATUSES: Choice<ActivityStatus>[] = [
  { value: "planned", label: "Planificată" },
  { value: "done", label: "Finalizată" },
  { value: "cancelled", label: "Anulată" },
];

export const ALERT_STATUSES: Choice<AlertStatus>[] = [
  { value: "new", label: "Nou" },
  { value: "sent", label: "Trimis" },
  { value: "ignored", label: "Ignorat" },
];

export const DURATIONS = [15, 30, 45, 60, 90, 120];

const label = (choices: Choice<string>[], value: string, fallback: string) => choices.find((choice) => choice.value === value)?.label ?? fallback;

export const activityKindLabel = (kind: string) => label(ACTIVITY_KINDS, kind, "Activitate");
export const activityStatusLabel = (status: string) => label(ACTIVITY_STATUSES, status, "Altă stare");
export const alertStatusLabel = (status: string) => label(ALERT_STATUSES, status, "Altă stare");

/** "30 min", "1 h", "1 h 30 min". */
export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${Math.floor(minutes / 60)} h`;
}

/** Planned and already past its start: shown first, as on the site's Activități page. */
export function isOverdue(activity: Pick<Activity, "status" | "at">, now: Date): boolean {
  return activity.status === "planned" && new Date(activity.at).getTime() < now.getTime();
}

/** The local calendar day of a moment: "2026-12-21". */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The moments that bound a month on this phone's clock. */
export function monthRange(year: number, month: number): { from: string; to: string } {
  return { from: new Date(year, month, 1).toISOString(), to: new Date(year, month + 1, 1).toISOString() };
}

/** How busy each day is: one mark per day with activities that were not cancelled. */
export function dayMarks(activities: readonly Pick<Activity, "at" | "status">[]): Record<string, { level: 1 | 2 | 3; label: string }> {
  const counts = new Map<string, number>();
  for (const activity of activities) {
    if (activity.status === "cancelled") continue;
    const key = dayKey(new Date(activity.at));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const marks: Record<string, { level: 1 | 2 | 3; label: string }> = {};
  for (const [key, count] of counts) marks[key] = { level: count >= 4 ? 3 : count >= 2 ? 2 : 1, label: count === 1 ? "o activitate" : `${count} activități` };
  return marks;
}

/** The next quarter of an hour after `now`: a sensible start for a new activity. */
export function nextQuarter(now: Date): Date {
  const next = new Date(now);
  next.setSeconds(0, 0);
  next.setMinutes(Math.floor(next.getMinutes() / 15) * 15 + 15);
  return next;
}

/** The first thing a row says about who or what an activity is for. */
export function activitySubject(activity: Pick<Activity, "lead" | "contact" | "property" | "request">): string {
  return [activity.lead?.name ?? activity.contact?.name, activity.property?.title ?? activity.request?.title].filter(Boolean).join(", ");
}

/** WhatsApp with the message ready to send; the agent presses Send. Same number rules as on the site. */
export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 6) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `40${digits.slice(1)}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function mailLink(email: string | null | undefined, subject: string, body: string): string | null {
  if (!email?.includes("@")) return null;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** "Îndeplinite: Buget, Zonă. Lipsă: Număr camere." */
export function matchSummary(reasons: readonly string[], misses: readonly string[]): string {
  return [reasons.length ? `Îndeplinite: ${reasons.join(", ")}.` : null, misses.length ? `Lipsă: ${misses.join(", ")}.` : null].filter(Boolean).join(" ");
}
