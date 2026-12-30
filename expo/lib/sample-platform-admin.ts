// Made-up agencies, users, tickets, portal requests and figures for the sample-data mode (`lovable-sample-data=2`):
// checks and screenshots without an account. Nothing here is real, nothing is sent anywhere, and an action changes only
// these lists.
import type {
  AgencyFilter,
  Page,
  PlatformAgency,
  PlatformAgencyAction,
  PlatformAgencyChange,
  PlatformAgencyRow,
  PlatformPortalDecision,
  PlatformPortalRow,
  PlatformStats,
  PlatformTicket,
  PlatformTicketReplied,
  PlatformTicketRow,
  PlatformTicketStatus,
  PlatformUserActive,
  PlatformUserRow,
  PortalFilter,
  TicketFilter,
} from "./platform-admin";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PAGE = 30;
const page = <T,>(rows: T[], offset: number, empty: Page<T>["empty"]): Page<T> => ({ rows: rows.slice(offset, offset + PAGE), next: offset + PAGE < rows.length ? offset + PAGE : null, empty });
const has = (text: string, search: string) => text.toLowerCase().includes(search.trim().toLowerCase());
const ask = (question: string, warning: string | null, confirm: string, busy: string) => ({ question, warning, confirm, busy });

/* Agenții */
type Kind = Exclude<AgencyFilter, "all">;
const STATE: Record<Kind, PlatformAgencyRow["state"]> = { active: { label: "Activă", tone: "good" }, trial: { label: "În probă", tone: "waiting" }, expired: { label: "Expirată", tone: "bad" }, blocked: { label: "Blocată", tone: "bad" } };
interface SampleAgency { id: string; name: string; place: string; kind: Kind; plan: string; validity: string; agents: number; listings: number }
const NAMES = ["Agenția Exemplu", "Sud Demo Imobiliare", "Vest Test Residence", "Est Model Estate", "Nord Proba Estate", "Casa Exemplu Imobiliare", "Atelier Test Homes", "Centru Probă Imobiliare", "Lac Demo Properties", "Parc Model Homes"];
const KINDS: Kind[] = ["active", "trial", "active", "expired", "blocked", "active", "trial", "active", "expired", "active"];
const PLANS = ["Pro", "Basic", "Unlimited", "Basic", "Solo", "Pro", "Basic", "Pro", "Basic", "Solo"];
const VALIDITY: Record<Kind, string> = { active: "Abonament până la 14 iun. 2027 · 167 zile rămase", trial: "Perioadă de probă până la 20 ian. 2027 · 22 zile rămase", expired: "Expirat la 12 dec. 2026", blocked: "Abonament până la 3 mar. 2027 · 64 zile rămase" };
let agencies: SampleAgency[] = Array.from({ length: 38 }, (_, i) => {
  const kind = KINDS[i % KINDS.length] ?? "active";
  return { id: id(1000 + i), name: i < NAMES.length ? (NAMES[i] ?? "") : `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length) + 1}`, place: ["București", "Cluj-Napoca", "Iași", "Timișoara", "Brașov"][i % 5] ?? "București", kind, plan: PLANS[i % PLANS.length] ?? "Basic", validity: VALIDITY[kind], agents: 1 + (i % 7), listings: 12 + i * 9 };
}).sort((a, b) => a.name.localeCompare(b.name, "ro"));

const agencyRow = (a: SampleAgency): PlatformAgencyRow => ({ id: a.id, name: a.name, place: a.place, state: STATE[a.kind], plan: a.plan, validity: a.validity });

export function samplePlatformAgencies(input: { search?: string; filter?: AgencyFilter; offset?: number }): Page<PlatformAgencyRow> {
  const filter = input.filter ?? "all";
  const rows = agencies.filter((a) => (filter === "all" || a.kind === filter) && (!input.search?.trim() || has(`${a.name} ${a.place}`, input.search)));
  return page(rows.map(agencyRow), input.offset ?? 0, { title: "Nicio agenție găsită", description: "Schimbă filtrul sau căutarea." });
}

