// Agenți, Setări agenție și Tichete pentru aplicația de telefon: tot ce vede agentul (rânduri, etichete, întrebări, note)
// se scrie aici, din regulile paginilor de pe site. Fără server: se poate testa cu date fictive.
import { agencyIdentityForm, type AgencyIdentityForm } from "@/lib/agency-settings";
import { memberPermissions, TEAM_FILTERS, type TeamMember, type TeamOverview } from "@/lib/agency-team";
import { NUMBERED_CONTRACT_KINDS, printedContractNumber, type NumberedContractKind } from "@/lib/contracts/numbering";
import { roleLabels } from "@/lib/labels";
import { PLAN_LABELS, normalizePlan, planAgentLimitLabel, teamSeatsLine } from "@/lib/plans";
import {
  SUPPORT_CATEGORIES,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_IMAGE_MAX_BYTES,
  SUPPORT_IMAGES_MAX,
  SUPPORT_LIMITS,
  SUPPORT_STATUS_LABELS,
  type SupportStatus,
  type SupportTicketDetail,
  type SupportTicketRow,
} from "@/lib/support";
import { normalizeRoMobile } from "@/lib/user-profile";
import { companyIdLines } from "@/lib/company-vat";
import { shownSeat } from "@/lib/contracts/printed";

/* ---------------------------------- Agenți ---------------------------------- */

export const MOBILE_TEAM_ADMIN_ONLY = "Doar administratorul agenției poate gestiona agenții.";
export const MOBILE_TEAM_WEB_NOTE = "Rolul și permisiunile, editarea profilului, mutarea anunțurilor și eliminarea din agenție se fac pe site.";
export const MOBILE_TEAM_INVITE_NOTE = "Agentul primește un email de invitație pentru a-și seta parola și intră direct în agenția ta.";
export const MOBILE_TEAM_INVITED = "Invitația a fost trimisă prin email.";
export const MOBILE_TEAM_STATUS_SAVED = "Statusul agentului a fost actualizat.";
export const MOBILE_TEAM_MEMBER_GONE = "Agentul nu a fost găsit în agenția ta.";
export const MOBILE_TEAM_NO_TOGGLE = "Acest cont nu poate fi dezactivat din această pagină.";

type Badge = { label: string; tone: string };

function memberBadges(m: TeamMember): Badge[] {
  return [
    ...m.roles.map((r) => ({ label: roleLabels[r] ?? r, tone: "primary" })),
    { label: m.is_active ? "Activ" : "Inactiv", tone: m.is_active ? "success" : "neutral" },
    ...(m.invited ? [{ label: "Invitație trimisă", tone: "warning" }] : []),
    ...(normalizeRoMobile(m.phone) === null ? [{ label: "Fără telefon — nu poate publica", tone: "warning" }] : []),
  ];
}

function toMember(m: TeamMember, me: string) {
  return {
    id: m.id,
    name: m.full_name,
    subtitle: m.job_title || m.roles.map((r) => roleLabels[r] ?? r).join(" · "),
    email: m.email,
    phone: m.phone,
    active: m.is_active,
    self: m.id === me,
    badges: memberBadges(m),
    filters: TEAM_FILTERS.filter((f) => f.match(m)).map((f) => f.key as string),
  };
}

