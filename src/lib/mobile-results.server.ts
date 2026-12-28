// Comisioane, Obiective și Rapoarte pentru aplicația de telefon. Fiecare operație verifică agenția activă, apoi citește
// și scrie prin clientul celui care cere, ca drepturile din baza de date (RLS și garda comisioanelor) să decidă, exact
// ca pe site. Cifrele se socotesc cu funcțiile paginilor de pe site; aici nu există un al doilea calcul.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { resolveCommissionSaveRate } from "@/lib/commission-save-rate";
import { canEditCommission, emptyCommissionForm, prefillFromContract, prefillFromProperty, toCommissionPayload } from "@/lib/commissions";
import { readCommissionRows, type CommissionRecord, type CommissionScope } from "@/lib/commissions-read";
import { lastYearRange, previousRange, reportRange, type DisplayCurrency, type ReportPreset } from "@/lib/commissions-reports";
import { goalMetricLabels, propertyTypeLabels } from "@/lib/labels";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import {
  ALL,
  commissionChoices,
  commissionFiltersOf,
  commissionListTotals,
  commissionReport,
  commissionRowForm,
  contactName,
  dayOf,
  fromCommissionForm,
  goalNumber,
  goalProblem,
  MOBILE_COMMISSION_ADDED,
  MOBILE_COMMISSION_GONE,
  MOBILE_COMMISSION_LOCKED,
  MOBILE_COMMISSION_NO_RIGHT,
  MOBILE_COMMISSION_STATUS,
  MOBILE_COMMISSION_UPDATED,
  MOBILE_COMMISSIONS_PAGE,
  MOBILE_COMMISSIONS_WEB_NOTE,
  MOBILE_GOAL_ADMIN_ONLY,
  MOBILE_GOAL_CREATED,
  MOBILE_GOAL_GONE,
  MOBILE_GOAL_UPDATED,
  MOBILE_RESULTS_FAILED,
  propertyName,
  resultSentence,
  toCommissionForm,
  toMobileCommission,
  toMobileCommissionRow,
  toMobileGoals,
  toMobileReports,
  type ContactName,
  type GoalRow,
  type MobileCommissionValues,
  type PropertyName,
} from "@/lib/mobile-results";
import { romaniaClock } from "@/lib/report-clock";
import { reportSummary, type PeriodOption, type ReportData } from "@/lib/reports-summary";

type Db = SupabaseClient<Database>;
const PROPERTY_FIELDS =
  "id,reference,title,city,transaction_kind,property_type,owner_contact_id,price,sale_price,rent_price,currency,sale_currency,rent_currency,commission,assigned_to" as const;
/** Câte rânduri citește cel mult un raport dintr-un tabel; peste atât cifrele ar cere un calcul în baza de date. */
const REPORT_ROWS_CAP = 50_000;

/** Cine cere, în ce agenție și dacă e administratorul ei pentru comisioane — aceeași regulă ca garda din baza de date. */
async function commissionScope(db: Db, userId: string): Promise<CommissionScope> {
  const { data: orgId } = await db.rpc("current_org");
  if (!orgId) throw apiError(403, "Agenția nu este configurată.");
  const { data: admin } = await db.rpc("is_commission_admin", { _org: orgId });
  return { orgId, userId, isAdmin: admin === true };
}

async function agencyProfiles(db: Db, orgId: string) {
  const { data, error } = await db.from("profiles").select("id,full_name").eq("organization_id", orgId).order("full_name");
  if (error) throw error;
  return data ?? [];
}

const ensureRates = (db: Db) => async (ids: string[]) => {
  const { ensureCommissionRatesForCaller } = await import("@/lib/commissions-rates.server");
  return ensureCommissionRatesForCaller(db, ids);
};

/** Refuzul bazei de date ajunge la agent ca propoziție: garda scrie în română, restul primește textul general. */
function refuse(problem: unknown, fallback: string): never {
  if (problem instanceof Error && "status" in problem) throw problem;
  const code = (problem as { code?: unknown } | null)?.code;
  if (code === "42501") throw apiError(403, MOBILE_COMMISSION_NO_RIGHT);
  const sentence = resultSentence(problem, fallback);
  throw apiError(sentence === fallback ? 409 : 422, sentence);
}

