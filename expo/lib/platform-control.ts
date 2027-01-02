// SA1 — the platform administrator's full agency and user cards, deletions, „Stare agenții”, „Jurnal audit”, „Elemente
// șterse” and „Date de test”, without interface. Every word about a row, every question and every refusal comes written
// by the CRM; here is only what may be sent, and when. An action that asked a question travels with `confirmed`, which
// the CRM demands. No React Native imports.
import type {
  ActMobilePlatformAgencyInput,
  ActMobilePlatformAgencyOutput,
  ActMobilePlatformQaInput,
  ActMobilePlatformQaOutput,
  ActMobilePlatformUserInput,
  ActMobilePlatformUserOutput,
  GetMobilePlatformAgencyCardOutput,
  GetMobilePlatformDeletionJobOutput,
  GetMobilePlatformDeletionOutput,
  GetMobilePlatformQaOutput,
  GetMobilePlatformUserOutput,
  ListMobilePlatformAgencyStatesOutput,
  ListMobilePlatformAuditOutput,
  ListMobilePlatformDeletedOutput,
  RestoreMobilePlatformDeletedInput,
  StartMobilePlatformDeletionInput,
} from "./api.gen";

export type AgencyCard = GetMobilePlatformAgencyCardOutput;
export type AgencyAct = ActMobilePlatformAgencyOutput;
export type AgencyActRequest = ActMobilePlatformAgencyInput;
export type UserCard = GetMobilePlatformUserOutput;
export type UserAct = ActMobilePlatformUserOutput;
export type UserActRequest = ActMobilePlatformUserInput;
export type DeletionPlan = GetMobilePlatformDeletionOutput;
export type DeletionJob = GetMobilePlatformDeletionJobOutput;
export type DeletionRequest = StartMobilePlatformDeletionInput;
export type AgencyStates = ListMobilePlatformAgencyStatesOutput;
export type AgencyStateRow = AgencyStates["rows"][number];
export type Audit = ListMobilePlatformAuditOutput;
export type AuditRow = Audit["rows"][number];
export type Deleted = ListMobilePlatformDeletedOutput;
export type DeletedRow = Deleted["rows"][number];
export type DeletedRestoreRequest = RestoreMobilePlatformDeletedInput;
export type Qa = GetMobilePlatformQaOutput;
export type QaAct = ActMobilePlatformQaOutput;
export type QaRequest = ActMobilePlatformQaInput;
export type PlatformForm = NonNullable<AgencyCard["form"]>;
export type PlatformSwitch = AgencyCard["switches"][number];
export type PlatformAction = AgencyCard["actions"][number];

export const STATES_TITLE = "Stare agenții";
export const AUDIT_TITLE = "Jurnal audit";
export const DELETED_TITLE = "Elemente șterse";
export const QA_TITLE = "Date de test";
export const DELETION_TITLE = "Ștergere";

export type AuditPeriod = "all" | "today" | "week" | "month";
export type DeletedKind = "properties" | "leads";
/** The filters as the CRM names them; a build older than a new one still shows these. */
export const AUDIT_PERIODS: readonly { value: AuditPeriod; label: string }[] = [
  { value: "all", label: "Oricând" },
  { value: "today", label: "Azi" },
  { value: "week", label: "7 zile" },
  { value: "month", label: "30 de zile" },
];
export const DELETED_KINDS: readonly { value: DeletedKind; label: string }[] = [
  { value: "properties", label: "Anunțuri" },
  { value: "leads", label: "Lead-uri" },
];

/* Agency */

type AgencySwitchAction = "hide_public" | "show_public" | "ai_on" | "ai_off";
const AGENCY_SWITCH: Record<string, [on: AgencySwitchAction, off: AgencySwitchAction]> = { public: ["hide_public", "show_public"], ai: ["ai_on", "ai_off"] };
const AGENCY_ACTIONS = ["approve", "no_term", "archive", "unarchive", "demo_reset"] as const;

/** What flipping an agency switch sends, once its question was confirmed; null for a switch this build does not know. */
export function agencySwitchRequest(id: string, item: Pick<PlatformSwitch, "id" | "on">): AgencyActRequest | null {
  const pair = AGENCY_SWITCH[item.id];
  return pair ? { id, action: item.on ? pair[1] : pair[0], confirmed: true } : null;
}

/** What a confirmed agency button sends; null for a button this build does not know (it is then not shown). */
export function agencyActionRequest(id: string, action: Pick<PlatformAction, "id">): AgencyActRequest | null {
  const known = AGENCY_ACTIONS.find((name) => name === action.id);
  return known ? { id, action: known, confirmed: true } : null;
}

/** The buttons of a card this build can send and that have their question. */
export function shownActions<T extends Pick<PlatformAction, "id" | "ask" | "refusal">>(actions: readonly T[]): T[] {
  return actions.filter((action) => AGENCY_ACTIONS.some((name) => name === action.id) && (action.ask !== null || action.refusal !== null));
}

/** The bonus credits typed: a whole number from 0 to the CRM's limit, or null while it is not one. */
export function creditsTyped(text: string, max: number): number | null {
  const clean = text.trim();
  if (!/^\d{1,9}$/.test(clean)) return null;
  const value = Number(clean);
  return value <= max ? value : null;
}