/** Lista „Agenți”, cu aceleași numere și filtre ca pagina de pe site. */
export function toMobileTeam(o: TeamOverview, me: string) {
  const limitReached = !o.canInvite;
  return {
    planLine: `Plan ${o.planLabel}`,
    seatsLine: teamSeatsLine(o.plan, o.seatsUsed, o.seatLimit),
    seatsBadge: {
      label: limitReached ? "Limită atinsă" : o.seatLimit === null ? "Locuri nelimitate" : `${Math.max(0, o.seatLimit - o.seatsUsed)} locuri libere`,
      tone: limitReached ? "warning" : "success",
    },
    seatShare: o.seatLimit ? Math.min(1, o.seatsUsed / o.seatLimit) : null,
    stats: [
      { label: "Invitații în așteptare", value: String(o.members.filter((m) => m.invited).length), tone: "neutral" },
      { label: "Fără telefon valid", value: String(o.members.filter((m) => normalizeRoMobile(m.phone) === null).length), tone: "warning" },
    ],
    canInvite: o.canInvite,
    upgradeHint: limitReached ? o.upgradeHint : null,
    inviteNote: MOBILE_TEAM_INVITE_NOTE,
    filters: TEAM_FILTERS.map((f) => ({ key: f.key as string, label: f.label, count: o.members.filter(f.match).length })),
    members: o.members.map((m) => toMember(m, me)),
    empty: "Niciun membru în agenție",
    emptyFilter: "Niciun agent nu corespunde filtrului.",
    webNote: MOBILE_TEAM_WEB_NOTE,
  };
}

export type TeamNumbers = { active: number; closed: number; total: number };

/** Fișa unui agent: datele de pe site, numerele portofoliului și singura acțiune de pe telefon, cu întrebarea ei. */
export function toMobileTeamMember(o: TeamOverview, id: string, me: string, numbers: TeamNumbers) {
  const m = o.members.find((member) => member.id === id);
  if (!m) return null;
  const perms = memberPermissions(m, me);
  return {
    ...toMember(m, me),
    since: m.created_at,
    numbers: [
      { label: "Anunțuri în lucru", value: String(numbers.active) },
      { label: "Vândute / închiriate", value: String(numbers.closed) },
      { label: "Total portofoliu", value: String(numbers.total) },
    ],
    action: perms.canToggle
      ? m.is_active
        ? { activate: false, label: "Dezactivează", question: `Dezactivezi contul lui ${m.full_name}?`, warning: "Contul rămâne în agenție și poate fi reactivat oricând.", confirm: "Dezactivează agentul", busy: "Se dezactivează…" }
        : { activate: true, label: "Reactivează", question: `Reactivezi contul lui ${m.full_name}?`, warning: "Agentul ocupă din nou un loc din planul agenției.", confirm: "Reactivează agentul", busy: "Se reactivează…" }
      : null,
    actionNote: perms.canToggle ? null : m.id === me ? "Nu îți poți dezactiva propriul cont." : MOBILE_TEAM_NO_TOGGLE,
    webNote: MOBILE_TEAM_WEB_NOTE,
  };
}

/* ------------------------------- Setări agenție ------------------------------ */

export const MOBILE_SETTINGS_ADMIN_ONLY = "Doar administratorul agenției poate modifica aceste date.";
export const MOBILE_SETTINGS_SAVED = "Datele agenției au fost salvate.";
export const MOBILE_SETTINGS_UNCHANGED = "Nicio modificare.";
export const MOBILE_SETTINGS_WEB_NOTE =
  "Integrările, cheile, conectarea portalurilor, colaborarea și comisioanele implicite, brandingul, abonamentul, plățile și ștergerea contului se fac pe site.";
export const MOBILE_SETTINGS_LOGO_NOTE = "Sigla apare pe materialele trimise clienților. Se salvează împreună cu restul datelor.";
export const MOBILE_SETTINGS_LOGO_BAD = "Sigla nu a ajuns la server. Alege-o din nou.";
export const MOBILE_SETTINGS_FAILED = "Datele agenției nu au putut fi salvate. Încearcă din nou.";

const SERIES_LABELS: Record<NumberedContractKind, string> = { commission: "Comision", viewing: "Vizionare", exclusive_representation: "Reprezentare exclusivă" };

