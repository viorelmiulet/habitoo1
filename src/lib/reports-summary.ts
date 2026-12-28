// Rapoarte → „Rezumat”: perioadele, filtrele și cifrele paginii, într-un singur loc pentru site și pentru telefon.
// Logică pură; primește rândurile pe care le vede cel care cere și întoarce ce arată pagina.
import { leadStageLabels, propertyStatusLabels } from "@/lib/labels";
import { localClock, type ReportClock } from "@/lib/report-clock";

export type PeriodOption = "month" | "3months" | "6months" | "year" | "custom";
export type ReportFilters = { period: PeriodOption; from: string; to: string; agentId: string; source: string; txKind: string };
export type ReportData = {
  properties: { status: string; assigned_to: string | null; transaction_kind: string | null; created_at: string; updated_at: string }[];
  leads: { stage: string; source: string | null; assigned_to: string | null; created_at: string }[];
  activities: { kind: string | null; assigned_to: string | null; starts_at: string }[];
  profiles: { id: string; full_name: string | null }[];
};

export function periodBounds(period: PeriodOption, from: string, to: string, now: Date = new Date(), clock: ReportClock = localClock) {
  if (period === "custom" && from && to) return { start: new Date(from), end: new Date(to) };
  const end = now;
  const p = clock.parts(now);
  const at = (year: number, month: number) => clock.make(year, month, p.day, p.hours, p.minutes, p.seconds, p.ms);
  let start = new Date(now);
  if (period === "month") start = at(p.year, p.month - 1);
  else if (period === "3months") start = at(p.year, p.month - 3);
  else if (period === "6months") start = at(p.year, p.month - 6);
  else if (period === "year") start = at(p.year - 1, p.month);
  return { start, end };
}

/** Lunea săptămânii, la miezul nopții pe ceasul dat, scrisă ca dată ISO (cum o arată pagina). */
export function weekKey(date: Date, clock: ReportClock = localClock) {
  const p = clock.parts(date);
  const day = p.weekday || 7;
  return clock.make(p.year, p.month, p.day - day + 1, 0, 0, 0, 0).toISOString().slice(0, 10);
}

export function reportSummary(data: ReportData, filters: ReportFilters, now: Date = new Date(), clock: ReportClock = localClock) {
  const { agentId, source, txKind } = filters;
  const { start, end } = periodBounds(filters.period, filters.from, filters.to, now, clock);
  const inRange = (d: string) => {
    const t = new Date(d).getTime();
    return t >= start.getTime() && t <= end.getTime();
  };

  const properties = data.properties.filter(
    (p) => (agentId === "all" || p.assigned_to === agentId) && (txKind === "all" || p.transaction_kind === txKind),
  );
  const leads = data.leads.filter(
    (l) => (agentId === "all" || l.assigned_to === agentId) && (source === "all" || l.source === source),
  );
  const activities = data.activities.filter((a) => agentId === "all" || a.assigned_to === agentId);

  const propertiesInPeriod = properties.filter((p) => inRange(p.created_at));
  const leadsInPeriod = leads.filter((l) => inRange(l.created_at));
  const activitiesInPeriod = activities.filter((a) => inRange(a.starts_at));

  const byStatus = Object.entries(
    properties.reduce<Record<string, number>>((acc, p) => {
      acc[p.status] = (acc[p.status] ?? 0) + 1;
      return acc;
    }, {}),
  ).map(([k, v]) => ({ name: propertyStatusLabels[k] ?? k, value: v }));

  const bySource = Object.entries(
    leadsInPeriod.reduce<Record<string, number>>((acc, l) => {
      const key = l.source ?? "necunoscut";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {}),
  ).map(([k, v]) => ({ name: k, value: v }));

  const byStage = Object.entries(
    leadsInPeriod.reduce<Record<string, number>>((acc, l) => {
      acc[l.stage] = (acc[l.stage] ?? 0) + 1;
      return acc;
    }, {}),
  ).map(([k, v]) => ({ name: leadStageLabels[k] ?? k, leaduri: v }));

  const perAgent = data.profiles.map((p) => ({
    id: p.id,
    name: p.full_name?.split(" ")[0] ?? "Agent",
    proprietati: properties.filter((x) => x.assigned_to === p.id).length,
    leaduri: leads.filter((x) => x.assigned_to === p.id).length,
    activitati: activities.filter((x) => x.assigned_to === p.id).length,
    vizionari: activities.filter((x) => x.assigned_to === p.id && x.kind === "viewing").length,
    tranzactii: leads.filter((x) => x.assigned_to === p.id && x.stage === "won").length,
  }));

  const buckets = new Map<string, { week: string; apeluri: number; intalniri: number; vizionari: number; task: number }>();
  for (const a of activitiesInPeriod) {
    const k = weekKey(new Date(a.starts_at), clock);
    if (!buckets.has(k)) buckets.set(k, { week: k.slice(5), apeluri: 0, intalniri: 0, vizionari: 0, task: 0 });
    const b = buckets.get(k)!;
    if (a.kind === "call") b.apeluri += 1;
    else if (a.kind === "meeting") b.intalniri += 1;
    else if (a.kind === "viewing") b.vizionari += 1;
    else if (a.kind === "task") b.task += 1;
  }
  const activityByWeek = [...buckets.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, v]) => v);

  const won = leadsInPeriod.filter((l) => l.stage === "won").length;
  const lost = leadsInPeriod.filter((l) => l.stage === "lost").length;
  const qualified = leadsInPeriod.filter((l) =>
    ["qualified", "viewing", "offer", "negotiation", "transaction", "won"].includes(l.stage),
  ).length;
  const conversion = leadsInPeriod.length > 0 ? Math.round((won / leadsInPeriod.length) * 100) : 0;
  const sold = properties.filter((p) => p.status === "sold" && inRange(p.updated_at)).length;
  const rented = properties.filter((p) => p.status === "rented" && inRange(p.updated_at)).length;
  const expired = properties.filter((p) => p.status === "expired").length;
  const active = properties.filter((p) => p.status === "active").length;

  const sources = Array.from(new Set(data.leads.map((l) => l.source).filter(Boolean))) as string[];

  return {
    start, end, byStatus, bySource, byStage, perAgent, activityByWeek, won, lost, qualified, conversion, sold, rented, expired, active, sources,
    newProperties: propertiesInPeriod.length, newLeads: leadsInPeriod.length,
  };
}
