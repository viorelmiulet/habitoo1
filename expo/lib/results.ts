// „Comisioane”, „Obiective” and „Rapoarte” on the phone: shapes from the generated contract and the few rules the
// screens need. Every amount, total, percentage and bar width comes computed by the CRM; nothing here adds money up.
import type {
  GetMobileCommissionFormOutput,
  GetMobileCommissionOutput,
  GetMobileCommissionReportInput,
  GetMobileCommissionReportOutput,
  GetMobileGoalsOutput,
  GetMobileReportsInput,
  GetMobileReportsOutput,
  ListMobileCommissionsInput,
  ListMobileCommissionsOutput,
  SaveMobileCommissionInput,
  SaveMobileGoalInput,
  SetMobileCommissionStatusInput,
} from "./api.gen";
import type { OwnerProblem } from "./owner-listings";
import { PROBLEM_TEXTS, type ProblemKind } from "./problems";

export type CommissionsPage = ListMobileCommissionsOutput;
export type CommissionRow = CommissionsPage["commissions"][number];
export type CommissionDetail = GetMobileCommissionOutput;
export type CommissionForm = GetMobileCommissionFormOutput;
export type CommissionValues = CommissionForm["values"];
export type CommissionSave = SaveMobileCommissionInput;
export type CommissionStatus = SetMobileCommissionStatusInput["status"];
export type CommissionReport = GetMobileCommissionReportOutput;
export type CommissionReportAsk = GetMobileCommissionReportInput;
export type Goals = GetMobileGoalsOutput;
export type Goal = Goals["periods"][number]["goals"][number];
export type GoalSave = SaveMobileGoalInput;
export type Reports = GetMobileReportsOutput;
export type ReportsAsk = GetMobileReportsInput;
export type Choice = { value: string; label: string };
export type Currency = "EUR" | "RON";

export const COMMISSIONS_TITLE = "Comisioane";
export const COMMISSION_ADD = "Adaugă comision";
export const COMMISSION_EDIT = "Modifică";
export const COMMISSION_REPORTS = "Rapoarte";
export const COMMISSION_SAVE = "Salvează";
export const COMMISSION_SAVING = "Se salvează…";
export const COMMISSION_STATUS_SAVE = "Salvează starea";
export const COMMISSION_EMPTY_TITLE = "Niciun comision";
export const COMMISSION_EMPTY_NOTE = "Adaugă primul comision pentru o tranzacție încheiată.";
export const GOALS_TITLE = "Obiective";
export const GOAL_ADD = "Adaugă obiectiv";
export const GOAL_NEW = "Obiectiv nou";
export const GOAL_EDIT = "Editează obiectivul";
export const REPORTS_TITLE = "Rapoarte";
export const ALL = "__all";

export const CURRENCIES: { value: Currency; label: string }[] = [
  { value: "EUR", label: "EUR" },
  { value: "RON", label: "RON" },
];
export const asCurrency = (value: string): Currency => (value === "RON" ? "RON" : "EUR");