/** Numele din contractul telefonului ↔ coloanele formularului de pe site. */
export const SETTINGS_KEYS = {
  name: "name",
  legalRepresentative: "legal_representative",
  legalRepresentativeTitle: "legal_representative_title",
  phone: "phone",
  email: "email",
  city: "city",
  postalCode: "postal_code",
  publicDescription: "public_description",
} as const satisfies Record<string, keyof AgencyIdentityForm>;
export type SettingsKey = keyof typeof SETTINGS_KEYS;
export type SettingsValues = Partial<Record<SettingsKey, string>>;

const FIELD = (key: SettingsKey, label: string, form: AgencyIdentityForm, extra: { keyboard?: string; multiline?: boolean; placeholder?: string } = {}) => ({
  key: key as string,
  label,
  value: form[SETTINGS_KEYS[key]],
  keyboard: extra.keyboard ?? "default",
  multiline: extra.multiline === true,
  placeholder: extra.placeholder ?? null,
});

/** Formularul de pe site cu valorile trimise de telefon puse peste cele salvate. */
export function settingsFormWith(current: AgencyIdentityForm, values: SettingsValues | undefined): AgencyIdentityForm {
  const next = { ...current };
  for (const key of Object.keys(SETTINGS_KEYS) as SettingsKey[]) {
    const value = values?.[key];
    if (typeof value === "string") next[SETTINGS_KEYS[key]] = value;
  }
  return next;
}

/** Doar coloanele a căror valoare de scris diferă: salvarea unuia nu rescrie ce a schimbat între timp altcineva. */
export function changedColumns<T extends Record<string, unknown>>(before: T, after: T): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) if (before[key] !== after[key]) patch[key] = after[key];
  return patch;
}

export type SeriesRow = { kind: string; series: string | null; next_number: number | null };

export function toMobileAgencySettings(input: {
  org: (Partial<Record<keyof AgencyIdentityForm, string | null>> & { cui?: string | null; plan?: string | null; company_vat_payer?: boolean | null; registered_seat?: string | null; registered_address?: string | null; county?: string | null }) | null;
  series: SeriesRow[];
  logoUrl: string | null;
  canEdit: boolean;
}) {
  const form = agencyIdentityForm(input.org);
  const plan = normalizePlan(input.org?.plan ?? "basic");
  // TV3: CIF-ul (cu „RO” la firma plătitoare) și sediul social complet, ca pe site.
  const seat = shownSeat(input.org);
  return {
    canEdit: input.canEdit,
    readOnlyNote: input.canEdit ? null : MOBILE_SETTINGS_ADMIN_ONLY,
    groups: [
      {
        title: "Date firmă",
        description: "Datele oficiale ale firmei și reprezentantul legal.",
        lines: input.org?.cui ? [...companyIdLines(input.org), ...(seat ? [{ label: "Sediul social", value: seat }] : [])] : [],
        fields: [FIELD("name", "Numele agenției", form), FIELD("legalRepresentative", "Reprezentant legal", form), FIELD("legalRepresentativeTitle", "Funcția reprezentantului", form)],
      },
      {
        title: "Contact și adresă",
        description: "Folosite pe portaluri și în documentele agenției.",
        lines: [],
        fields: [
          FIELD("phone", "Telefon *", form, { keyboard: "phone" }),
          FIELD("email", "Email *", form, { keyboard: "email" }),
          FIELD("city", "Oraș *", form),
          FIELD("postalCode", "Cod poștal *", form, { keyboard: "number", placeholder: "ex. 300001" }),
        ],
      },
      { title: "Informații publice", description: "Apare pe pagina publică a agenției.", lines: [], fields: [FIELD("publicDescription", "Descriere publică (opțional)", form, { multiline: true })] },
    ],
    logo: { url: input.logoUrl, note: MOBILE_SETTINGS_LOGO_NOTE },
    seriesTitle: "Numerotare contracte",
    series: NUMBERED_CONTRACT_KINDS.map((kind) => {
      const row = input.series.find((value) => value.kind === kind);
      const series = row?.series ?? "";
      const nextNumber = row?.next_number ?? 1;
      return { kind: kind as string, label: SERIES_LABELS[kind], series, nextNumber, next: `Următorul contract: ${printedContractNumber(series, nextNumber) || "—"}` };
    }),
    plan: { label: "Plan curent", value: `${PLAN_LABELS[plan]} · ${planAgentLimitLabel(plan)}`, note: "Planul nu poate fi schimbat din aplicație." },
    webNote: MOBILE_SETTINGS_WEB_NOTE,
  };
}

