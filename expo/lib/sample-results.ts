// Invented commissions, goals and reports for the sample-data mode (Quick view and demos). Nothing here is real and
// nothing is sent anywhere; the amounts are written by hand, as the CRM would send them.
import type { CommissionDetail, CommissionFilters, CommissionForm, CommissionReport, CommissionSave, CommissionsPage, CommissionStatus, Currency, Goals, GoalSave, ReportFilters, Reports } from "./results";
import { ALL } from "./results";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const SAMPLE_COMMISSION_IDS = { flat: id(1401), studio: id(1402), house: id(1403), office: id(1404) };
const AGENTS = [
  { value: id(1451), label: "Ana Pop" },
  { value: id(1452), label: "Bogdan Ilie" },
];
const STATUS: Record<string, { label: string; tone: string }> = { pending: { label: "De încasat", tone: "warning" }, collected: { label: "Încasat", tone: "success" }, cancelled: { label: "Anulat", tone: "neutral" } };
const choices: CommissionsPage["choices"] = {
  agents: AGENTS,
  kinds: [{ value: "sale", label: "Vânzare" }, { value: "rent", label: "Închiriere" }],
  types: [{ value: "apartment", label: "Apartament" }, { value: "studio", label: "Garsonieră" }, { value: "house", label: "Casă / Vilă" }, { value: "land", label: "Teren" }, { value: "commercial", label: "Spațiu comercial" }, { value: "office", label: "Birou" }, { value: "industrial", label: "Industrial" }],
  payers: [{ value: "buyer", label: "Cumpărător" }, { value: "seller", label: "Vânzător" }, { value: "owner", label: "Proprietar" }, { value: "tenant", label: "Chiriaș" }],
  statuses: [{ value: "pending", label: "De încasat" }, { value: "collected", label: "Încasat" }, { value: "cancelled", label: "Anulat" }],
  currencies: [{ value: "EUR", label: "EUR" }, { value: "RON", label: "RON" }],
};

interface SampleRow {
  id: string;
  title: string;
  date: string;
  kind: string;
  type: string;
  agent: string;
  eur: [string, string];
  ron: [string, string];
  saved: [string, string, string];
  status: string;
  collectedAt: string | null;
  editable: boolean;
}
let rows: SampleRow[] = [
  { id: SAMPLE_COMMISSION_IDS.flat, title: "HB-204 Apartament 2 camere, Parcul Teilor", date: "2026-12-18", kind: "sale", type: "apartment", agent: "Ana Pop", eur: ["3.600 EUR", "1.800 EUR"], ron: ["17.892 RON", "8.946 RON"], saved: ["120.000 EUR", "3.600 EUR", "1.800 EUR"], status: "collected", collectedAt: "2026-12-20", editable: true },
  { id: SAMPLE_COMMISSION_IDS.studio, title: "Str. Fabricii 12, Mărăști", date: "2026-12-11", kind: "rent", type: "studio", agent: "Bogdan Ilie", eur: ["400 EUR", "200 EUR"], ron: ["1.988 RON", "994 RON"], saved: ["1.988 RON", "1.988 RON", "994 RON"], status: "pending", collectedAt: null, editable: true },
  { id: SAMPLE_COMMISSION_IDS.house, title: "HB-117 Casă cu grădină și garaj dublu, Centru", date: "2026-12-02", kind: "sale", type: "house", agent: "Ana Pop", eur: ["5.200 EUR", "2.080 EUR"], ron: ["25.844 RON", "10.338 RON"], saved: ["260.000 EUR", "5.200 EUR", "2.080 EUR"], status: "pending", collectedAt: null, editable: false },
  { id: SAMPLE_COMMISSION_IDS.office, title: "HB-090 Birou, Calea Turzii", date: "2026-11-20", kind: "rent", type: "office", agent: "Bogdan Ilie", eur: ["900 EUR", "300 EUR"], ron: ["4.473 RON", "1.491 RON"], saved: ["1.800 EUR", "900 EUR", "300 EUR"], status: "cancelled", collectedAt: null, editable: true },
];
const createdKeys = new Set<string>();
const ro = (day: string) => day.split("-").reverse().join(".");
const label = (list: readonly { value: string; label: string }[], value: string) => list.find((c) => c.value === value)?.label ?? value;