export interface CommissionFilters {
  from: string;
  to: string;
  agent: string;
  kind: string;
  ptype: string;
  status: string;
}
export const NO_COMMISSION_FILTERS: CommissionFilters = { from: "", to: "", agent: ALL, kind: ALL, ptype: ALL, status: ALL };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A day as the CRM reads it, or nothing: a half-typed date is never sent. */
export const dayOrNone = (text: string): string => (DAY.test(text.trim()) && !Number.isNaN(Date.parse(text.trim())) ? text.trim() : "");
export const isoDay = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** The date a day text stands for, at noon so no time zone moves it to its neighbour; today when it is not a day. */
export function dayDate(text: string, today: Date = new Date()): Date {
  const day = dayOrNone(text);
  if (!day) return today;
  const [y = 1970, m = 1, d = 1] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** How many filters narrow the list; the agent filter counts only for whoever can use it. */
export function commissionFilterCount(filters: CommissionFilters, isAdmin: boolean): number {
  return [dayOrNone(filters.from), dayOrNone(filters.to), isAdmin && filters.agent !== ALL, filters.kind !== ALL, filters.ptype !== ALL, filters.status !== ALL].filter(Boolean).length;
}

/** What the list asks the server for; a filter left on „Toate” is left out. */
export function commissionListInput(filters: CommissionFilters, currency: Currency, offset: number): ListMobileCommissionsInput {
  const from = dayOrNone(filters.from);
  const to = dayOrNone(filters.to);
  return {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(filters.agent !== ALL ? { agent: filters.agent } : {}),
    ...(filters.kind !== ALL ? { kind: filters.kind } : {}),
    ...(filters.ptype !== ALL ? { ptype: filters.ptype } : {}),
    ...(filters.status !== ALL ? { status: filters.status } : {}),
    ...(currency !== "EUR" ? { currency } : {}),
    ...(offset > 0 ? { offset } : {}),
  };
}

/** A filter's choices with „Toate” first, as the site's selects have it. */
export const withAll = (choices: readonly Choice[], label = "Toate"): Choice[] => [{ value: ALL, label }, ...choices];

const KINDS = ["sale", "rent"] as const;
const PAYERS = ["buyer", "seller", "owner", "tenant"] as const;
const STATUSES = ["pending", "collected", "cancelled"] as const;
const one = <T extends string>(list: readonly T[], value: string): T | null => (list as readonly string[]).includes(value) ? (value as T) : null;
export const asCommissionStatus = (value: string): CommissionStatus | null => one(STATUSES, value);

/**
 * What „Salvează” sends, or the sentence saying what is missing. A choice a newer server may have added and this
 * build does not know is never sent back.
 */
export function commissionSaveInput(form: Pick<CommissionForm, "id" | "key" | "isAdmin">, values: CommissionValues): { input: CommissionSave } | { problem: string } {
  const transactionKind = one(KINDS, values.transactionKind);
  const payer = one(PAYERS, values.payer);
  const status = one(STATUSES, values.status);
  if (!transactionKind || !payer || !status) return { problem: "Actualizează aplicația pentru a salva acest comision." };
  if (form.isAdmin && !values.agentId) return { problem: "Alege agentul." };
  const transactionDate = dayOrNone(values.transactionDate);
  if (!transactionDate) return { problem: "Alege data tranzacției." };
  return {
    input: {
      ...(form.id ? { id: form.id } : form.key ? { key: form.key } : {}),
      values: {
        agentId: values.agentId,
        transactionDate,
        transactionKind,
        propertyType: values.propertyType,
        propertyId: values.propertyId,
        contactId: values.contactId,
        locationText: values.locationText.slice(0, 300),
        transactionValue: values.transactionValue.trim().slice(0, 30),
        agencyCommission: values.agencyCommission.trim().slice(0, 30),
        agentAmount: values.agentAmount.trim().slice(0, 30),
        currency: asCurrency(values.currency),
        payer,
        status,
        collectedAt: status === "collected" ? dayOrNone(values.collectedAt) : "",
        notes: values.notes.slice(0, 4000),
      },
    },
  };
}

export function commissionDirty(saved: CommissionValues, now: CommissionValues): boolean {
  return (Object.keys(saved) as (keyof CommissionValues)[]).some((key) => saved[key] !== now[key]);
}

export interface GoalDraft {
  metric: string;
  target: string;
  period: string;
  userId: string;
  progress: string;
}

export function goalDraft(goals: Goals, goal: Goal | null): GoalDraft {
  if (!goal) return { ...goals.defaults, progress: "" };
  return { metric: goal.metric, target: goal.targetValue, period: goal.period, userId: goal.userId ?? "", progress: goal.progressValue };
}

export const findGoal = (goals: Goals, id: string | null | undefined): Goal | null => (id ? (goals.periods.flatMap((p) => p.goals).find((g) => g.id === id) ?? null) : null);

/** What „Salvează” sends for a goal: a new one travels with the key the CRM gave, an edited one with its id. */
export function goalSaveInput(goals: Pick<Goals, "key">, id: string | null, draft: GoalDraft): { input: GoalSave } | { problem: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.period.trim())) return { problem: "Perioada se scrie AAAA-LL, de exemplu 2026-12." };
  if (!draft.target.trim()) return { problem: "Scrie ținta." };
  return {
    input: {
      ...(id ? { id, ...(draft.progress.trim() ? { progress: draft.progress.trim().slice(0, 30) } : {}) } : goals.key ? { key: goals.key } : {}),
      metric: draft.metric,
      target: draft.target.trim().slice(0, 30),
      period: draft.period.trim(),
      userId: draft.userId,
    },
  };
}