export async function mobileCommissions(
  db: Db,
  userId: string,
  input: { from?: string | undefined; to?: string | undefined; agent?: string | undefined; kind?: string | undefined; ptype?: string | undefined; status?: string | undefined; currency?: DisplayCurrency | undefined; offset?: number | undefined },
) {
  await assertMobileOrgActive(userId);
  const scope = await commissionScope(db, userId);
  const currency = input.currency ?? "EUR";
  const offset = input.offset ?? 0;
  const [rows, profiles] = await Promise.all([readCommissionRows(db, commissionFiltersOf(input), scope, ensureRates(db)), agencyProfiles(db, scope.orgId)]);
  const page = rows.slice(offset, offset + MOBILE_COMMISSIONS_PAGE);
  const propertyIds = [...new Set(page.map((r) => r.property_id).filter((id): id is string => !!id))];
  const properties = propertyIds.length ? ((await db.from("properties").select("id,reference,title").in("id", propertyIds)).data ?? []) : [];
  const ctx = { scope, currency, names: new Map(profiles.map((p) => [p.id, p.full_name ?? "—"])), properties: new Map(properties.map((p) => [p.id, p])) };
  return {
    isAdmin: scope.isAdmin,
    description: scope.isAdmin ? "Toate comisioanele agenției." : "Comisioanele tale.",
    currency,
    commissions: page.map((r) => toMobileCommissionRow(r, ctx)),
    total: rows.length,
    nextOffset: offset + page.length < rows.length && page.length > 0 ? offset + page.length : null,
    totals: commissionListTotals(rows, currency),
    choices: commissionChoices(scope, profiles),
    webNote: MOBILE_COMMISSIONS_WEB_NOTE,
  };
}

async function commissionRow(db: Db, id: string): Promise<CommissionRecord> {
  const { data, error } = await db.from("commissions").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, MOBILE_COMMISSION_GONE);
  return data;
}

async function namesOf(db: Db, row: { property_id: string | null; contact_id: string | null }) {
  const [property, contact] = await Promise.all([
    row.property_id ? db.from("properties").select("id,reference,title").eq("id", row.property_id).maybeSingle() : null,
    row.contact_id ? db.from("contacts").select("id,first_name,last_name").eq("id", row.contact_id).maybeSingle() : null,
  ]);
  return { property: (property?.data ?? null) as PropertyName | null, contact: (contact?.data ?? null) as ContactName | null };
}

export async function mobileCommission(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const scope = await commissionScope(db, userId);
  const row = await commissionRow(db, id);
  const [names, agent] = await Promise.all([namesOf(db, row), db.from("profiles").select("full_name").eq("id", row.agent_id).maybeSingle()]);
  return toMobileCommission(row, { scope, agent: agent.data?.full_name ?? "—", ...names });
}

/** „Adaugă comision” (gol, din contract sau din proprietate) și „Modifică”, cu precompletarea de pe site. */
export async function mobileCommissionForm(db: Db, userId: string, input: { id?: string | undefined; contractId?: string | undefined; propertyId?: string | undefined }) {
  await assertMobileOrgActive(userId);
  const scope = await commissionScope(db, userId);
  let form = emptyCommissionForm(userId);
  if (input.id) {
    const row = await commissionRow(db, input.id);
    if (!canEditCommission(row, userId, scope.isAdmin)) throw apiError(403, MOBILE_COMMISSION_LOCKED);
    form = commissionRowForm(row);
  } else if (input.contractId) {
    const { data: c } = await db.from("contracts").select("property_id,contact_id,price,currency,commission").eq("id", input.contractId).maybeSingle();
    if (c) {
      const { data: p } = c.property_id ? await db.from("properties").select(PROPERTY_FIELDS).eq("id", c.property_id).maybeSingle() : { data: null };
      form = prefillFromContract(form, c, p);
    }
  } else if (input.propertyId) {
    const { data: p } = await db.from("properties").select(PROPERTY_FIELDS).eq("id", input.propertyId).maybeSingle();
    if (p) {
      form = prefillFromProperty(form, p);
      if (scope.isAdmin && p.assigned_to) form.agent_id = p.assigned_to;
    }
  }
  const [names, profiles] = await Promise.all([namesOf(db, form), agencyProfiles(db, scope.orgId)]);
  return {
    title: input.id ? "Modifică comisionul" : "Adaugă comision",
    id: input.id ?? null,
    key: input.id ? null : crypto.randomUUID(),
    isAdmin: scope.isAdmin,
    values: fromCommissionForm(form),
    propertyLabel: names.property ? propertyName(names.property) || "—" : null,
    contactLabel: names.contact ? contactName(names.contact) : null,
    choices: commissionChoices(scope, profiles),
  };
}