export function sampleCommissions(filters: CommissionFilters, currency: Currency, offset: number): CommissionsPage {
  const found = rows.filter((r) => (filters.status === ALL || r.status === filters.status) && (filters.kind === ALL || r.kind === filters.kind) && (filters.ptype === ALL || r.type === filters.ptype) && (filters.agent === ALL || label(AGENTS, filters.agent) === r.agent) && (!filters.from || r.date >= filters.from) && (!filters.to || r.date <= filters.to));
  const eur = currency === "EUR";
  return {
    isAdmin: true,
    description: "Toate comisioanele agenției.",
    currency,
    commissions: offset > 0 ? [] : found.map((r) => ({
      id: r.id, title: r.title, line: `${ro(r.date)} · ${label(choices.kinds, r.kind)} · ${label(choices.types, r.type)} · ${r.agent}`,
      agency: (eur ? r.eur : r.ron)[0], agent: (eur ? r.eur : r.ron)[1], statusLabel: STATUS[r.status]?.label ?? r.status, tone: STATUS[r.status]?.tone ?? "neutral", editable: r.editable, lock: r.editable ? null : "Alocat",
    })),
    total: found.length,
    nextOffset: null,
    totals: {
      count: `${found.length === 1 ? "1 comision" : `${found.length} comisioane`} (fără cele anulate în totaluri)`,
      currency,
      lines: eur
        ? [{ label: "Comision agenție", value: "9.200 EUR" }, { label: "Suma agenților", value: "4.080 EUR" }, { label: "Încasat", value: "3.600 EUR" }, { label: "De încasat", value: "5.600 EUR" }]
        : [{ label: "Comision agenție", value: "45.724 RON" }, { label: "Suma agenților", value: "20.278 RON" }, { label: "Încasat", value: "17.892 RON" }, { label: "De încasat", value: "27.832 RON" }],
    },
    choices,
    webNote: "Exportul Excel, CSV și PDF și ștergerea unui comision rămân pe site.",
  };
}

export function sampleCommission(commissionId: string): CommissionDetail {
  const r = rows.find((row) => row.id === commissionId) ?? rows[0]!;
  return {
    id: r.id, title: r.title, status: r.status, statusLabel: STATUS[r.status]?.label ?? r.status, tone: STATUS[r.status]?.tone ?? "neutral", collectedAt: r.collectedAt, editable: r.editable,
    lock: r.editable ? null : "Comisionul a fost alocat de administrator și poate fi doar citit.",
    rows: [
      { label: "Data tranzacției", value: ro(r.date) }, { label: "Agent", value: r.agent }, { label: "Tip tranzacție", value: label(choices.kinds, r.kind) }, { label: "Tip proprietate", value: label(choices.types, r.type) },
      { label: r.title.startsWith("HB-") ? "Proprietate" : "Adresă / zonă", value: r.title }, { label: "Client", value: "Maria Ionescu" }, { label: "Valoarea tranzacției", value: r.saved[0] },
      { label: "Comision încasat de agenție", value: r.saved[1] }, { label: "Suma agentului", value: r.saved[2] }, { label: "Cine plătește", value: r.kind === "rent" ? "Proprietar" : "Cumpărător" },
      { label: "Stare", value: STATUS[r.status]?.label ?? r.status }, ...(r.status === "collected" ? [{ label: "Data încasării", value: r.collectedAt ? ro(r.collectedAt) : "—" }] : []),
      { label: "Curs BNR (1 EUR)", value: "4,9700 RON" }, { label: "Note", value: "Comision achitat în două tranșe, a doua la predarea cheilor." },
    ],
    statuses: r.editable ? choices.statuses : [],
  };
}

