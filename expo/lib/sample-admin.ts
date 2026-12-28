// Made-up team, agency settings and tickets for the sample-data mode (store screenshots and checks without an account).
// Nothing here is real: names, emails and numbers are invented, and nothing is sent anywhere.
import type { AgencySettings, Team, TeamMemberDetail, Ticket, Tickets } from "./admin";
import type { CreateMobileTicketInput, InviteMobileAgentInput, SaveMobileAgencySettingsInput } from "./api.gen";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const WEB_NOTE = "Rolul și permisiunile, editarea profilului, mutarea anunțurilor și eliminarea din agenție se fac pe site.";

type Member = Team["members"][number];
const badges = (roles: string[], active: boolean, invited: boolean, noPhone: boolean) => [
  ...roles.map((label) => ({ label, tone: "primary" })),
  { label: active ? "Activ" : "Inactiv", tone: active ? "success" : "neutral" },
  ...(invited ? [{ label: "Invitație trimisă", tone: "warning" }] : []),
  ...(noPhone ? [{ label: "Fără telefon — nu poate publica", tone: "warning" }] : []),
];
const member = (n: number, name: string, roles: string[], extra: { active?: boolean; invited?: boolean; phone?: string | null; self?: boolean; subtitle?: string } = {}): Member => {
  const active = extra.active !== false;
  const invited = extra.invited === true;
  const phone = extra.phone === undefined ? `07220001${String(n).padStart(2, "0")}` : extra.phone;
  return {
    id: id(n),
    name,
    subtitle: extra.subtitle ?? roles.join(" · "),
    email: `${name.split(" ")[0]?.toLowerCase() ?? "agent"}@example.com`,
    phone,
    active,
    self: extra.self === true,
    badges: badges(roles, active, invited, phone === null),
    filters: ["all", active ? "active" : "inactive", ...(invited ? ["invited"] : []), ...(phone === null ? ["nophone"] : [])],
  };
};

let members: Member[] = [
  member(1, "Ana Exemplu", ["Admin agenție", "Agent"], { self: true, subtitle: "Manager agenție" }),
  member(2, "Bogdan Probă", ["Agent"]),
  member(3, "Corina Născocită", ["Agent"], { invited: true }),
  member(4, "Dan Inventat", ["Agent"], { phone: null }),
  member(5, "Elena Fictivă", ["Agent"], { active: false }),
];
const invitedKeys = new Set<string>();

export function sampleTeam(): Team {
  const used = members.filter((m) => m.active).length;
  return {
    planLine: "Plan Pro",
    seatsLine: `${used} din 10 locuri`,
    seatsBadge: { label: `${10 - used} locuri libere`, tone: "success" },
    seatShare: used / 10,
    stats: [
      { label: "Invitații în așteptare", value: String(members.filter((m) => m.filters.includes("invited")).length), tone: "neutral" },
      { label: "Fără telefon valid", value: String(members.filter((m) => m.filters.includes("nophone")).length), tone: "warning" },
    ],
    canInvite: true,
    upgradeHint: null,
    inviteNote: "Agentul primește un email de invitație pentru a-și seta parola și intră direct în agenția ta.",
    filters: [
      { key: "all", label: "Toți" },
      { key: "active", label: "Activi" },
      { key: "inactive", label: "Inactivi" },
      { key: "invited", label: "Invitații" },
      { key: "nophone", label: "Fără telefon" },
    ].map((f) => ({ ...f, count: members.filter((m) => m.filters.includes(f.key)).length })),
    members,
    empty: "Niciun membru în agenție",
    emptyFilter: "Niciun agent nu corespunde filtrului.",
    webNote: WEB_NOTE,
  };
}

export function sampleTeamMember(memberId: string): TeamMemberDetail {
  const m = members.find((one) => one.id === memberId) ?? members[0]!;
  return {
    ...m,
    since: "2026-03-12T08:00:00.000Z",
    numbers: [
      { label: "Anunțuri în lucru", value: m.self ? "12" : "7" },
      { label: "Vândute / închiriate", value: "3" },
      { label: "Total portofoliu", value: m.self ? "18" : "11" },
    ],
    action: m.self
      ? null
      : m.active
        ? { activate: false, label: "Dezactivează", question: `Dezactivezi contul lui ${m.name}?`, warning: "Contul rămâne în agenție și poate fi reactivat oricând.", confirm: "Dezactivează agentul", busy: "Se dezactivează…" }
        : { activate: true, label: "Reactivează", question: `Reactivezi contul lui ${m.name}?`, warning: "Agentul ocupă din nou un loc din planul agenției.", confirm: "Reactivează agentul", busy: "Se reactivează…" },
    actionNote: m.self ? "Nu îți poți dezactiva propriul cont." : null,
    webNote: WEB_NOTE,
  };
}