/** Salvarea de pe site: sumele scrise de mână, agentul propriu pentru cine nu e administrator, cursul păstrat dacă data nu se schimbă. */
export async function mobileCommissionSave(db: Db, userId: string, input: { id?: string | undefined; key?: string | undefined; values: MobileCommissionValues }) {
  await assertMobileOrgActive(userId);
  const scope = await commissionScope(db, userId);
  if (!(input.values.propertyType in propertyTypeLabels)) throw apiError(422, "Alege tipul proprietății.");
  const payload = toCommissionPayload(toCommissionForm({ ...input.values, agentId: scope.isAdmin ? input.values.agentId : userId }));
  if (!payload.agent_id) throw apiError(422, "Alege agentul.");
  const existing = input.id ? await commissionRow(db, input.id) : undefined;
  if (existing && !canEditCommission(existing, userId, scope.isAdmin)) throw apiError(403, MOBILE_COMMISSION_LOCKED);
  if (!existing && input.key) {
    // Aceeași cerere trimisă a doua oară: comisionul există deja și nu se mai scrie nimic.
    const { data: same } = await db.from("commissions").select("id").eq("id", input.key).maybeSingle();
    if (same) return { id: same.id, message: MOBILE_COMMISSION_ADDED, repeated: true };
  }
  // A missing external rate must never prevent saving a manually entered commission.
  const resolved = await resolveCommissionSaveRate(payload.transaction_date, existing, async (date) => {
    const [{ supabaseAdmin }, { getRonEurRateForDate }] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/commissions-rates.server")]);
    return getRonEurRateForDate(date, { table: supabaseAdmin.from("exchange_rates") });
  });
  const rateFields = { ron_to_eur_rate: resolved?.rate ?? null, rate_source: resolved?.source ?? null };
  if (existing) {
    const { data, error } = await db.from("commissions").update({ ...payload, ...rateFields }).eq("id", existing.id).select("id").maybeSingle();
    if (error) refuse(error, MOBILE_RESULTS_FAILED);
    if (!data) throw apiError(403, MOBILE_COMMISSION_NO_RIGHT);
    return { id: data.id, message: MOBILE_COMMISSION_UPDATED, repeated: false };
  }
  const { data, error } = await db.from("commissions").insert({ ...payload, ...rateFields, organization_id: scope.orgId, ...(input.key ? { id: input.key } : {}) }).select("id").maybeSingle();
  if (error) {
    if ((error as { code?: string }).code === "23505" && input.key) {
      // Două cereri identice ajunse în același timp: a doua primește comisionul creat de prima.
      const { data: same } = await db.from("commissions").select("id").eq("id", input.key).maybeSingle();
      if (same) return { id: same.id, message: MOBILE_COMMISSION_ADDED, repeated: true };
    }
    refuse(error, MOBILE_RESULTS_FAILED);
  }
  if (!data) throw apiError(403, MOBILE_COMMISSION_NO_RIGHT);
  return { id: data.id, message: MOBILE_COMMISSION_ADDED, repeated: false };
}

/** Schimbarea stării, cu regula formularului de pe site: data încasării rămâne doar la „Încasat”. */
export async function mobileCommissionStatus(db: Db, userId: string, input: { id: string; status: "pending" | "collected" | "cancelled"; collectedAt?: string | undefined }) {
  await assertMobileOrgActive(userId);
  const scope = await commissionScope(db, userId);
  const row = await commissionRow(db, input.id);
  if (!canEditCommission(row, userId, scope.isAdmin)) throw apiError(403, MOBILE_COMMISSION_LOCKED);
  const collected_at = input.status === "collected" ? input.collectedAt || row.collected_at || null : null;
  const { data, error } = await db.from("commissions").update({ status: input.status, collected_at }).eq("id", row.id).select("id").maybeSingle();
  if (error) refuse(error, MOBILE_RESULTS_FAILED);
  if (!data) throw apiError(403, MOBILE_COMMISSION_NO_RIGHT);
  return { ok: true, message: MOBILE_COMMISSION_STATUS };
}

