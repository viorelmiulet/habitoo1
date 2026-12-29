/** Etapa afișată implicit pe telefon: prima coloană care are lead-uri. */
export function defaultMobileStage<S extends string>(
  columns: readonly S[],
  leads: readonly { stage: S }[],
): S | null {
  return columns.find((s) => leads.some((l) => l.stage === s)) ?? columns[0] ?? null;
}

/** Etapa aleasă pe telefon rămâne cât timp e o coloană validă; altfel revine la implicit. */
export function resolveMobileStage<S extends string>(
  chosen: S | null,
  columns: readonly S[],
  leads: readonly { stage: S }[],
): S | null {
  if (chosen && columns.includes(chosen)) return chosen;
  return defaultMobileStage(columns, leads);
}

/** Aceeași decizie pentru tragere și pentru selectorul din panou. */
export function stageChangeAction(from: string, to: string): "none" | "ask-lost-reason" | "move" {
  if (from === to) return "none";
  return to === "lost" ? "ask-lost-reason" : "move";
}

/** O singură etapă filtrată → tabel pe toată lățimea; altfel kanbanul. */
export function pipelineLayout(stageParam: string): "table" | "board" {
  return stageParam ? "table" : "board";
}

export type LeadFilterRow = {
  name: string;
  phone: string | null;
  email: string | null;
  assigned_to: string | null;
  source: string | null;
  campaign: string | null;
};
/** `ownView`: doar lead-urile utilizatorului și cele neasignate (LV1). */
export type LeadFilters = { ownView: boolean; userId: string | null | undefined; agent: string; source: string; campaign: string; q: string };

/** Filtrele păstrate ale paginii Lead-uri; „doar ale mele” nu se mai ține minte (LV1). */
export const LEAD_LIST_DEFAULTS = { stage: "", q: "", agent: "all", source: "all", campaign: "all", sort: "date" };

/**
 * LV1 — un lead este „al meu” dacă îmi e asignat sau nu e asignat nimănui
 * (cele neasignate rămân vizibile adminului, ca să nu se piardă).
 */
export function leadVisibleInOwnView(lead: { assigned_to: string | null }, userId: string | null | undefined): boolean {
  return lead.assigned_to === null || (Boolean(userId) && lead.assigned_to === userId);
}

/**
 * LV1 — ce se aplică pe pagina Lead-uri: adminul cu „Lead-urile agenției” oprit vede doar
 * lead-urile proprii; filtrul „Agent” există doar cu comutatorul pornit, deci o valoare
 * salvată nu filtrează pe ascuns. Agentului îi arată RLS oricum doar lead-urile lui.
 */
export function leadViewScope(view: { canToggle: boolean; showAgency: boolean }, agent: string): { ownView: boolean; showAgentFilter: boolean; agent: string } {
  const showAgentFilter = view.canToggle && view.showAgency;
  return { ownView: view.canToggle && !view.showAgency, showAgentFilter, agent: showAgentFilter ? agent : "all" };
}

/** Lead-ul deschis din link (`?lead=<id>`): se caută în tot ce poate citi utilizatorul, nu doar în vizualizarea curentă. */
export function leadForDetail<L extends { id: string }>(leads: readonly L[], leadId: string | null | undefined): L | null {
  return leadId ? (leads.find((l) => l.id === leadId) ?? null) : null;
}

/** Filtrele de sus ale pipeline-ului; aceeași regulă pentru kanban și tabel. */
export function leadMatchesFilters(lead: LeadFilterRow, f: LeadFilters): boolean {
  if (f.ownView && !leadVisibleInOwnView(lead, f.userId)) return false;
  if (f.agent !== "all" && lead.assigned_to !== f.agent) return false;
  if (f.source !== "all" && lead.source !== f.source) return false;
  if (f.campaign !== "all" && lead.campaign !== f.campaign) return false;
  if (f.q.trim()) {
    const q = f.q.toLowerCase();
    if (
      !lead.name.toLowerCase().includes(q) &&
      !(lead.phone ?? "").toLowerCase().includes(q) &&
      !(lead.email ?? "").toLowerCase().includes(q)
    )
      return false;
  }
  return true;
}

export const LEAD_SORTS = ["date", "date_asc", "score", "score_asc", "name", "name_desc"] as const;
export type LeadSort = (typeof LEAD_SORTS)[number];
export type LeadSortColumn = "date" | "score" | "name";
export const LEAD_SORT_LABELS: Record<LeadSort, string> = {
  date: "Cele mai noi",
  date_asc: "Cele mai vechi",
  score: "Scor AI mare",
  score_asc: "Scor AI mic",
  name: "Nume A–Z",
  name_desc: "Nume Z–A",
};

export function parseLeadSort(value: string | null | undefined): LeadSort {
  return (LEAD_SORTS as readonly string[]).includes(value ?? "") ? (value as LeadSort) : "date";
}

export function leadSortColumn(sort: LeadSort): LeadSortColumn {
  return sort.startsWith("score") ? "score" : sort.startsWith("name") ? "name" : "date";
}

const FIRST_DIRECTION: Record<LeadSortColumn, LeadSort> = { date: "date", score: "score", name: "name" };
const OTHER_DIRECTION: Record<LeadSort, LeadSort> = {
  date: "date_asc",
  date_asc: "date",
  score: "score_asc",
  score_asc: "score",
  name: "name_desc",
  name_desc: "name",
};