export function sampleTeamSetActive(memberId: string, active: boolean): { member: TeamMemberDetail; message: string } {
  members = members.map((m) => (m.id === memberId ? { ...m, active, badges: m.badges.map((b) => (b.label === "Activ" || b.label === "Inactiv" ? { label: active ? "Activ" : "Inactiv", tone: active ? "success" : "neutral" } : b)), filters: m.filters.map((f) => (f === "active" || f === "inactive" ? (active ? "active" : "inactive") : f)) } : m));
  return { member: sampleTeamMember(memberId), message: "Statusul agentului a fost actualizat." };
}

export function sampleTeamInvite(input: InviteMobileAgentInput): { message: string; repeated: boolean } {
  if (invitedKeys.has(input.requestId)) return { message: "Invitația a fost trimisă prin email.", repeated: true };
  invitedKeys.add(input.requestId);
  members = [...members, { ...member(10 + members.length, input.name, ["Agent"], { invited: true, phone: input.phone }), email: input.email }];
  return { message: "Invitația a fost trimisă prin email.", repeated: false };
}

let values: Record<string, string> = {
  name: "Agenția Exemplu",
  legalRepresentative: "Ana Exemplu",
  legalRepresentativeTitle: "Administrator",
  phone: "0256 123 456",
  email: "birou@example.com",
  city: "Timișoara",
  postalCode: "300001",
  publicDescription: "Agenție de probă, cu date inventate.",
};
let series: Record<string, { series: string; nextNumber: number }> = { commission: { series: "CM", nextNumber: 42 }, viewing: { series: "VZ", nextNumber: 118 }, exclusive_representation: { series: "", nextNumber: 1 } };
let logo: string | null = null;
const field = (key: string, label: string, extra: { keyboard?: string; multiline?: boolean; placeholder?: string } = {}) => ({ key, label, value: values[key] ?? "", keyboard: extra.keyboard ?? "default", multiline: extra.multiline === true, placeholder: extra.placeholder ?? null });
const SERIES_LABELS: Record<string, string> = { commission: "Comision", viewing: "Vizionare", exclusive_representation: "Reprezentare exclusivă" };

export function sampleAgencySettings(): AgencySettings {
  return {
    canEdit: true,
    readOnlyNote: null,
    groups: [
      { title: "Date firmă", description: "Datele oficiale ale firmei și reprezentantul legal.", lines: [{ label: "CUI", value: "RO00000000" }], fields: [field("name", "Numele agenției"), field("legalRepresentative", "Reprezentant legal"), field("legalRepresentativeTitle", "Funcția reprezentantului")] },
      { title: "Contact și adresă", description: "Folosite pe portaluri și în documentele agenției.", lines: [], fields: [field("phone", "Telefon *", { keyboard: "phone" }), field("email", "Email *", { keyboard: "email" }), field("city", "Oraș *"), field("postalCode", "Cod poștal *", { keyboard: "number", placeholder: "ex. 300001" })] },
      { title: "Informații publice", description: "Apare pe pagina publică a agenției.", lines: [], fields: [field("publicDescription", "Descriere publică (opțional)", { multiline: true })] },
    ],
    logo: { url: logo, note: "Sigla apare pe materialele trimise clienților. Se salvează împreună cu restul datelor." },
    seriesTitle: "Numerotare contracte",
    series: Object.entries(series).map(([kind, row]) => ({ kind, label: SERIES_LABELS[kind] ?? kind, series: row.series, nextNumber: row.nextNumber, next: `Următorul contract: ${row.series ? `seria ${row.series} ` : ""}nr. ${row.nextNumber}` })),
    plan: { label: "Plan curent", value: "Pro · 10 agenți", note: "Planul nu poate fi schimbat din aplicație." },
    webNote: "Integrările, cheile, conectarea portalurilor, colaborarea și comisioanele implicite, brandingul, abonamentul, plățile și ștergerea contului se fac pe site.",
  };
}

export function sampleAgencySettingsSave(input: Omit<SaveMobileAgencySettingsInput, "logoPath">, logoUri: string | null): { settings: AgencySettings; message: string } {
  values = { ...values, ...(input.values as Record<string, string> | undefined) };
  for (const row of input.series ?? []) series = { ...series, [row.kind]: { series: row.series, nextNumber: row.nextNumber } };
  if (logoUri) logo = logoUri;
  return { settings: sampleAgencySettings(), message: "Datele agenției au fost salvate." };
}