/** The pill and bar colours the app has; the site's „warning” is the app's brass. An unknown tone stays neutral. */
export function resultTone(tone: string): string {
  if (tone === "warning") return "primary";
  return tone === "success" || tone === "info" || tone === "danger" || tone === "primary" ? tone : "neutral";
}

/** A bar's width in percent, kept inside the track whatever the server sends. */
export const barWidth = (share: number): number => (Number.isFinite(share) ? Math.max(0, Math.min(100, Math.round(share))) : 0);

export function commissionReportInput(ask: { preset: string; from: string; to: string; agent: string; currency: Currency }): CommissionReportAsk {
  const preset = one(["week", "month", "year", "custom"] as const, ask.preset) ?? "month";
  const from = dayOrNone(ask.from);
  const to = dayOrNone(ask.to);
  return {
    ...(preset !== "month" ? { preset } : {}),
    ...(preset === "custom" && from && to ? { from, to } : {}),
    ...(ask.agent !== ALL ? { agent: ask.agent } : {}),
    ...(ask.currency !== "EUR" ? { currency: ask.currency } : {}),
  };
}

export interface ReportFilters {
  period: string;
  from: string;
  to: string;
  agentId: string;
  source: string;
  txKind: string;
}
export const DEFAULT_REPORT_FILTERS: ReportFilters = { period: "6months", from: "", to: "", agentId: "all", source: "all", txKind: "all" };

export function reportsInput(filters: ReportFilters): ReportsAsk {
  const period = one(["month", "3months", "6months", "year", "custom"] as const, filters.period) ?? "6months";
  const from = dayOrNone(filters.from);
  const to = dayOrNone(filters.to);
  return {
    ...(period !== "6months" ? { period } : {}),
    ...(period === "custom" && from && to ? { from, to } : {}),
    ...(filters.agentId !== "all" ? { agentId: filters.agentId } : {}),
    ...(filters.source !== "all" ? { source: filters.source.slice(0, 200) } : {}),
    ...(filters.txKind !== "all" ? { txKind: filters.txKind } : {}),
  };
}

/** A custom period asks the server only once both days are whole; until then the screen keeps what it shows. */
export const customReady = (period: string, from: string, to: string): boolean => period !== "custom" || (dayOrNone(from) !== "" && dayOrNone(to) !== "");

/** One save at a time: a second tap while the first is on its way does nothing. */
export function saveLock(): { take: () => boolean; free: () => void } {
  let held = false;
  return {
    take: () => {
      if (held) return false;
      held = true;
      return true;
    },
    free: () => {
      held = false;
    },
  };
}

type What = "commissions" | "commission" | "form" | "commissionReport" | "goals" | "reports";
export function resultsProblem(kind: ProblemKind, what: What, sentence?: string | null): OwnerProblem {
  const said = sentence?.trim();
  if (kind === "offline") return { kind: "offline", title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
  if (kind === "session") return { kind: "session", title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
  if (kind === "access") return { kind: "access", title: "Nu ai acces", message: said || "Contul agenției nu are acces aici.", retry: false };
  if (kind === "preview") return { kind: "preview", title: "Indisponibil în previzualizare", message: PROBLEM_TEXTS.preview, retry: false };
  if (kind === "missing") return { kind: "gone", title: what === "goals" ? "Obiectivul nu mai există" : "Comisionul nu mai există", message: said || "A fost șters sau nu îl poți vedea.", retry: false };
  const names: Record<What, string> = {
    commissions: "Comisioanele nu au putut fi încărcate",
    commission: "Comisionul nu a putut fi încărcat",
    form: "Formularul nu a putut fi încărcat",
    commissionReport: "Raportul nu a putut fi încărcat",
    goals: "Obiectivele nu au putut fi încărcate",
    reports: "Rapoartele nu au putut fi încărcate",
  };
  return { kind: "server", title: names[what], message: said || "Încearcă din nou peste câteva momente.", retry: true };
}
