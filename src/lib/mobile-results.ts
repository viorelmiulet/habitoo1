// Comisioane, Obiective și Rapoarte pe telefon — formele pe care le primesc ecranele. Logică pură: sumele, totalurile,
// procentele și perioadele se socotesc cu funcțiile paginilor de pe site (`commissions.ts`, `commissions-reports.ts`,
// `goals-progress.ts`, `reports-summary.ts`); aici doar se scriu ca text și se așază pe rânduri.
import {
  canEditCommission,
  COMMISSION_CURRENCIES,
  commissionPayerLabels,
  commissionStatusLabels,
  type CommissionForm,
} from "@/lib/commissions";
import type { CommissionRecord, CommissionScope } from "@/lib/commissions-read";
import {
  breakdownBy,
  compareValue,
  convertCommissionAmount,
  inRange,
  lastYearRange,
  monthlySeries,
  previousRange,
  reportKpis,
  reportRange,
  type DisplayCurrency,
  type ReportPreset,
} from "@/lib/commissions-reports";
import { formatMoney } from "@/lib/format";
import { goalsBoard, goalTone, type GoalData } from "@/lib/goals-progress";
import { goalMetricLabels, propertyTypeLabels, transactionLabels } from "@/lib/labels";
import type { PeriodOption, reportSummary } from "@/lib/reports-summary";

export const MOBILE_COMMISSIONS_PAGE = 30;
export const ALL = "__all";
export const MOBILE_RESULTS_FAILED = "Nu am putut finaliza cererea. Încearcă din nou.";
export const MOBILE_COMMISSION_GONE = "Comisionul nu a fost găsit.";
export const MOBILE_COMMISSION_LOCKED = "Comisionul a fost alocat de administrator și poate fi doar citit.";
export const MOBILE_COMMISSION_NO_RIGHT = "Nu ai dreptul să salvezi acest comision.";
export const MOBILE_COMMISSION_ADDED = "Comision adăugat";
export const MOBILE_COMMISSION_UPDATED = "Comision actualizat";
export const MOBILE_COMMISSION_STATUS = "Starea a fost actualizată";
export const MOBILE_COMMISSIONS_WEB_NOTE = "Exportul Excel, CSV și PDF și ștergerea unui comision rămân pe site.";
export const MOBILE_GOALS_WEB_NOTE = "Ștergerea unui obiectiv rămâne pe site.";
export const MOBILE_GOAL_ADMIN_ONLY = "Doar administratorul agenției poate seta obiective.";
export const MOBILE_GOAL_GONE = "Obiectivul nu a fost găsit.";
export const MOBILE_GOAL_CREATED = "Obiectivul a fost creat.";
export const MOBILE_GOAL_UPDATED = "Obiectivul a fost actualizat.";
export const MOBILE_REPORTS_WEB_NOTE = "Fila „Echipă și portofoliu” și exporturile CSV rămân pe site.";

const statusTone: Record<string, string> = { pending: "warning", collected: "success", cancelled: "neutral" };
const choice = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const two = (n: number) => String(n).padStart(2, "0");

/** „2026-12-05” → „05.12.2026”; un text care nu e o dată rămâne cum e. */
export function roDate(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  return m ? `${m[3]}.${m[2]}.${m[1]}` : (day ?? "—");
}

const TECHNICAL = /\b(select|insert|update|delete|relation|column|constraint|violates|syntax|schema|postgres|pgrst|jwt|fetch failed|undefined|null value|duplicate key|stack|timeout|ECONN|TypeError|ReferenceError)\b|[{}<>;=]|https?:\/\//i;
/** Propoziția pe care o vede agentul: cea scrisă de regulile CRM-ului (și de garda din baza de date), niciodată text tehnic. */
export function resultSentence(problem: unknown, fallback: string): string {
  const o = (problem && typeof problem === "object" ? problem : {}) as { code?: unknown; message?: unknown };
  const message = typeof o.message === "string" ? o.message.trim() : "";
  const sqlState = typeof o.code === "string" && /^[0-9A-Z]{5}$/.test(o.code) && o.code !== "P0001";
  if (!message || !message.includes(" ") || message.length > 400 || TECHNICAL.test(message) || sqlState) return fallback;
  return message;
}