export function sampleCommissionForm(from: { id?: string | null; contractId?: string | null; propertyId?: string | null }): CommissionForm {
  const existing = from.id ? rows.find((r) => r.id === from.id) : null;
  const prefilled = Boolean(from.contractId || from.propertyId);
  return {
    title: existing ? "Modifică comisionul" : "Adaugă comision",
    id: existing?.id ?? null,
    key: existing ? null : id(1460 + createdKeys.size),
    isAdmin: true,
    values: {
      agentId: AGENTS[existing?.agent === "Bogdan Ilie" ? 1 : 0]!.value, transactionDate: existing?.date ?? "2026-12-28", transactionKind: existing?.kind ?? "sale", propertyType: existing?.type ?? "apartment",
      propertyId: existing?.title.startsWith("HB-") || prefilled ? id(1470) : null, contactId: existing || prefilled ? id(1471) : null, locationText: existing && !existing.title.startsWith("HB-") ? existing.title : "",
      transactionValue: existing ? "120000" : prefilled ? "98000" : "", agencyCommission: existing ? "3600" : prefilled ? "2940" : "", agentAmount: existing ? "1800" : "", currency: "EUR",
      payer: existing?.kind === "rent" ? "owner" : "buyer", status: existing?.status ?? "pending", collectedAt: existing?.collectedAt ?? "", notes: existing ? "Comision achitat în două tranșe." : "",
    },
    propertyLabel: existing?.title.startsWith("HB-") ? existing.title : prefilled ? "HB-204 Apartament 2 camere, Parcul Teilor" : null,
    contactLabel: existing || prefilled ? "Maria Ionescu" : null,
    choices,
  };
}

export function sampleCommissionSave(input: CommissionSave): { id: string; message: string; repeated: boolean } {
  if (input.id) {
    rows = rows.map((r) => (r.id === input.id ? { ...r, status: input.values.status, collectedAt: input.values.collectedAt || null, date: input.values.transactionDate, kind: input.values.transactionKind, type: input.values.propertyType } : r));
    return { id: input.id, message: "Comision actualizat", repeated: false };
  }
  const key = input.key ?? id(1499);
  if (createdKeys.has(key)) return { id: key, message: "Comision adăugat", repeated: true };
  createdKeys.add(key);
  const v = input.values;
  const sum = (text: string) => `${text || "0"} ${v.currency}`;
  rows = [{ id: key, title: v.locationText || "HB-204 Apartament 2 camere, Parcul Teilor", date: v.transactionDate, kind: v.transactionKind, type: v.propertyType, agent: label(AGENTS, v.agentId), eur: [sum(v.agencyCommission), sum(v.agentAmount)], ron: [sum(v.agencyCommission), sum(v.agentAmount)], saved: [sum(v.transactionValue), sum(v.agencyCommission), sum(v.agentAmount)], status: v.status, collectedAt: v.collectedAt || null, editable: true }, ...rows];
  return { id: key, message: "Comision adăugat", repeated: false };
}

export function sampleCommissionStatus(commissionId: string, status: CommissionStatus, collectedAt: string): { ok: boolean; message: string } {
  rows = rows.map((r) => (r.id === commissionId ? { ...r, status, collectedAt: status === "collected" ? collectedAt || r.collectedAt : null } : r));
  return { ok: true, message: "Starea a fost actualizată" };
}