export async function mobileCommissionReport(db: Db, userId: string, input: { preset?: ReportPreset | undefined; from?: string | undefined; to?: string | undefined; agent?: string | undefined; currency?: DisplayCurrency | undefined }, today: Date = new Date()) {
  await assertMobileOrgActive(userId);
  const scope = await commissionScope(db, userId);
  const preset = input.preset ?? "month";
  const range = reportRange(preset, today, preset === "custom" ? { from: input.from ?? "", to: input.to ?? "" } : undefined);
  const filters = { from: lastYearRange(previousRange(range)).from, to: range.to, agent: input.agent || ALL, kind: ALL, ptype: ALL, status: ALL };
  const [rows, profiles] = await Promise.all([readCommissionRows(db, filters, scope, ensureRates(db)), agencyProfiles(db, scope.orgId)]);
  const report = commissionReport(rows, { preset, from: input.from, to: input.to, currency: input.currency ?? "EUR", today }, { scope, names: new Map(profiles.map((p) => [p.id, p.full_name ?? "—"])) });
  return { ...report, agents: scope.isAdmin ? [{ value: ALL, label: "Toți agenții" }, ...profiles.map((p) => ({ value: p.id, label: p.full_name ?? "—" }))] : [] };
}

// ───────────────────────── Obiective și Rapoarte ─────────────────────────

/** Toate rândurile pe care le vede cel care cere, pagină cu pagină, în ordine stabilă. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; offset < REPORT_ROWS_CAP; offset += 1000) {
    const { data, error } = await page(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return rows;
}

/** Luna unui obiectiv, pe ora României (pe site e ora browserului agentului). */
function monthRange(period: string) {
  const [y, m] = period.split("-").map(Number);
  return { start: romaniaClock.make(y ?? 1970, (m ?? 1) - 1, 1), end: romaniaClock.make(y ?? 1970, m ?? 1, 1) };
}

export async function mobileGoals(db: Db, userId: string, now: Date = new Date()) {
  await assertMobileOrgActive(userId);
  const [{ data: admin }, goalsAnswer, profilesAnswer] = await Promise.all([
    db.rpc("is_org_admin"),
    db.from("goals").select("id,metric,period,user_id,target,progress").order("period", { ascending: false }).order("id"),
    db.from("profiles").select("id,full_name").order("full_name"),
  ]);
  if (goalsAnswer.error) throw goalsAnswer.error;
  const isAdmin = admin === true;
  const all = (goalsAnswer.data ?? []) as GoalRow[];
  const visible = isAdmin ? all : all.filter((g) => g.user_id === userId || !g.user_id);
  const data = { properties: [], leads: [], activities: [] } as { properties: { created_at: string; assigned_to: string | null }[]; leads: { created_at: string; assigned_to: string | null; stage: string | null; value: number | null }[]; activities: { starts_at: string; assigned_to: string | null; kind: string | null }[] };
  const ranges = visible.map((g) => monthRange(g.period)).filter((r) => Number.isFinite(r.start.getTime()) && Number.isFinite(r.end.getTime()));
  if (ranges.length > 0) {
    // Se citesc doar lunile în care există obiective; cifrele sunt aceleași, cu mai puține rânduri.
    const from = new Date(Math.min(...ranges.map((r) => r.start.getTime()))).toISOString();
    const to = new Date(Math.max(...ranges.map((r) => r.end.getTime()))).toISOString();
    [data.properties, data.leads, data.activities] = await Promise.all([
      readAll((a, b) => db.from("properties").select("id,created_at,assigned_to").gte("created_at", from).lt("created_at", to).order("id").range(a, b)),
      readAll((a, b) => db.from("leads").select("id,created_at,assigned_to,stage,value").gte("created_at", from).lt("created_at", to).order("id").range(a, b)),
      readAll((a, b) => db.from("activities").select("id,starts_at,assigned_to,kind").gte("starts_at", from).lt("starts_at", to).order("id").range(a, b)),
    ]);
  }
  const p = romaniaClock.parts(now);
  const board = toMobileGoals(all, data, { userId, isAdmin, profiles: profilesAnswer.data ?? [], period: `${p.year}-${String(p.month + 1).padStart(2, "0")}`, rangeOf: monthRange });
  return { ...board, key: isAdmin ? crypto.randomUUID() : null };
}