// ───────────────────────── Comisioane ─────────────────────────

export type PropertyName = { id: string; reference: string | null; title: string | null };
export type ContactName = { id: string; first_name: string | null; last_name: string | null };
export const propertyName = (p: PropertyName | null | undefined) => (p ? `${p.reference ?? ""} ${p.title ?? ""}`.trim() : "");
export const contactName = (c: ContactName | null | undefined) => (c ? `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || "—" : "");

export function commissionsCount(n: number): string {
  if (n === 0) return "Niciun comision";
  if (n === 1) return "1 comision";
  return `${n} ${n % 100 === 0 || n % 100 >= 20 ? "de comisioane" : "comisioane"}`;
}

export function commissionFiltersOf(input: { from?: string | undefined; to?: string | undefined; agent?: string | undefined; kind?: string | undefined; ptype?: string | undefined; status?: string | undefined }) {
  return { from: input.from ?? "", to: input.to ?? "", agent: input.agent ?? ALL, kind: input.kind ?? ALL, ptype: input.ptype ?? ALL, status: input.status ?? ALL };
}

export function commissionChoices(scope: CommissionScope, profiles: { id: string; full_name: string | null }[]) {
  return {
    agents: scope.isAdmin ? profiles.map((p) => ({ value: p.id, label: p.full_name ?? "—" })) : [],
    kinds: choice(transactionLabels),
    types: choice(propertyTypeLabels),
    payers: choice(commissionPayerLabels),
    statuses: choice(commissionStatusLabels),
    currencies: COMMISSION_CURRENCIES.map((c) => ({ value: c, label: c })),
  };
}

type RowContext = { scope: CommissionScope; currency: DisplayCurrency; names: Map<string, string>; properties: Map<string, PropertyName> };

export function toMobileCommissionRow(r: CommissionRecord, ctx: RowContext) {
  const editable = canEditCommission(r, ctx.scope.userId, ctx.scope.isAdmin);
  const money = (v: number) => formatMoney(convertCommissionAmount(Number(v), r.currency, ctx.currency, r.ron_to_eur_rate), ctx.currency);
  return {
    id: r.id,
    title: propertyName(r.property_id ? ctx.properties.get(r.property_id) : null) || r.location_text || "—",
    line: `${roDate(r.transaction_date)} · ${transactionLabels[r.transaction_kind] ?? r.transaction_kind} · ${propertyTypeLabels[r.property_type] ?? r.property_type}${ctx.scope.isAdmin ? ` · ${ctx.names.get(r.agent_id) ?? "—"}` : ""}`,
    agency: money(r.agency_commission),
    agent: money(r.agent_amount),
    statusLabel: commissionStatusLabels[r.status] ?? r.status,
    tone: statusTone[r.status] ?? "neutral",
    editable,
    lock: editable ? null : "Alocat",
  };
}

/** Totalurile de sub listă, ca pe site: în moneda de afișare, fără comisioanele anulate. */
export function commissionListTotals(rows: CommissionRecord[], currency: DisplayCurrency) {
  const t = reportKpis(rows, currency);
  return {
    count: `${commissionsCount(rows.length)} (fără cele anulate în totaluri)`,
    currency,
    lines: [
      { label: "Comision agenție", value: formatMoney(t.agencyEur, currency) },
      { label: "Suma agenților", value: formatMoney(t.agentEur, currency) },
      { label: "Încasat", value: formatMoney(t.collectedEur, currency) },
      { label: "De încasat", value: formatMoney(t.pendingEur, currency) },
    ],
  };
}

export function toMobileCommission(r: CommissionRecord, ctx: { scope: CommissionScope; agent: string; property: PropertyName | null; contact: ContactName | null }) {
  const editable = canEditCommission(r, ctx.scope.userId, ctx.scope.isAdmin);
  const money = (v: number) => formatMoney(Number(v), r.currency);
  const rate = Number(r.ron_to_eur_rate);
  const rows = [
    { label: "Data tranzacției", value: roDate(r.transaction_date) },
    ...(ctx.scope.isAdmin ? [{ label: "Agent", value: ctx.agent }] : []),
    { label: "Tip tranzacție", value: transactionLabels[r.transaction_kind] ?? r.transaction_kind },
    { label: "Tip proprietate", value: propertyTypeLabels[r.property_type] ?? r.property_type },
    r.property_id ? { label: "Proprietate", value: propertyName(ctx.property) || "—" } : { label: "Adresă / zonă", value: r.location_text || "—" },
    { label: "Client", value: contactName(ctx.contact) || "—" },
    { label: "Valoarea tranzacției", value: money(r.transaction_value) },
    { label: "Comision încasat de agenție", value: money(r.agency_commission) },
    { label: "Suma agentului", value: money(r.agent_amount) },
    { label: "Cine plătește", value: commissionPayerLabels[r.payer] ?? r.payer },
    { label: "Stare", value: commissionStatusLabels[r.status] ?? r.status },
    ...(r.status === "collected" ? [{ label: "Data încasării", value: r.collected_at ? roDate(r.collected_at) : "—" }] : []),
    ...(Number.isFinite(rate) && rate > 0 ? [{ label: `Curs ${r.rate_source === "BCE" ? "BCE" : "BNR"} (1 EUR)`, value: `${new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(rate)} RON` }] : []),
    ...(r.notes ? [{ label: "Note", value: r.notes }] : []),
  ];
  return {
    id: r.id,
    title: propertyName(ctx.property) || r.location_text || "—",
    status: r.status,
    statusLabel: commissionStatusLabels[r.status] ?? r.status,
    tone: statusTone[r.status] ?? "neutral",
    collectedAt: r.collected_at,
    editable,
    lock: editable ? null : MOBILE_COMMISSION_LOCKED,
    rows,
    statuses: editable ? choice(commissionStatusLabels) : [],
  };
}

export type MobileCommissionValues = {
  agentId: string; transactionDate: string; transactionKind: "sale" | "rent"; propertyType: string; propertyId: string | null; contactId: string | null;
  locationText: string; transactionValue: string; agencyCommission: string; agentAmount: string; currency: "EUR" | "RON";
  payer: "buyer" | "seller" | "owner" | "tenant"; status: "pending" | "collected" | "cancelled"; collectedAt: string; notes: string;
};

export function fromCommissionForm(f: CommissionForm): MobileCommissionValues {
  return {
    agentId: f.agent_id, transactionDate: f.transaction_date, transactionKind: f.transaction_kind, propertyType: f.property_type, propertyId: f.property_id, contactId: f.contact_id,
    locationText: f.location_text, transactionValue: f.transaction_value, agencyCommission: f.agency_commission, agentAmount: f.agent_amount, currency: f.currency,
    payer: f.payer, status: f.status, collectedAt: f.collected_at, notes: f.notes,
  };
}

export function toCommissionForm(v: MobileCommissionValues): CommissionForm {
  return {
    agent_id: v.agentId, transaction_date: v.transactionDate, transaction_kind: v.transactionKind, property_type: v.propertyType, property_id: v.propertyId, contact_id: v.contactId,
    location_text: v.locationText, transaction_value: v.transactionValue, agency_commission: v.agencyCommission, agent_amount: v.agentAmount, currency: v.currency,
    payer: v.payer, status: v.status, collected_at: v.collectedAt, notes: v.notes,
  };
}

/** Formularul unui comision salvat, cu aceleași valori pe care le pune site-ul la „Modifică”. */
export function commissionRowForm(r: CommissionRecord): CommissionForm {
  return {
    agent_id: r.agent_id, transaction_date: r.transaction_date, transaction_kind: r.transaction_kind, property_type: r.property_type, property_id: r.property_id, contact_id: r.contact_id,
    location_text: r.location_text ?? "", transaction_value: String(r.transaction_value), agency_commission: String(r.agency_commission), agent_amount: String(r.agent_amount),
    currency: r.currency as CommissionForm["currency"], payer: r.payer as CommissionForm["payer"], status: r.status as CommissionForm["status"], collected_at: r.collected_at ?? "", notes: r.notes ?? "",
  };
}

export const COMMISSION_PRESETS: { value: ReportPreset; label: string }[] = [
  { value: "week", label: "Săptămâna curentă" },
  { value: "month", label: "Luna curentă" },
  { value: "year", label: "Anul curent" },
  { value: "custom", label: "Interval la alegere" },
];

const monthLabel = (m: string) => new Intl.DateTimeFormat("ro-RO", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const share = (value: number, max: number) => (max > 0 && value > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0);

/** Fila „Rapoarte” din Comisioane, cu aceleași funcții și aceleași texte de comparație ca pe site. */
export function commissionReport(
  rows: CommissionRecord[],
  ask: { preset: ReportPreset; from?: string | undefined; to?: string | undefined; currency: DisplayCurrency; today: Date },
  ctx: { scope: CommissionScope; names: Map<string, string> },
) {
  const { currency } = ask;
  const range = reportRange(ask.preset, ask.today, ask.preset === "custom" ? { from: ask.from ?? "", to: ask.to ?? "" } : undefined);
  const prev = previousRange(range);
  const lastYear = lastYearRange(range);
  const current = rows.filter((r) => inRange(r.transaction_date, range));
  const cur = reportKpis(current, currency);
  const prevK = reportKpis(rows.filter((r) => inRange(r.transaction_date, prev)), currency);
  const lyK = reportKpis(rows.filter((r) => inRange(r.transaction_date, lastYear)), currency);
  const eur = (v: number) => formatMoney(Math.round(v), currency);
  const comparison = (now: number, ref: number, label: string, count = false) => {
    const c = compareValue(now, ref);
    return `${label}: ${c.pct === null ? "—" : `${c.pct > 0 ? "+" : ""}${Math.round(c.pct)}%`} (${c.diff >= 0 ? "+" : ""}${count ? c.diff : eur(c.diff)})`;
  };
  const kpi = (label: string, key: keyof typeof cur, tone: string, count = false) => ({
    label, tone,
    value: count ? String(cur[key]) : eur(cur[key]),
    previous: comparison(cur[key], prevK[key], "vs. perioada anterioară", count),
    lastYear: comparison(cur[key], lyK[key], "vs. anul trecut", count),
  });
  const series = monthlySeries(rows, range, currency);
  const top = Math.max(0, ...series.flatMap((p) => [p.current, p.lastYear]));
  const breakdown = (title: string, key: "transaction_kind" | "property_type" | "agent_id", name: (k: string) => string) => {
    const slices = breakdownBy(current, key, currency);
    const max = Math.max(0, ...slices.map((s) => s.value));
    return { title, note: `Comisionul agenției${key === "agent_id" ? " pe agent" : ""} (${currency})`, rows: slices.map((s) => ({ label: name(s.key), value: formatMoney(s.value, currency), count: s.count, share: share(s.value, max) })) };
  };
  return {
    preset: ask.preset,
    presets: COMMISSION_PRESETS,
    currency,
    from: range.from,
    to: range.to,
    range: `${roDate(range.from)} — ${roDate(range.to)} · ${currency}`,
    isAdmin: ctx.scope.isAdmin,
    kpis: [
      kpi("Comision agenție", "agencyEur", "neutral"),
      kpi("Suma agenților", "agentEur", "neutral"),
      kpi("Tranzacții", "count", "neutral", true),
      kpi("Comision mediu / tranzacție", "avgEur", "neutral"),
      kpi("Încasat", "collectedEur", "success"),
      kpi("De încasat", "pendingEur", "warning"),
    ],
    monthly: {
      title: "Evoluția pe luni",
      note: `Perioada aleasă comparată cu anul trecut (${currency})`,
      currentLabel: "Perioada aleasă",
      lastYearLabel: "Anul trecut",
      rows: series.map((p) => ({ label: monthLabel(p.month), current: formatMoney(p.current, currency), currentShare: share(p.current, top), lastYear: formatMoney(p.lastYear, currency), lastYearShare: share(p.lastYear, top) })),
    },
    breakdowns: [
      breakdown("Pe tip tranzacție", "transaction_kind", (k) => transactionLabels[k] ?? k),
      breakdown("Pe tip proprietate", "property_type", (k) => propertyTypeLabels[k] ?? k),
      ...(ctx.scope.isAdmin ? [breakdown("Clasament agenți", "agent_id", (k) => ctx.names.get(k) ?? "—")] : []),
    ],
    empty: cur.count === 0 ? "Niciun comision în perioada aleasă." : null,
    webNote: "Descărcarea raportului în PDF rămâne pe site.",
  };
}

// ───────────────────────── Obiective ─────────────────────────

export type GoalRow = { id: string; metric: string; period: string; user_id: string | null; target: number | string; progress: number | string };

export function goalsCount(n: number): string {
  if (n === 1) return "1 obiectiv";
  return `${n} ${n % 100 === 0 || n % 100 >= 20 ? "de obiective" : "obiective"}`;
}

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isGoalPeriod = (period: string) => PERIOD.test(period);
/** „2026-12” → „decembrie 2026”. */
export function goalPeriodLabel(period: string): string {
  if (!isGoalPeriod(period)) return period;
  return new Intl.DateTimeFormat("ro-RO", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${period}-01T00:00:00Z`));
}