type Stored = Ticket;
const limits = { subjectMin: 4, subjectMax: 160, bodyMin: 10, bodyMax: 5000, replyMin: 2, images: 4, imageBytes: 5 * 1024 * 1024, imageNote: "Cel mult 4 imagini, fiecare de cel mult 5 MB." };
const CATEGORIES = [
  { value: "technical", label: "Problemă tehnică" },
  { value: "billing", label: "Facturare și abonament" },
  { value: "feature_request", label: "Cerere funcționalitate" },
  { value: "data_import", label: "Date, import și portaluri" },
  { value: "account_access", label: "Cont și acces" },
  { value: "other", label: "Altele" },
];
let tickets: Stored[] = [
  {
    id: id(701), subject: "Nu pot încărca fotografii la o proprietate", category: "Problemă tehnică", status: { label: "În lucru", tone: "warning" }, lastMessageAt: "2026-12-27T15:20:00.000Z", staffReplied: true, openedBy: "Deschis de Ana Exemplu",
    createdAt: "2026-12-27T09:10:00.000Z", canReply: true, closedNote: null, limits,
    messages: [
      { id: id(711), body: "Când aleg mai mult de zece poze, încărcarea se oprește la jumătate.", at: "2026-12-27T09:10:00.000Z", staff: false, sender: "Ana Exemplu", images: [] },
      { id: id(712), body: "Mulțumim pentru semnalare. Am găsit cauza și lucrăm la ea; până atunci, încarcă pozele în grupuri de câte cinci.", at: "2026-12-27T15:20:00.000Z", staff: true, sender: "Suport Habitoo", images: [] },
    ],
  },
  {
    id: id(702), subject: "Întrebare despre abonamentul anual", category: "Facturare și abonament", status: { label: "Închis", tone: "neutral" }, lastMessageAt: "2026-12-10T11:00:00.000Z", staffReplied: true, openedBy: "Deschis de Bogdan Probă",
    createdAt: "2026-12-09T10:00:00.000Z", canReply: false, closedNote: "Tichetul este închis. Deschide un tichet nou dacă mai ai nevoie de ajutor.", limits,
    messages: [
      { id: id(721), body: "Cum trec de la plata lunară la cea anuală?", at: "2026-12-09T10:00:00.000Z", staff: false, sender: "Bogdan Probă", images: [] },
      { id: id(722), body: "Trimite o cerere din pagina de abonament de pe site și o activăm noi.", at: "2026-12-10T11:00:00.000Z", staff: true, sender: "Suport Habitoo", images: [] },
    ],
  },
];

export function sampleTickets(): Tickets {
  return {
    description: "Conversațiile cu echipa de suport Habitoo.",
    tickets: tickets.map((t) => ({ id: t.id, subject: t.subject, category: t.category, status: t.status, lastMessageAt: t.lastMessageAt, staffReplied: t.staffReplied, openedBy: t.openedBy })),
    categories: CATEGORIES,
    limits,
    empty: { title: "Nu ai tichete deschise", description: "Ai o problemă, o întrebare sau o idee? Deschide un tichet și echipa Habitoo îți răspunde direct în aplicație." },
  };
}

export function sampleTicket(ticketId: string): Ticket {
  return tickets.find((t) => t.id === ticketId) ?? tickets[0]!;
}

export function sampleTicketCreate(input: CreateMobileTicketInput, imageUris: string[]): { id: string; message: string; repeated: boolean } {
  const message = "Tichetul a fost trimis. Îți răspundem în „Tichetele mele”.";
  if (tickets.some((t) => t.id === input.requestId)) return { id: input.requestId, message, repeated: true };
  const now = new Date().toISOString();
  tickets = [
    { id: input.requestId, subject: input.subject, category: CATEGORIES.find((c) => c.value === input.category)?.label ?? "Altele", status: { label: "Deschis", tone: "primary" }, lastMessageAt: now, staffReplied: false, openedBy: "Deschis de Ana Exemplu", createdAt: now, canReply: true, closedNote: null, limits, messages: [{ id: input.requestId, body: input.body, at: now, staff: false, sender: "Ana Exemplu", images: imageUris }] },
    ...tickets,
  ];
  return { id: input.requestId, message, repeated: false };
}

export function sampleTicketReply(ticketId: string, requestId: string, body: string, imageUris: string[]): { ticket: Ticket; message: string; repeated: boolean } {
  const ticket = sampleTicket(ticketId);
  if (ticket.messages.some((m) => m.id === requestId)) return { ticket, message: "Mesaj trimis.", repeated: true };
  const now = new Date().toISOString();
  const next: Ticket = { ...ticket, lastMessageAt: now, staffReplied: false, messages: [...ticket.messages, { id: requestId, body, at: now, staff: false, sender: "Ana Exemplu", images: imageUris }] };
  tickets = tickets.map((t) => (t.id === ticketId ? next : t));
  return { ticket: next, message: "Mesaj trimis.", repeated: false };
}