export function sampleCommissionReport(ask: { preset: string; currency: Currency }): CommissionReport {
  const c = ask.currency;
  const empty = ask.preset === "week";
  const m = (eur: string, ron: string) => `${empty ? "0" : c === "EUR" ? eur : ron} ${c}`;
  const ranges: Record<string, [string, string]> = { week: ["2026-12-28", "2027-01-03"], month: ["2026-12-01", "2026-12-31"], year: ["2026-01-01", "2026-12-31"], custom: ["2026-11-01", "2026-11-30"] };
  const [from, to] = ranges[ask.preset] ?? ranges["month"]!;
  return {
    preset: ask.preset, currency: c, from, to, range: `${ro(from)} — ${ro(to)} · ${c}`, isAdmin: true,
    presets: [{ value: "week", label: "Săptămâna curentă" }, { value: "month", label: "Luna curentă" }, { value: "year", label: "Anul curent" }, { value: "custom", label: "Interval la alegere" }],
    agents: [{ value: ALL, label: "Toți agenții" }, ...AGENTS],
    kpis: [
      { label: "Comision agenție", value: m("9.200", "45.724"), tone: "neutral", previous: `vs. perioada anterioară: +28% (+${m("2.000", "9.940")})`, lastYear: `vs. anul trecut: +84% (+${m("4.200", "20.874")})` },
      { label: "Suma agenților", value: m("4.080", "20.278"), tone: "neutral", previous: `vs. perioada anterioară: +12% (+${m("440", "2.187")})`, lastYear: `vs. anul trecut: — (+${m("4.080", "20.278")})` },
      { label: "Tranzacții", value: empty ? "0" : "3", tone: "neutral", previous: "vs. perioada anterioară: +50% (+1)", lastYear: "vs. anul trecut: +200% (+2)" },
      { label: "Comision mediu / tranzacție", value: m("3.067", "15.241"), tone: "neutral", previous: `vs. perioada anterioară: -15% (-${m("533", "2.649")})`, lastYear: `vs. anul trecut: -39% (-${m("1.933", "9.609")})` },
      { label: "Încasat", value: m("3.600", "17.892"), tone: "success", previous: `vs. perioada anterioară: -50% (-${m("3.600", "17.892")})`, lastYear: `vs. anul trecut: -28% (-${m("1.400", "6.958")})` },
      { label: "De încasat", value: m("5.600", "27.832"), tone: "warning", previous: `vs. perioada anterioară: — (+${m("5.600", "27.832")})`, lastYear: `vs. anul trecut: — (+${m("5.600", "27.832")})` },
    ],
    monthly: {
      title: "Evoluția pe luni", note: `Perioada aleasă comparată cu anul trecut (${c})`, currentLabel: "Perioada aleasă", lastYearLabel: "Anul trecut",
      rows: ask.preset === "year"
        ? [["oct. 26", "4.100", "20.377", 45, "2.300", "11.431", 25], ["nov. 26", "7.200", "35.784", 78, "6.100", "30.317", 66], ["dec. 26", "9.200", "45.724", 100, "5.000", "24.850", 54]].map(([l, e, r, s, le, lr, ls]) => ({ label: String(l), current: m(String(e), String(r)), currentShare: Number(s), lastYear: m(String(le), String(lr)), lastYearShare: Number(ls) }))
        : [{ label: "dec. 26", current: m("9.200", "45.724"), currentShare: empty ? 0 : 100, lastYear: m("5.000", "24.850"), lastYearShare: empty ? 0 : 54 }],
    },
    breakdowns: empty
      ? [{ title: "Pe tip tranzacție", note: `Comisionul agenției (${c})`, rows: [] }, { title: "Pe tip proprietate", note: `Comisionul agenției (${c})`, rows: [] }, { title: "Clasament agenți", note: `Comisionul agenției pe agent (${c})`, rows: [] }]
      : [
          { title: "Pe tip tranzacție", note: `Comisionul agenției (${c})`, rows: [{ label: "Vânzare", value: m("8.800", "43.736"), count: 2, share: 100 }, { label: "Închiriere", value: m("400", "1.988"), count: 1, share: 5 }] },
          { title: "Pe tip proprietate", note: `Comisionul agenției (${c})`, rows: [{ label: "Casă / Vilă", value: m("5.200", "25.844"), count: 1, share: 100 }, { label: "Apartament", value: m("3.600", "17.892"), count: 1, share: 69 }, { label: "Garsonieră", value: m("400", "1.988"), count: 1, share: 8 }] },
          { title: "Clasament agenți", note: `Comisionul agenției pe agent (${c})`, rows: [{ label: "Ana Pop", value: m("8.800", "43.736"), count: 2, share: 100 }, { label: "Bogdan Ilie", value: m("400", "1.988"), count: 1, share: 5 }] },
        ],
    empty: empty ? "Niciun comision în perioada aleasă." : null,
    webNote: "Descărcarea raportului în PDF rămâne pe site.",
  };
}