export function toMobileGoals(
  all: GoalRow[],
  data: GoalData,
  ctx: { userId: string; isAdmin: boolean; profiles: { id: string; full_name: string | null }[]; period: string; rangeOf: (period: string) => { start: Date; end: Date } },
) {
  const board = goalsBoard(all, data, { userId: ctx.userId, isAdmin: ctx.isAdmin }, ctx.rangeOf);
  const nameFor = (id: string | null) => (id ? (ctx.profiles.find((p) => p.id === id)?.full_name ?? "Agent") : "Toată agenția");
  const has = board.computed.length > 0;
  return {
    canManage: ctx.isAdmin,
    description: "Ținte lunare pe agenție și pe agent, cu progres calculat din date reale.",
    meta: has ? [{ label: goalsCount(board.computed.length), tone: "neutral" }, { label: `${board.done} îndeplinite`, tone: "success" }] : [],
    summary: has
      ? [
          { label: "Obiective active", value: String(board.computed.length), tone: "neutral" },
          { label: "Realizare medie", value: `${board.average}%`, tone: "primary" },
          { label: "Îndeplinite", value: String(board.done), tone: "success" },
          { label: "Sub 50%", value: String(board.risk), tone: "warning" },
        ]
      : [],
    periods: board.byPeriod.map(([period, items]) => ({
      period,
      label: goalPeriodLabel(period),
      count: goalsCount(items.length),
      goals: items.map(({ goal: g, realized, target, pct }) => {
        const money = g.metric === "commission";
        return {
          id: g.id,
          metric: g.metric,
          metricLabel: goalMetricLabels[g.metric] ?? g.metric,
          who: nameFor(g.user_id),
          userId: g.user_id,
          period: g.period,
          pct,
          percent: `${pct}%`,
          tone: goalTone(pct),
          realized: money ? formatMoney(realized, "EUR") : String(realized),
          target: `din ${money ? formatMoney(target, "EUR") : String(target)}`,
          manual: `Progres manual: ${Number(g.progress)}`,
          targetValue: String(g.target),
          progressValue: String(Number(g.progress)),
        };
      }),
    })),
    empty: has ? null : { title: "Niciun obiectiv definit", description: "Adminul agenției poate defini ținte lunare pentru echipă." },
    choices: ctx.isAdmin
      ? { metrics: choice(goalMetricLabels), agents: [{ value: "", label: "Toată agenția" }, ...ctx.profiles.map((p) => ({ value: p.id, label: p.full_name ?? "Agent" }))] }
      : { metrics: [], agents: [] },
    defaults: { metric: "leads", target: "10", period: ctx.period, userId: "" },
    webNote: MOBILE_GOALS_WEB_NOTE,
  };
}