function agencyDetail(a: SampleAgency): PlatformAgency {
  const named = `agenției „${a.name}”`;
  const plans = [["solo", "Solo", "un singur cont"], ["basic", "Basic", "până la 5 conturi"], ["pro", "Pro", "până la 10 conturi"], ["unlimited", "Unlimited", "conturi nelimitate"]] as const;
  const terms = [["trial_14d", "14 zile de probă"], ["trial_30d", "30 de zile de probă"], ["trial_90d", "Perioadă de probă (90 de zile)"], ["30d", "30 de zile"], ["12m", "12 luni"]] as const;
  const slug = a.name.split(" ")[0]?.toLowerCase() ?? "agentie";
  return {
    id: a.id,
    name: a.name,
    state: STATE[a.kind],
    marks: a.kind === "expired" ? ["Firmă inactivă (ANAF)"] : [],
    figures: [{ label: "Agenți activi", value: String(a.agents) }, { label: "Anunțuri", value: String(a.listings) }],
    contact: { name: "Ana Exemplu", phone: "0722000111", email: `contact@${slug}.example.com` },
    sections: [
      { title: "Abonament", lines: [{ label: "Plan", value: `${a.plan} · preț de probă + TVA` }, { label: "Perioadă", value: a.validity.split(" · ")[0] ?? a.validity }, ...(a.validity.includes(" · ") ? [{ label: "Valabilitate", value: a.validity.split(" · ")[1] ?? "" }] : []), { label: "Locuri folosite", value: `${a.agents} conturi active` }] },
      { title: "Date firmă", lines: [{ label: "Denumire legală", value: `${a.name.toUpperCase()} SRL` }, { label: "CIF", value: "RO12345678" }, { label: "Sediul social", value: `Str. Exemplului nr. 10, ${a.place}` }, { label: "Reg. Com.", value: "J40/100/2020" }, { label: "Reprezentant", value: "Ana Exemplu (Administrator)" }, { label: "Email", value: `contact@${slug}.example.com` }, { label: "Telefon", value: "0722000111" }, { label: "Înscrisă", value: "4 mar. 2026" }] },
    ],
    note: a.kind === "expired" ? "Agenția este oprită pentru că abonamentul a expirat. Prelungește abonamentul ca să o repornești." : null,
    plans: plans.map(([value, label, seats]) => ({
      value,
      label,
      detail: `${seats} · preț de probă`,
      current: label === a.plan,
      refusal: value === "solo" && label !== a.plan ? "Planul Solo are numai plată anuală. Schimbă întâi termenul." : null,
      ask: label === a.plan || value === "solo" ? null : ask(`Schimbi planul ${named} din ${a.plan} în ${label}?`, `Limita devine: ${seats}.`, "Schimbă planul", "Se schimbă…"),
    })),
    terms: terms.map(([value, label]) => ({ value, label, ask: ask(`Prelungești abonamentul ${named} cu termenul „${label}”?`, "Perioada începe azi și înlocuiește termenul de acum. Data de expirare o calculează platforma.", "Prelungește", "Se prelungește…") })),
    block: a.kind === "active" || a.kind === "trial" ? ask(`Blochezi agenția „${a.name}”?`, "Toți utilizatorii agenției pierd accesul în platformă până la deblocare.", "Blochează agenția", "Se blochează…") : null,
    unblock: a.kind === "blocked" ? ask(`Deblochezi agenția „${a.name}”?`, "Utilizatorii agenției primesc din nou acces în platformă.", "Deblochează agenția", "Se deblochează…") : null,
  };
}

const findAgency = (agencyId: string) => {
  const found = agencies.find((a) => a.id === agencyId);
  if (!found) throw new Error("Agenția nu a fost găsită.");
  return found;
};
export const samplePlatformAgency = (agencyId: string): PlatformAgency => agencyDetail(findAgency(agencyId));