/* Forms */

/** The values a form opens with, by key. */
export function formStart(form: Pick<PlatformForm, "sections">): Record<string, string> {
  const out: Record<string, string> = {};
  for (const section of form.sections) for (const field of section.fields) out[field.key] = field.value;
  return out;
}

/** Whether anything was changed: „Salvează” sends nothing for an untouched form. */
export function formDirty(form: Pick<PlatformForm, "sections">, values: Record<string, string>): boolean {
  const start = formStart(form);
  return Object.keys(start).some((key) => (values[key] ?? "") !== start[key]);
}

/** What a form sends: every field the CRM gave, with what is typed now, and nothing else. */
export function formValues(form: Pick<PlatformForm, "sections">, values: Record<string, string>): Record<string, string> {
  const start = formStart(form);
  const out: Record<string, string> = {};
  for (const key of Object.keys(start)) out[key] = values[key] ?? start[key] ?? "";
  return out;
}

/* User */

/** What flipping „Ascunde profilul public” sends. */
export function profileSwitchRequest(id: string, item: Pick<PlatformSwitch, "id" | "on">): UserActRequest | null {
  return item.id === "profile" ? { id, action: item.on ? "show_profile" : "hide_profile" } : null;
}

/** Why an access request cannot be sent yet, in the CRM's limits; null when it can. */
export function accessRefusal(reason: string, ask: { reasonMin: number; reasonMax: number }): string | null {
  const length = reason.trim().length;
  if (length < ask.reasonMin) return `Motivul trebuie să aibă cel puțin ${ask.reasonMin} caractere.`;
  if (length > ask.reasonMax) return `Motivul poate avea cel mult ${ask.reasonMax} de caractere.`;
  return null;
}

/** The confirmed access request: the reason as written, trimmed. */
export function accessRequest(id: string, reason: string): UserActRequest {
  return { id, action: "access", confirmed: true, reason: reason.trim() };
}

/** The confirmed move of everything assigned, to the colleague picked. */
export function reassignRequest(id: string, toUserId: string): UserActRequest {
  return { id, action: "reassign", confirmed: true, toUserId };
}

/* Deletion */

export type DeletionChoice = "reassign" | "delete" | null;

/** Whether the deletion may be started: nothing to choose without assigned data; otherwise a choice, and a person for „Realocă”. */
export function deletionReady(plan: Pick<DeletionPlan, "refusal" | "hasData">, choice: DeletionChoice, destinationId: string | null): boolean {
  if (plan.refusal) return false;
  if (!plan.hasData) return true;
  if (choice === "delete") return true;
  return choice === "reassign" && Boolean(destinationId);
}

/** The question before starting, with the person's or the agency's name written by the CRM. */
export function deletionAsk(plan: Pick<DeletionPlan, "hasData" | "confirm">, choice: DeletionChoice) {
  return plan.hasData && choice === "reassign" ? plan.confirm.reassign : plan.confirm.delete;
}

/** What the confirmed deletion sends. */
export function deletionRequest(plan: Pick<DeletionPlan, "kind" | "id" | "hasData">, choice: DeletionChoice, destinationId: string | null): DeletionRequest {
  const reassign = plan.hasData && choice === "reassign" && Boolean(destinationId);
  return { kind: plan.kind === "organization" ? "organization" : "user", id: plan.id, mode: reassign ? "reassign" : "delete", ...(reassign && destinationId ? { reassignToUserId: destinationId } : {}), confirmed: true };
}

/** The people who can take the data over, filtered by what is typed; groups left empty are dropped. */
export function destinationsFound(groups: DeletionPlan["destinations"], search: string): DeletionPlan["destinations"] {
  const term = search.trim().toLowerCase();
  if (!term) return groups;
  return groups.map((group) => (group.agency.toLowerCase().includes(term) ? group : { ...group, users: group.users.filter((user) => user.name.toLowerCase().includes(term)) })).filter((group) => group.users.length > 0);
}

/** How often a running deletion is read again; it stops being read once it ended. */
export const DELETION_POLL_MS = 2000;
export function deletionPolls(job: Pick<DeletionJob, "running"> | null): boolean {
  return job === null || job.running;
}

/* Elemente șterse, Date de test */

/** The confirmed restore of one row. */
export function restoreRequest(kind: DeletedKind, id: string): DeletedRestoreRequest {
  return { kind, id, confirmed: true };
}

/** Whether the word the CRM asks for was typed, with or without diacritics, in any case. */
export function typedOk(word: string | null, typed: string): boolean {
  if (word === null) return true;
  const plain = (value: string) => value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  return plain(typed) !== "" && plain(typed) === plain(word);
}

/** What a confirmed „Date de test” button sends; null for a button this build does not know. */
export function qaRequest(action: { id: string; typed: string | null }, typed: string): QaRequest | null {
  if (action.id !== "reset" && action.id !== "purge") return null;
  if (!typedOk(action.typed, typed)) return null;
  return { action: action.id, confirmed: true, ...(action.typed !== null ? { typed: typed.trim() } : {}) };
}