/** Verificarea de la salvarea unui obiectiv; întoarce propoziția de refuz sau `null`. */
export function goalProblem(input: { metric: string; period: string; target: string; progress?: string | undefined }): string | null {
  if (!(input.metric in goalMetricLabels)) return "Alege indicatorul.";
  if (!isGoalPeriod(input.period.trim())) return "Perioada se scrie AAAA-LL, de exemplu 2026-12.";
  const target = Number(input.target.replace(",", "."));
  if (input.target.trim() !== "" && (!Number.isFinite(target) || target < 0)) return "Ținta trebuie să fie un număr pozitiv.";
  if (input.progress !== undefined && input.progress.trim() !== "" && !Number.isFinite(Number(input.progress.replace(",", ".")))) return "Progresul manual trebuie să fie un număr.";
  return null;
}
export const goalNumber = (text: string) => Number(text.replace(",", ".")) || 0;

// ───────────────────────── Rapoarte ─────────────────────────

export const REPORT_PERIODS: { value: PeriodOption; label: string }[] = [
  { value: "month", label: "Luna asta" },
  { value: "3months", label: "Ultimele 3 luni" },
  { value: "6months", label: "Ultimele 6 luni" },
  { value: "year", label: "Anul" },
  { value: "custom", label: "Interval custom" },
];