export function samplePlatformAgencyChange(agencyId: string, change: PlatformAgencyAction): PlatformAgencyChange {
  const before = findAgency(agencyId);
  const same = (message: string): PlatformAgencyChange => ({ done: false, message: `${message} Nu s-a schimbat nimic acum.`, agency: agencyDetail(before) });
  let after = before;
  let message = "";
  if (change.action === "block") {
    if (before.kind === "blocked" || before.kind === "expired") return same(`Agenția „${before.name}” era deja oprită.`);
    after = { ...before, kind: "blocked", validity: VALIDITY.blocked };
    message = "Agenția a fost blocată.";
  } else if (change.action === "unblock") {
    if (before.kind !== "blocked") return same(`Agenția „${before.name}” nu era blocată.`);
    after = { ...before, kind: "active", validity: VALIDITY.active };
    message = "Agenția a fost deblocată.";
  } else if (change.action === "plan") {
    const label = { solo: "Solo", basic: "Basic", pro: "Pro", unlimited: "Unlimited" }[change.plan] ?? before.plan;
    if (label === before.plan) return same(`Agenția „${before.name}” are deja planul ${label}.`);
    after = { ...before, plan: label };
    message = "Planul agenției a fost salvat.";
  } else {
    const trial = change.term.startsWith("trial");
    after = { ...before, kind: trial ? "trial" : "active", validity: trial ? VALIDITY.trial : VALIDITY.active };
    message = "Termenul abonamentului a fost setat.";
  }
  agencies = agencies.map((a) => (a.id === agencyId ? after : a));
  return { done: true, message, agency: agencyDetail(after) };
}

/* Utilizatori */
const PEOPLE = ["Ana Exemplu", "Dan Probă", "Mara Test", "Paul Model", "Ioana Marin", "Vlad Stoica", "Carmen Dinu", "Radu Demo", "Elena Probă", "Mihai Test", "Sorin Admin"];
const userRow = (i: number, active: boolean): PlatformUserRow => {
  const name = i < PEOPLE.length ? (PEOPLE[i] ?? "") : `${PEOPLE[i % PEOPLE.length]} ${Math.floor(i / PEOPLE.length) + 1}`;
  const self = name === "Sorin Admin";
  const agency = self ? "Fără agenție" : (NAMES[i % NAMES.length] ?? "");
  const named = `contul „${name}” (${agency})`;
  return {
    id: id(self ? 900 : 2000 + i),
    name,
    email: `${name.split(" ")[0]?.toLowerCase()}${i}@example.com`,
    role: self ? "Superadmin" : i % 4 === 0 ? "Admin agenție" : "Agent",
    agency,
    lastSignIn: i % 6 === 5 ? "Nu a intrat niciodată" : `Ultima intrare: ${28 - (i % 20)} dec. 2026, ${String(8 + (i % 10)).padStart(2, "0")}:15`,
    state: active ? { label: "Activ", tone: "good" } : { label: "Inactiv", tone: "quiet" },
    toggle: self && active
      ? null
      : active
        ? { active: false, label: "Dezactivează", ask: ask(`Dezactivezi ${named}?`, "Utilizatorul nu mai poate intra în cont până la reactivare.", "Dezactivează contul", "Se dezactivează…") }
        : { active: true, label: "Reactivează", ask: ask(`Reactivezi ${named}?`, "Utilizatorul poate intra din nou în cont.", "Reactivează contul", "Se reactivează…") },
  };
};
const userActive = new Map<number, boolean>();
const USER_COUNT = 47;
const users = () => Array.from({ length: USER_COUNT }, (_, i) => userRow(i, userActive.get(i) ?? i % 9 !== 8));

