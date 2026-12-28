/** Progresul obiectivelor lunare, calculat din datele CRM. Folosit de pagina Obiective și de ecranul de start. */
export type GoalLike = { metric: string; period: string; user_id: string | null; target: number | string };
export type GoalData = {
  properties: { created_at: string; assigned_to: string | null }[];
  leads: { created_at: string; assigned_to: string | null; stage: string | null; value: number | string | null }[];
  activities: { starts_at: string; assigned_to: string | null; kind: string | null }[];
};

export function currentPeriod(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function periodRange(period: string) {
  const [y, m] = period.split("-").map(Number);
  return { start: new Date(y, (m ?? 1) - 1, 1), end: new Date(y, m ?? 1, 1) };
}

/** `range` înlocuiește luna socotită pe ceasul local; îl dă serverul, care lucrează pe ora României. */
export function goalRealized(goal: GoalLike, data: GoalData, range?: { start: Date; end: Date }): number {
  const { start, end } = range ?? periodRange(goal.period);
  const inRange = (d: string) => {
    const t = new Date(d).getTime();
    return t >= start.getTime() && t < end.getTime();
  };
  const mine = (assigned: string | null) => !goal.user_id || assigned === goal.user_id;
  const won = () => data.leads.filter((l) => l.stage === "won" && inRange(l.created_at) && mine(l.assigned_to));
  switch (goal.metric) {
    case "new_properties":
      return data.properties.filter((p) => inRange(p.created_at) && mine(p.assigned_to)).length;
    case "leads":
      return data.leads.filter((l) => inRange(l.created_at) && mine(l.assigned_to)).length;
    case "viewings":
      return data.activities.filter((a) => a.kind === "viewing" && inRange(a.starts_at) && mine(a.assigned_to)).length;
    case "transactions":
      return won().length;
    case "commission":
      return won().reduce((s, l) => s + Number(l.value ?? 0), 0);
    default:
      return 0;
  }
}

export function goalPercent(realized: number, target: number) {
  return target > 0 ? Math.min(100, Math.round((realized / target) * 100)) : 0;
}

export const goalTone = (pct: number) => (pct >= 100 ? "success" : pct >= 50 ? "primary" : ("warning" as const));

/** Ce arată pagina Obiective: obiectivele pe care le vede cel care cere, progresul lor și sumarul, grupate pe luni. */
export function goalsBoard<T extends GoalLike>(
  all: T[],
  data: GoalData,
  viewer: { userId: string | undefined; isAdmin: boolean },
  rangeOf?: (period: string) => { start: Date; end: Date },
) {
  const goals = viewer.isAdmin ? all : all.filter((g) => g.user_id === viewer.userId || !g.user_id);
  const computed = goals.map((g) => {
    const realized = goalRealized(g, data, rangeOf?.(g.period));
    const target = Number(g.target);
    const pct = target > 0 ? Math.min(100, Math.round((realized / target) * 100)) : 0;
    return { goal: g, realized, target, pct };
  });
  const map = new Map<string, typeof computed>();
  for (const row of computed) {
    const list = map.get(row.goal.period) ?? [];
    list.push(row);
    map.set(row.goal.period, list);
  }
  const byPeriod = Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const done = computed.filter((c) => c.pct >= 100).length;
  const risk = computed.filter((c) => c.pct < 50).length;
  const average = computed.length > 0 ? Math.round(computed.reduce((s, c) => s + c.pct, 0) / computed.length) : 0;
  return { computed, byPeriod, done, risk, average };
}