type SampleGoal = Goals["periods"][number]["goals"][number];
const goal = (n: number, metric: string, metricLabel: string, who: string, userId: string | null, period: string, pct: number, realized: string, target: string, targetValue: string, progress = "0"): SampleGoal => ({
  id: id(1480 + n), metric, metricLabel, who, userId, period, pct, percent: `${pct}%`, tone: pct >= 100 ? "success" : pct >= 50 ? "primary" : "warning", realized, target: `din ${target}`, manual: `Progres manual: ${progress}`, targetValue, progressValue: progress,
});
let goals: SampleGoal[] = [
  goal(1, "leads", "Lead-uri", "Toată agenția", null, "2026-12", 64, "32", "50", "50"),
  goal(2, "viewings", "Vizionări", "Ana Pop", AGENTS[0]!.value, "2026-12", 0, "0", "12", "12", "2"),
  goal(3, "commission", "Comision", "Toată agenția", null, "2026-12", 100, "11.400 EUR", "10.000 EUR", "10000"),
  goal(4, "transactions", "Tranzacții", "Bogdan Ilie", AGENTS[1]!.value, "2026-11", 100, "3", "2", "2"),
];
const goalKeys = new Set<string>();
const METRICS = [{ value: "leads", label: "Lead-uri" }, { value: "viewings", label: "Vizionări" }, { value: "new_properties", label: "Proprietăți noi" }, { value: "transactions", label: "Tranzacții" }, { value: "commission", label: "Comision" }];
const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
const many = (n: number) => (n === 1 ? "1 obiectiv" : `${n} obiective`);

export function sampleGoals(): Goals {
  const periods = [...new Set(goals.map((g) => g.period))].sort().reverse();
  const done = goals.filter((g) => g.pct >= 100).length;
  return {
    canManage: true,
    description: "Ținte lunare pe agenție și pe agent, cu progres calculat din date reale.",
    meta: [{ label: many(goals.length), tone: "neutral" }, { label: `${done} îndeplinite`, tone: "success" }],
    summary: [{ label: "Obiective active", value: String(goals.length), tone: "neutral" }, { label: "Realizare medie", value: "66%", tone: "primary" }, { label: "Îndeplinite", value: String(done), tone: "success" }, { label: "Sub 50%", value: String(goals.filter((g) => g.pct < 50).length), tone: "warning" }],
    periods: periods.map((period) => {
      const list = goals.filter((g) => g.period === period);
      return { period, label: `${MONTHS[Number(period.slice(5)) - 1] ?? period} ${period.slice(0, 4)}`, count: many(list.length), goals: list };
    }),
    empty: null,
    choices: { metrics: METRICS, agents: [{ value: "", label: "Toată agenția" }, ...AGENTS] },
    defaults: { metric: "leads", target: "10", period: "2026-12", userId: "" },
    key: id(1490 + goalKeys.size),
    webNote: "Ștergerea unui obiectiv rămâne pe site.",
  };
}

export function sampleGoalSave(input: GoalSave): { id: string; message: string; repeated: boolean } {
  const who = input.userId ? label(AGENTS, input.userId) : "Toată agenția";
  const metricLabel = label(METRICS, input.metric);
  if (input.id) {
    goals = goals.map((g) => (g.id === input.id ? { ...g, metric: input.metric, metricLabel, who, userId: input.userId || null, period: input.period, target: `din ${input.target}`, targetValue: input.target, manual: `Progres manual: ${input.progress ?? g.progressValue}`, progressValue: input.progress ?? g.progressValue } : g));
    return { id: input.id, message: "Obiectivul a fost actualizat.", repeated: false };
  }
  const key = input.key ?? id(1498);
  if (goalKeys.has(key)) return { id: key, message: "Obiectivul a fost creat.", repeated: true };
  goalKeys.add(key);
  goals = [...goals, { ...goal(0, input.metric, metricLabel, who, input.userId || null, input.period, 0, "0", input.target, input.target), id: key }];
  return { id: key, message: "Obiectivul a fost creat.", repeated: false };
}