export function samplePlatformUsers(input: { search?: string; offset?: number }): Page<PlatformUserRow> {
  const rows = users().filter((u) => !input.search?.trim() || has(`${u.name} ${u.email ?? ""} ${u.agency} ${u.role}`, input.search));
  return page(rows, input.offset ?? 0, { title: "Niciun utilizator găsit", description: "Schimbă textul căutat." });
}

export function samplePlatformUserActive(userId: string, active: boolean): PlatformUserActive {
  const index = users().findIndex((u) => u.id === userId);
  const before = users()[index];
  if (!before) throw new Error("Utilizatorul nu a fost găsit.");
  if ((before.state.tone === "good") === active) return { done: false, message: `Contul „${before.name}” era deja ${active ? "activ" : "dezactivat"}. Nu s-a schimbat nimic acum.`, user: before };
  userActive.set(index, active);
  return { done: true, message: active ? "Contul a fost reactivat." : "Contul a fost dezactivat.", user: userRow(index, active) };
}

/* Tichete */
const STATUS: Record<string, PlatformTicketRow["status"]> = { open: { label: "Deschis", tone: "primary" }, in_progress: { label: "În lucru", tone: "warning" }, resolved: { label: "Rezolvat", tone: "success" }, closed: { label: "Închis", tone: "neutral" } };
const STATUS_NAMES: [string, string][] = [["open", "Deschis"], ["in_progress", "În lucru"], ["resolved", "Rezolvat"], ["closed", "Închis"]];
interface SampleTicket { id: string; subject: string; category: string; status: string; agency: string; by: string; messages: PlatformTicket["messages"]; at: string }
const SUBJECTS = ["Nu pot publica un anunț pe portal", "Întrebare despre factură", "Import de anunțuri din alt CRM", "Parola nu se resetează", "Idee: export de rapoarte", "Pozele se încarcă greu"];
const CATEGORIES = ["Problemă tehnică", "Facturare și abonament", "Date, import și portaluri", "Cont și acces", "Cerere funcționalitate", "Problemă tehnică"];
let tickets: SampleTicket[] = Array.from({ length: 9 }, (_, i) => {
  const at = `2026-12-${String(28 - i).padStart(2, "0")}T0${(i % 8) + 1}:20:00.000Z`;
  const by = PEOPLE[i % 10] ?? "Ana Exemplu";
  return {
    id: id(3000 + i),
    subject: SUBJECTS[i % SUBJECTS.length] ?? "",
    category: CATEGORIES[i % CATEGORIES.length] ?? "",
    status: i < 4 ? "open" : i < 6 ? "in_progress" : i < 8 ? "resolved" : "closed",
    agency: NAMES[i % NAMES.length] ?? "",
    by,
    at,
    messages: [
      { id: id(3100 + i * 10), body: "Bună ziua, am o problemă și am nevoie de ajutor. Am atașat și o captură.", at, staff: false, sender: by, images: i === 0 ? ["https://example.com/captura-proba.jpg"] : [] },
      ...(i % 2 === 1 ? [{ id: id(3101 + i * 10), body: "Bună ziua! Verificăm și revenim în cel mai scurt timp.", at, staff: true, sender: "Suport Habitoo", images: [] }] : []),
    ],
  };
});

const ticketRow = (t: SampleTicket): PlatformTicketRow => ({ id: t.id, subject: t.subject, category: t.category, status: STATUS[t.status] ?? { label: "Deschis", tone: "primary" }, lastMessageAt: t.messages[t.messages.length - 1]?.at ?? t.at, staffReplied: t.messages[t.messages.length - 1]?.staff === true, openedBy: `Deschis de ${t.by}`, agency: t.agency, waiting: t.messages[t.messages.length - 1]?.staff !== true && (t.status === "open" || t.status === "in_progress") });
const ticketDetail = (t: SampleTicket): PlatformTicket => ({
  ...ticketRow(t),
  createdAt: t.at,
  canReply: t.status !== "closed",
  closedNote: t.status === "closed" ? "Tichetul este închis. Schimbă-i starea ca să poți răspunde." : null,
  messages: t.messages,
  replyMin: 2,
  replyMax: 5000,
  statuses: STATUS_NAMES.map(([value, label]) => ({ value, label, current: value === t.status, ask: value === t.status ? null : ask(`Treci tichetul „${t.subject}” (${t.agency}) în starea „${label}”?`, "Utilizatorul primește o notificare despre schimbare.", "Schimbă starea", "Se schimbă…") })),
});
const findTicket = (ticketId: string) => {
  const found = tickets.find((t) => t.id === ticketId);
  if (!found) throw new Error("Tichetul nu există sau nu îți este accesibil.");
  return found;
};