export function toMobileReports(
  s: ReturnType<typeof reportSummary>,
  ask: { period: PeriodOption; from: string; to: string; agentId: string; source: string; txKind: string },
  profiles: { id: string; full_name: string | null }[],
  day: (date: Date) => string,
) {
  const bars = (title: string, rows: { label: string; n: number }[], empty: string) => {
    const max = Math.max(0, ...rows.map((r) => r.n));
    return { title, rows: rows.map((r) => ({ label: r.label, value: String(r.n), share: share(r.n, max) })), empty: rows.length === 0 ? empty : null };
  };
  const weekTop = Math.max(0, ...s.activityByWeek.map((w) => w.apeluri + w.intalniri + w.vizionari + w.task));
  return {
    period: ask.period,
    periods: REPORT_PERIODS,
    from: ask.from,
    to: ask.to,
    agentId: ask.agentId,
    source: ask.source,
    txKind: ask.txKind,
    range: `${day(s.start)} – ${day(s.end)}`,
    choices: {
      agents: [{ value: "all", label: "Toți agenții" }, ...profiles.map((p) => ({ value: p.id, label: p.full_name ?? "—" }))],
      sources: [{ value: "all", label: "Toate" }, ...s.sources.map((v) => ({ value: v, label: v }))],
      kinds: [{ value: "all", label: "Toate" }, ...choice(transactionLabels)],
    },
    kpis: [
      { label: "Proprietăți active", value: String(s.active), hint: `${s.newProperties} noi în perioadă`, tone: "neutral" },
      { label: "Lead-uri noi", value: String(s.newLeads), hint: `${s.qualified} calificate`, tone: "primary" },
      { label: "Rată conversie", value: `${s.conversion}%`, hint: `${s.won} câștigate · ${s.lost} pierdute`, tone: "success" },
      { label: "Vândute / Închiriate", value: `${s.sold} / ${s.rented}`, hint: `${s.expired} expirate`, tone: "info" },
    ],
    charts: [
      bars("Proprietăți după status", s.byStatus.map((r) => ({ label: r.name, n: r.value })), "Nicio proprietate pentru filtrele alese."),
      bars("Lead-uri după sursă", s.bySource.map((r) => ({ label: r.name, n: r.value })), "Niciun lead în perioada aleasă."),
      bars("Funnel lead-uri pe etape", s.byStage.map((r) => ({ label: r.name, n: r.leaduri })), "Niciun lead în perioada aleasă."),
    ],
    weeks: {
      title: "Activitate pe săptămâni",
      series: ["Apeluri", "Întâlniri", "Vizionări", "Task-uri"],
      rows: s.activityByWeek.map((w) => {
        const total = w.apeluri + w.intalniri + w.vizionari + w.task;
        return { label: `${w.week.slice(3)}.${w.week.slice(0, 2)}`, values: [w.apeluri, w.intalniri, w.vizionari, w.task], total: String(total), share: share(total, weekTop) };
      }),
      empty: s.activityByWeek.length === 0 ? "Nicio activitate în perioada aleasă." : null,
    },
    agents: {
      title: "Activitatea agenților",
      note: "Comparativ pe perioada și filtrele selectate.",
      columns: ["Proprietăți", "Lead-uri", "Vizionări", "Activități", "Tranzacții"],
      rows: s.perAgent.map((a) => ({ id: a.id, name: a.name, values: [a.proprietati, a.leaduri, a.vizionari, a.activitati, a.tranzactii] })),
      empty: s.perAgent.length === 0 ? "Nu există agenți în agenție pentru intervalul selectat." : null,
    },
    webNote: MOBILE_REPORTS_WEB_NOTE,
  };
}

export const dayOf = (parts: { year: number; month: number; day: number }) => `${two(parts.day)}.${two(parts.month + 1)}.${parts.year}`;