export function sampleReports(filters: ReportFilters): Reports {
  const empty = filters.period === "custom";
  const ranges: Record<string, string> = { month: "28.11.2026 – 28.12.2026", "3months": "28.09.2026 – 28.12.2026", "6months": "28.06.2026 – 28.12.2026", year: "28.12.2025 – 28.12.2026", custom: `${ro(filters.from || "2020-01-01")} – ${ro(filters.to || "2020-01-31")}` };
  return {
    period: filters.period, from: filters.from, to: filters.to, agentId: filters.agentId, source: filters.source, txKind: filters.txKind, range: ranges[filters.period] ?? ranges["6months"]!,
    periods: [{ value: "month", label: "Luna asta" }, { value: "3months", label: "Ultimele 3 luni" }, { value: "6months", label: "Ultimele 6 luni" }, { value: "year", label: "Anul" }, { value: "custom", label: "Interval custom" }],
    choices: { agents: [{ value: "all", label: "Toți agenții" }, ...AGENTS], sources: [{ value: "all", label: "Toate" }, { value: "storia", label: "storia" }, { value: "imobiliare.ro", label: "imobiliare.ro" }, { value: "site", label: "site" }], kinds: [{ value: "all", label: "Toate" }, { value: "sale", label: "Vânzare" }, { value: "rent", label: "Închiriere" }] },
    kpis: [
      { label: "Proprietăți active", value: "48", hint: `${empty ? 0 : 17} noi în perioadă`, tone: "neutral" },
      { label: "Lead-uri noi", value: empty ? "0" : "126", hint: `${empty ? 0 : 58} calificate`, tone: "primary" },
      { label: "Rată conversie", value: empty ? "0%" : "9%", hint: `${empty ? 0 : 11} câștigate · ${empty ? 0 : 23} pierdute`, tone: "success" },
      { label: "Vândute / Închiriate", value: empty ? "0 / 0" : "7 / 9", hint: "4 expirate", tone: "info" },
    ],
    charts: [
      { title: "Proprietăți după status", rows: [{ label: "Activ", value: "48", share: 100 }, { label: "Draft", value: "12", share: 25 }, { label: "Închiriat", value: "9", share: 19 }, { label: "Vândut", value: "7", share: 15 }, { label: "Expirat", value: "4", share: 8 }], empty: null },
      { title: "Lead-uri după sursă", rows: empty ? [] : [{ label: "storia", value: "52", share: 100 }, { label: "imobiliare.ro", value: "41", share: 79 }, { label: "site", value: "21", share: 40 }, { label: "necunoscut", value: "12", share: 23 }], empty: empty ? "Niciun lead în perioada aleasă." : null },
      { title: "Funnel lead-uri pe etape", rows: empty ? [] : [{ label: "Nou", value: "34", share: 100 }, { label: "Contactat", value: "27", share: 79 }, { label: "Calificat", value: "18", share: 53 }, { label: "Vizionare", value: "13", share: 38 }, { label: "Câștigat", value: "11", share: 32 }, { label: "Pierdut", value: "23", share: 68 }], empty: empty ? "Niciun lead în perioada aleasă." : null },
    ],
    weeks: {
      title: "Activitate pe săptămâni", series: ["Apeluri", "Întâlniri", "Vizionări", "Task-uri"],
      rows: empty ? [] : [{ label: "06.12", values: [14, 3, 6, 9], total: "32", share: 80 }, { label: "13.12", values: [18, 5, 8, 9], total: "40", share: 100 }, { label: "20.12", values: [9, 2, 4, 6], total: "21", share: 53 }],
      empty: empty ? "Nicio activitate în perioada aleasă." : null,
    },
    agents: { title: "Activitatea agenților", note: "Comparativ pe perioada și filtrele selectate.", columns: ["Proprietăți", "Lead-uri", "Vizionări", "Activități", "Tranzacții"], rows: [{ id: AGENTS[0]!.value, name: "Ana", values: [26, 71, 12, 58, 7] }, { id: AGENTS[1]!.value, name: "Bogdan", values: [22, 55, 6, 35, 4] }], empty: null },
    webNote: "Fila „Echipă și portofoliu” și exporturile CSV rămân pe site.",
  };
}