export function samplePlatformTickets(input: { filter?: TicketFilter; offset?: number }): Page<PlatformTicketRow> {
  const resolved = input.filter === "resolved";
  const rows = tickets.filter((t) => (t.status === "resolved" || t.status === "closed") === resolved).map(ticketRow);
  return page(rows, input.offset ?? 0, resolved ? { title: "Niciun tichet rezolvat", description: "Tichetele rezolvate și cele închise apar aici." } : { title: "Niciun tichet deschis", description: "Tichetele noi ale agențiilor apar aici, cu ultimul mesaj primul." });
}
export const samplePlatformTicket = (ticketId: string): PlatformTicket => ticketDetail(findTicket(ticketId));

export function samplePlatformTicketReply(ticketId: string, requestId: string, body: string): PlatformTicketReplied {
  const before = findTicket(ticketId);
  // The same key sent twice adds one message, as the CRM answers.
  if (before.messages.some((m) => m.id === requestId)) return { ticket: ticketDetail(before), message: "Răspuns trimis.", repeated: true };
  const after: SampleTicket = { ...before, status: before.status === "open" ? "in_progress" : before.status, messages: [...before.messages, { id: requestId, body: body.trim(), at: "2026-12-29T10:00:00.000Z", staff: true, sender: "Suport Habitoo", images: [] }] };
  tickets = tickets.map((t) => (t.id === ticketId ? after : t));
  return { ticket: ticketDetail(after), message: "Răspuns trimis.", repeated: false };
}

export function samplePlatformTicketStatus(ticketId: string, status: string): PlatformTicketStatus {
  const before = findTicket(ticketId);
  const label = STATUS[status]?.label ?? status;
  if (before.status === status) return { done: false, message: `Tichetul era deja „${label}”. Nu s-a schimbat nimic acum.`, ticket: ticketDetail(before) };
  const after = { ...before, status };
  tickets = tickets.map((t) => (t.id === ticketId ? after : t));
  return { done: true, message: `Tichetul este acum „${label}”.`, ticket: ticketDetail(after) };
}