/** Click pe antet: prima apăsare alege coloana, a doua inversează direcția. */
export function nextLeadSort(current: LeadSort, column: LeadSortColumn): LeadSort {
  return leadSortColumn(current) === column ? OTHER_DIRECTION[current] : FIRST_DIRECTION[column];
}

/** Data afișată și sortată: ultima interacțiune, altfel momentul primirii. */
export function leadDateOf(lead: { last_interaction_at: string | null; created_at: string | null }): string | null {
  return lead.last_interaction_at ?? lead.created_at;
}

type SortableLead = { id: string; name: string; last_interaction_at: string | null; created_at: string | null };

/** Sortare stabilă; lead-urile fără scor AI rămân la final în ambele direcții. */
export function sortLeads<L extends SortableLead>(
  leads: readonly L[],
  sort: LeadSort,
  scoreOf: (lead: L) => number | null | undefined,
): L[] {
  const time = (l: L) => {
    const d = leadDateOf(l);
    const t = d ? new Date(d).getTime() : NaN;
    return Number.isFinite(t) ? t : null;
  };
  const byDateDesc = (a: L, b: L) => (time(b) ?? -Infinity) - (time(a) ?? -Infinity);
  const nullable = (x: number | null, y: number | null, dir: 1 | -1) => {
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * dir;
  };
  const column = leadSortColumn(sort);
  const ascending = sort === "date_asc" || sort === "score_asc" || sort === "name";
  const dir = ascending ? 1 : -1;
  return leads
    .map((lead, index) => ({ lead, index }))
    .sort((a, b) => {
      let r = 0;
      if (column === "date") r = nullable(time(a.lead), time(b.lead), dir);
      else if (column === "score") r = nullable(scoreOf(a.lead) ?? null, scoreOf(b.lead) ?? null, dir) || byDateDesc(a.lead, b.lead);
      else r = a.lead.name.localeCompare(b.lead.name, "ro", { sensitivity: "base" }) * dir || byDateDesc(a.lead, b.lead);
      return r || a.index - b.index;
    })
    .map((x) => x.lead);
}

export type LeadAiSummary = { request_created: boolean; proposed: number; draft: string | null };

/** Stările AI ale unui lead, cu aceleași texte ca insignele de pe card. */
export function leadAiStates(info: LeadAiSummary | null | undefined): { label: string; tone: "info" | "success" }[] {
  if (!info) return [];
  const states: { label: string; tone: "info" | "success" }[] = [];
  if (info.request_created || info.proposed) states.push({ label: "AI: cerere extrasă", tone: "info" });
  if (info.draft) states.push({ label: "AI: răspuns pregătit", tone: "success" });
  return states;
}

/** LH1 — predarea unui lead către un coleg. */
export type LeadAgentOption = { id: string; full_name: string; is_active?: boolean | null };

/**
 * Lista „Agent” din formular: doar colegii activi; „Neasignat” doar pentru admin.
 * `value` este ce arată lista: agentul fără alegere se vede pe sine, fiindcă lead-ul îi rămâne lui.
 */
export function leadAgentChoices<A extends LeadAgentOption>(
  agents: readonly A[],
  opts: { isAdmin: boolean; userId: string | null | undefined; assignedTo: string },
): { options: A[]; allowUnassigned: boolean; value: string } {
  return {
    options: agents.filter((a) => a.is_active !== false),
    allowUnassigned: opts.isAdmin,
    value: opts.assignedTo || (opts.isAdmin ? "none" : (opts.userId ?? "")),
  };
}

/**
 * Colegul către care se predă lead-ul, sau null când salvarea e una obișnuită.
 * Doar agentul (non-admin) care editează un lead și alege pe altcineva predă prin `handoff_lead`;
 * adminul schimbă agentul direct, ca până acum.
 */
export function leadHandoffTarget(input: { editing: boolean; isAdmin: boolean; userId: string | null | undefined; assignedTo: string }): string | null {
  if (!input.editing || input.isAdmin || !input.userId) return null;
  return input.assignedTo && input.assignedTo !== input.userId ? input.assignedTo : null;
}

export const leadHandoffConfirmText = (name: string) => `Predai lead-ul către ${name}? După predare nu îl vei mai vedea.`;
export const leadHandoffDoneText = (name: string) => `Lead predat către ${name}.`;

/** Culoarea fiecărei etape pe tablă: cele patru din model, restul din aceeași paletă. */
export const LEAD_STAGE_COLORS: Record<string, string> = {
  new: "#ff9a62",
  contacted: "#6fc2ff",
  qualified: "#a78bfa",
  viewing: "#c3d65c",
  offer: "#4fd1a5",
  negotiation: "#ffc94d",
  transaction: "#7db9d8",
  won: "#74dd6b",
  lost: "#9fb4c8",
};
export const leadStageColor = (stage: string) => LEAD_STAGE_COLORS[stage] ?? "#9fb4c8";

/** Ce caută clientul, pe card: proprietatea despre care a întrebat, altfel primul rând din notițe. */
export function leadWish(lead: { property_id: string | null; notes?: string | null }, propertyTitle: (id: string) => string | undefined): string | null {
  if (lead.property_id) return propertyTitle(lead.property_id) ?? "Proprietate";
  const line = (lead.notes ?? "").split("\n").map((x) => x.trim()).find(Boolean);
  return line ? (line.length > 90 ? `${line.slice(0, 89).trimEnd()}…` : line) : null;
}