export async function mobileGoalSave(db: Db, userId: string, input: { id?: string | undefined; key?: string | undefined; metric: string; target: string; period: string; userId: string; progress?: string | undefined }) {
  await assertMobileOrgActive(userId);
  const [{ data: admin }, { data: orgId }] = await Promise.all([db.rpc("is_org_admin"), db.rpc("current_org")]);
  if (admin !== true || !orgId) throw apiError(403, MOBILE_GOAL_ADMIN_ONLY);
  const problem = goalProblem(input);
  if (problem) throw apiError(422, problem);
  if (!(input.metric in goalMetricLabels)) throw apiError(422, "Alege indicatorul.");
  if (input.userId) {
    const { data: member } = await db.from("profiles").select("id").eq("id", input.userId).eq("organization_id", orgId).maybeSingle();
    if (!member) throw apiError(422, "Agentul nu face parte din agenție.");
  }
  const fields = { metric: input.metric, target: goalNumber(input.target), period: input.period.trim(), user_id: input.userId || null };
  if (input.id) {
    const progress = input.progress !== undefined && input.progress.trim() !== "" ? { progress: goalNumber(input.progress) } : {};
    const { data, error } = await db.from("goals").update({ ...fields, ...progress }).eq("id", input.id).select("id").maybeSingle();
    if (error) refuse(error, MOBILE_RESULTS_FAILED);
    if (!data) throw apiError(404, MOBILE_GOAL_GONE);
    return { id: data.id, message: MOBILE_GOAL_UPDATED, repeated: false };
  }
  const same = async () => (input.key ? (await db.from("goals").select("id").eq("id", input.key).maybeSingle()).data : null);
  const before = await same();
  if (before) return { id: before.id, message: MOBILE_GOAL_CREATED, repeated: true };
  const { data, error } = await db.from("goals").insert({ ...fields, organization_id: orgId, created_by: userId, ...(input.key ? { id: input.key } : {}) }).select("id").maybeSingle();
  if (error) {
    const again = (error as { code?: string }).code === "23505" ? await same() : null;
    if (again) return { id: again.id, message: MOBILE_GOAL_CREATED, repeated: true };
    refuse(error, MOBILE_RESULTS_FAILED);
  }
  if (!data) throw apiError(403, MOBILE_GOAL_ADMIN_ONLY);
  return { id: data.id, message: MOBILE_GOAL_CREATED, repeated: false };
}

export async function mobileReports(db: Db, userId: string, input: { period?: PeriodOption | undefined; from?: string | undefined; to?: string | undefined; agentId?: string | undefined; source?: string | undefined; txKind?: string | undefined }, now: Date = new Date()) {
  await assertMobileOrgActive(userId);
  const ask = { period: input.period ?? "6months", from: input.from ?? "", to: input.to ?? "", agentId: input.agentId || "all", source: input.source || "all", txKind: input.txKind || "all" };
  const [properties, leads, activities, profiles] = await Promise.all([
    readAll((a, b) => db.from("properties").select("id,status,assigned_to,transaction_kind,created_at,updated_at").order("id").range(a, b)),
    readAll((a, b) => db.from("leads").select("id,stage,source,assigned_to,created_at").order("id").range(a, b)),
    readAll((a, b) => db.from("activities").select("id,kind,assigned_to,starts_at").order("id").range(a, b)),
    db.from("profiles").select("id,full_name"),
  ]);
  const data: ReportData = { properties, leads, activities, profiles: profiles.data ?? [] };
  const summary = reportSummary(data, ask, now, romaniaClock);
  return toMobileReports(summary, ask, data.profiles, (date) => dayOf(romaniaClock.parts(date)));
}