/* Activări portaluri */
const portal = (n: number, agencyName: string, portalName: string, how: "direct" | "key" | "site", status: "pending" | "approved" | "rejected" = "pending"): PlatformPortalRow => {
  const named = `${portalName} pentru „${agencyName}”`;
  const pending = status === "pending";
  return {
    id: id(4000 + n),
    agencyName,
    portalName,
    requested: `Cerută de ${PEOPLE[n % 10]} pe ${27 - n} dec. 2026, 11:0${n}`,
    note: n === 1 ? "Avem deja cont la portal." : null,
    pending,
    state: pending ? { label: "În așteptare", tone: "waiting" } : status === "approved" ? { label: "Aprobată", tone: "good" } : { label: "Respinsă", tone: "bad" },
    resolved: pending ? null : status === "approved" ? "Aprobată pe 20 dec. 2026." : "Respinsă pe 18 dec. 2026. Motiv: Agenția nu are contract cu portalul.",
    approve: pending && how !== "site" ? ask(`Activezi ${named}?`, how === "key" ? "Portalul primește pe email cererea de cheie pentru această agenție. Cheia se introduce apoi pe site." : "Portalul devine activ pentru agenție imediat.", how === "key" ? "Aprobă cererea" : "Activează portalul", "Se aprobă…") : null,
    reject: pending ? { ...ask(`Respingi cererea de activare ${named}?`, null, "Respinge cererea", "Se respinge…"), reasonLabel: "Motivul respingerii (opțional)", reasonRequired: false, reasonMax: 500 } : null,
    site: pending && how === "site" ? { label: "Deschide activarea pe site", note: "Activarea acestui portal cere date de conectare, care se introduc numai pe site.", url: "https://example.com/superadmin/portals" } : null,
  };
};
let portals: PlatformPortalRow[] = [
  portal(1, "Agenția Exemplu", "Portal Exemplu Direct", "direct"),
  portal(2, "Sud Demo Imobiliare", "Portal Exemplu cu Cheie", "key"),
  portal(3, "Vest Test Residence", "Portal Exemplu cu Cont", "site"),
  portal(4, "Est Model Estate", "Portal Exemplu Direct", "direct", "approved"),
  portal(5, "Nord Proba Estate", "Portal Exemplu cu Cheie", "key", "rejected"),
];

export function samplePlatformPortals(input: { filter?: PortalFilter; offset?: number }): Page<PlatformPortalRow> {
  const all = input.filter === "all";
  return page(portals.filter((r) => all || r.pending), input.offset ?? 0, all ? { title: "Nicio cerere de activare", description: "Nicio agenție nu a cerut încă activarea unui portal." } : { title: "Nicio cerere în așteptare", description: "Cererile de activare trimise de agenții apar aici." });
}

export function samplePlatformPortalDecide(requestId: string, decision: "approve" | "reject", reason: string): PlatformPortalDecision {
  const before = portals.find((r) => r.id === requestId);
  if (!before) throw new Error("Cererea nu a fost găsită.");
  if (!before.pending) return { done: false, message: `Cererea a fost deja ${before.state.tone === "good" ? "aprobată" : "respinsă"}. Nu s-a schimbat nimic acum.`, request: before };
  const approved = decision === "approve";
  const after: PlatformPortalRow = { ...before, pending: false, state: approved ? { label: "Aprobată", tone: "good" } : { label: "Respinsă", tone: "bad" }, resolved: approved ? "Aprobată pe 29 dec. 2026." : `Respinsă pe 29 dec. 2026.${reason.trim() ? ` Motiv: ${reason.trim()}` : ""}`, approve: null, reject: null, site: null };
  portals = portals.map((r) => (r.id === requestId ? after : r));
  return { done: true, message: approved ? "Portalul a fost activat pentru agenție." : "Cererea a fost respinsă.", request: after };
}

/* Statistici */
export const samplePlatformStats = (): PlatformStats => ({
  sections: [
    { title: "Stare agenții", figures: [{ label: "Active", value: "24", hint: null }, { label: "În probă", value: "8", hint: null }, { label: "Expiră curând / în grație", value: "2", hint: null }, { label: "Suspendate sau expirate", value: "6", hint: null }] },
    { title: "Ultimele 7 zile", figures: [{ label: "Agenții active", value: "19", hint: "14 plătite · 5 în probă" }, { label: "Utilizatori activi", value: "41 din 96", hint: "autentificați în ultimele 7 zile" }, { label: "Proprietăți noi", value: "212", hint: "+18 față de săpt. trecută" }] },
    { title: "De rezolvat", figures: [{ label: "Cereri de înscriere", value: "3", hint: null }, { label: "Cereri de abonament", value: "2", hint: null }, { label: "Activări portal", value: "3", hint: null }, { label: "Tichete de suport", value: "6", hint: null }, { label: "Conexiuni de portal", value: "–", hint: null }] },
  ],
  partial: "O parte din cifre nu a putut fi citită. Trage în jos ca să reîncerci.",
});