/* ---------------------------------- Tichete ---------------------------------- */

export const MOBILE_TICKET_SENT = "Tichetul a fost trimis. Îți răspundem în „Tichetele mele”.";
export const MOBILE_TICKET_REPLIED = "Mesaj trimis.";
export const MOBILE_TICKET_CLOSED_NOTE = "Tichetul este închis. Deschide un tichet nou dacă mai ai nevoie de ajutor.";
export const MOBILE_TICKETS_FAILED = "Tichetul nu a putut fi trimis. Încearcă din nou.";

const STATUS_TONE: Record<SupportStatus, string> = { open: "primary", in_progress: "warning", resolved: "success", closed: "neutral" };
const ticketStatus = (status: SupportStatus) => ({ label: SUPPORT_STATUS_LABELS[status] ?? "Deschis", tone: STATUS_TONE[status] ?? "neutral" });

export const mobileTicketLimits = () => ({ ...SUPPORT_LIMITS, images: SUPPORT_IMAGES_MAX, imageBytes: SUPPORT_IMAGE_MAX_BYTES, imageNote: "Cel mult 4 imagini, fiecare de cel mult 5 MB." });

export function toTicketRow(t: SupportTicketRow) {
  return {
    id: t.id,
    subject: t.subject,
    category: SUPPORT_CATEGORY_LABELS[t.category] ?? t.category,
    status: ticketStatus(t.status),
    lastMessageAt: new Date(t.lastMessageAt).toISOString(),
    staffReplied: t.lastReplyByStaff,
    openedBy: `Deschis de ${t.createdByName ?? "—"}`,
  };
}

export function toMobileTickets(rows: SupportTicketRow[]) {
  return {
    description: "Conversațiile cu echipa de suport Habitoo.",
    tickets: rows.map(toTicketRow),
    categories: SUPPORT_CATEGORIES.map((c) => ({ value: c.id as string, label: c.label })),
    limits: mobileTicketLimits(),
    empty: {
      title: "Nu ai tichete deschise",
      description: "Ai o problemă, o întrebare sau o idee? Deschide un tichet și echipa Habitoo îți răspunde direct în aplicație.",
    },
  };
}

/** Firul unui tichet, fără notițele interne ale suportului, oricine l-ar cere. */
export function toMobileTicket(t: SupportTicketDetail) {
  return {
    ...toTicketRow(t),
    createdAt: new Date(t.createdAt).toISOString(),
    canReply: t.canReply,
    closedNote: t.canReply ? null : MOBILE_TICKET_CLOSED_NOTE,
    messages: t.messages
      .filter((m) => !m.isInternalNote)
      .map((m) => ({
        id: m.id,
        body: m.body,
        at: new Date(m.createdAt).toISOString(),
        staff: m.isStaff,
        sender: m.isStaff ? "Suport Habitoo" : (m.senderName ?? "Utilizator"),
        images: m.images ?? [],
      })),
    limits: mobileTicketLimits(),
  };
}

/** Tichetul la care duce o notificare de suport; `null` când notificarea e despre altceva. */
export function notificationTicket(link: string | null | undefined): { id: string | null } | null {
  if (typeof link !== "string" || !link.startsWith("/app/support")) return null;
  const [route = "", query = ""] = link.split("?");
  if (route !== "/app/support") return null;
  const id = new URLSearchParams(query).get("ticket");
  return { id: id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ? id.toLowerCase() : null };
}
