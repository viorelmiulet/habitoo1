// Agenți, Setări agenție și Tichete: what the phone itself decides. Everything the agent reads (rows, badges,
// questions, notes) is written by the CRM; here are only the search over the list already received, the drafts of
// the forms and the keys that keep a repeated tap from sending twice.
import type {
  CreateMobileTicketInput,
  GetMobileAgencySettingsOutput,
  GetMobileTeamMemberOutput,
  GetMobileTeamOutput,
  GetMobileTicketOutput,
  GetMobileTicketsOutput,
  InviteMobileAgentInput,
  SaveMobileAgencySettingsInput,
} from "./api.gen";
import type { OwnerProblem } from "./owner-listings";
import { PROBLEM_TEXTS, type ProblemKind } from "./problems";

export type Team = GetMobileTeamOutput;
export type TeamMember = Team["members"][number];
export type TeamMemberDetail = GetMobileTeamMemberOutput;
export type AgencySettings = GetMobileAgencySettingsOutput;
export type SettingsField = AgencySettings["groups"][number]["fields"][number];
export type Tickets = GetMobileTicketsOutput;
export type TicketRow = Tickets["tickets"][number];
export type Ticket = GetMobileTicketOutput;
export type TicketMessage = Ticket["messages"][number];
export type TicketLimits = Tickets["limits"];

export const TEAM_TITLE = "Agenți";
export const TEAM_INVITE = "Adaugă agent";
export const TEAM_INVITE_SEND = "Trimite invitația";
export const TEAM_INVITE_SENDING = "Se trimite…";
export const TEAM_SEARCH = "Caută nume, email, telefon…";
export const SETTINGS_TITLE = "Setări agenție";
export const SETTINGS_SAVE = "Salvează modificările";
export const SETTINGS_SAVING = "Se salvează…";
export const SETTINGS_NO_CHANGE = "Nicio modificare.";
export const SETTINGS_DIRTY = "Ai modificări nesalvate.";
export const SETTINGS_LOGO_PICK = "Alege sigla din galerie";
export const SETTINGS_LOGO_CHANGE = "Alege altă siglă";
export const TICKETS_TITLE = "Tichetele mele";
export const TICKET_NEW = "Deschide tichet";
export const TICKET_NEW_TITLE = "Tichet nou";
export const TICKET_SEND = "Trimite tichetul";
export const TICKET_REPLY_SEND = "Trimite";
export const TICKET_SENDING = "Se trimite…";
export const TICKET_UPLOADING = "Se încarcă imaginile…";
export const TICKET_ATTACH = "Atașează din galerie";
export const TICKET_SHOOT = "Fotografiază";
export const TICKET_OLD_APP = "Pentru a atașa imagini ai nevoie de versiunea nouă a aplicației.";

/* ---------------------------------- „Mai mult” ---------------------------------- */

/** „Agenți” and „Setări agenție” are listed only for who can use them on the site: the agency's administrator. */
export function adminRowShown(key: string, isAdmin: boolean | null | undefined): boolean {
  return key === "team" || key === "agency-settings" ? isAdmin === true : true;
}

/* ------------------------------------ Agenți ------------------------------------ */

const plain = (text: string | null | undefined) => (text ?? "").toLocaleLowerCase("ro");

/** The members of the chosen filter that contain the typed text in their name, email or phone, as on the site. */
export function teamShown(members: readonly TeamMember[], filter: string, query: string): TeamMember[] {
  const q = plain(query.trim());
  return members.filter((m) => m.filters.includes(filter) && (!q || [m.name, m.email, m.phone].some((v) => plain(v).includes(q))));
}

export type InviteDraft = { name: string; email: string; phone: string };
export const EMPTY_INVITE: InviteDraft = { name: "", email: "", phone: "" };

/** What stops the invitation before it is sent; the CRM checks the same again and has the last word. */
export function inviteProblem(draft: InviteDraft): string | null {
  if (draft.name.trim().length < 3) return "Numele complet este obligatoriu.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) return "Adresa de email nu este validă.";
  if (!/^(?:\+40|0040|0)7\d{8}$/.test(draft.phone.replace(/[\s.\-()]/g, ""))) return "Telefon mobil invalid (ex. 0722 123 456 sau +40 722 123 456).";
  return null;
}

export const invitePayload = (draft: InviteDraft): string => JSON.stringify([draft.name.trim(), draft.email.trim().toLowerCase(), draft.phone.trim()]);
export const inviteInput = (draft: InviteDraft, requestId: string): InviteMobileAgentInput => ({ requestId, name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim() });

/* --------------------------------- chei de cerere -------------------------------- */

export type AdminRequest = { payload: string; id: string; answered: boolean };
/**
 * The key a send travels with. The same content sent again (a second tap, a retry after no answer) keeps its key, so
 * the CRM sends one invitation, opens one ticket and adds one reply; changed content, or a send the CRM has answered,
 * gets a new key.
 */
export function adminRequest(last: AdminRequest | null, payload: string, newId: () => string): AdminRequest {
  if (last && !last.answered && last.payload === payload) return last;
  return { payload, id: newId(), answered: false };
}
export const answeredAdminRequest = (request: AdminRequest): AdminRequest => ({ ...request, answered: true });

/** One send at a time: a second tap while the first is on its way does nothing. */
export function sendLock(): { take: () => boolean; free: () => void } {
  let held = false;
  return {
    take: () => (held ? false : (held = true)),
    free: () => {
      held = false;
    },
  };
}

/* -------------------------------- Setări agenție -------------------------------- */

export type SeriesDraft = { series: string; nextNumber: string };
export type SettingsDraft = { values: Record<string, string>; series: Record<string, SeriesDraft>; logoUri: string | null };

export function settingsDraft(settings: AgencySettings): SettingsDraft {
  return {
    values: Object.fromEntries(settings.groups.flatMap((group) => group.fields).map((field) => [field.key, field.value])),
    series: Object.fromEntries(settings.series.map((row) => [row.kind, { series: row.series, nextNumber: String(row.nextNumber) }])),
    logoUri: null,
  };
}

type SettingsInput = Omit<SaveMobileAgencySettingsInput, "logoPath">;
type SeriesInput = NonNullable<SaveMobileAgencySettingsInput["series"]>[number];

/** Only what the agent changed travels: the fields and series left alone keep whatever the CRM holds now. */
export function settingsChanges(settings: AgencySettings, draft: SettingsDraft): { input: SettingsInput; logo: boolean; any: boolean } | { problem: string } {
  const values: Record<string, string> = {};
  for (const field of settings.groups.flatMap((group) => group.fields)) {
    const typed = draft.values[field.key];
    if (typeof typed === "string" && typed !== field.value) values[field.key] = typed;
  }
  const series: SeriesInput[] = [];
  for (const row of settings.series) {
    const typed = draft.series[row.kind];
    if (!typed || (typed.series.trim() === row.series && typed.nextNumber.trim() === String(row.nextNumber))) continue;
    const nextNumber = Number(typed.nextNumber.trim());
    if (!/^\d+$/.test(typed.nextNumber.trim()) || nextNumber < 1 || nextNumber > 2147483646) return { problem: `${row.label}: numărul de început trebuie să fie un număr întreg, cel puțin 1.` };
    if (typed.series.trim().length > 20) return { problem: `${row.label}: seria poate avea cel mult 20 de caractere.` };
    series.push({ kind: row.kind as SeriesInput["kind"], series: typed.series.trim(), nextNumber });
  }
  const hasValues = Object.keys(values).length > 0;
  const input: SettingsInput = { ...(hasValues ? { values: values as NonNullable<SettingsInput["values"]> } : {}), ...(series.length > 0 ? { series } : {}) };
  const logo = draft.logoUri !== null;
  return { input, logo, any: hasValues || series.length > 0 || logo };
}

export const settingsPayload = (changes: { input: SettingsInput; logo: boolean }, logoUri: string | null): string => JSON.stringify([changes.input, logoUri ?? ""]);

/* ------------------------------------ Tichete ------------------------------------ */

export type TicketImage = { uri: string; bytes: number | null };
export type TicketDraft = { subject: string; category: string; body: string; images: TicketImage[] };
export const emptyTicketDraft = (tickets: Pick<Tickets, "categories">): TicketDraft => ({ subject: "", category: tickets.categories[0]?.value ?? "technical", body: "", images: [] });

/** A picture that cannot be sent: over the size the CRM accepts. The agent hears it before anything is uploaded. */
export const IMAGE_TOO_BIG = "Imaginea este prea mare. Alege o imagine de cel mult 5 MB.";
export function imageProblem(image: TicketImage, limits: Pick<TicketLimits, "imageBytes">): string | null {
  return image.bytes !== null && image.bytes > limits.imageBytes ? IMAGE_TOO_BIG : null;
}

/** The chosen pictures with the new ones added, up to the limit; `left` says how many did not fit. */
export function withImages(current: readonly TicketImage[], added: readonly TicketImage[], limits: Pick<TicketLimits, "images">): { images: TicketImage[]; left: number } {
  const room = Math.max(0, limits.images - current.length);
  return { images: [...current, ...added.slice(0, room)], left: Math.max(0, added.length - room) };
}
export const withoutImage = (images: readonly TicketImage[], index: number): TicketImage[] => images.filter((_, i) => i !== index);

/** What stops a new ticket before it is sent, in the site's own sentences. */
export function ticketProblem(draft: TicketDraft, limits: TicketLimits): string | null {
  if (draft.subject.trim().length < limits.subjectMin) return "Adaugă un subiect (minim 4 caractere).";
  if (draft.body.trim().length < limits.bodyMin) return "Descrie problema în câteva cuvinte (minim 10 caractere).";
  return draft.images.map((image) => imageProblem(image, limits)).find((problem) => problem !== null) ?? null;
}

export function replyProblem(body: string, images: readonly TicketImage[], limits: TicketLimits): string | null {
  if (body.trim().length < limits.replyMin) return "Scrie un mesaj înainte de a trimite.";
  return images.map((image) => imageProblem(image, limits)).find((problem) => problem !== null) ?? null;
}

export const ticketPayload = (draft: TicketDraft): string => JSON.stringify([draft.subject.trim(), draft.category, draft.body.trim(), draft.images.map((image) => image.uri)]);
export const replyPayload = (ticketId: string, body: string, images: readonly TicketImage[]): string => JSON.stringify([ticketId, body.trim(), images.map((image) => image.uri)]);

export const ticketInput = (draft: TicketDraft, requestId: string): CreateMobileTicketInput => ({
  requestId,
  subject: draft.subject.trim(),
  body: draft.body.trim(),
  category: draft.category as CreateMobileTicketInput["category"],
  ...(draft.images.length > 0 ? { images: draft.images.length } : {}),
});

/** Where a support notification leads: its ticket, or the list when the notification names none. */
export function ticketNoticeRoute(notice: { ticket?: { id: string | null } | null | undefined }): { pathname: "/tickets/[id]"; params: { id: string } } | "/tickets" | null {
  if (!notice.ticket) return null;
  return notice.ticket.id ? { pathname: "/tickets/[id]", params: { id: notice.ticket.id } } : "/tickets";
}

/** „azi, 14:05”, „ieri, 09:30”, „12 dec., 18:00”. */
export function ticketTime(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const two = (n: number) => String(n).padStart(2, "0");
  const hour = `${two(at.getHours())}:${two(at.getMinutes())}`;
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(at)) / 86_400_000);
  if (days === 0) return `azi, ${hour}`;
  if (days === 1) return `ieri, ${hour}`;
  const months = ["ian.", "feb.", "mar.", "apr.", "mai", "iun.", "iul.", "aug.", "sept.", "oct.", "nov.", "dec."];
  return `${at.getDate()} ${months[at.getMonth()] ?? ""}${at.getFullYear() === now.getFullYear() ? "" : ` ${at.getFullYear()}`}, ${hour}`;
}

/* ------------------------------------ probleme ------------------------------------ */

/** A refusal the phone itself words (a picture over the size limit), shown as it is. */
export class SaidProblem extends Error {}


type What = "team" | "member" | "settings" | "tickets" | "ticket";
export function adminProblem(kind: ProblemKind, what: What, sentence?: string | null): OwnerProblem {
  const said = sentence?.trim();
  if (kind === "offline") return { kind: "offline", title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
  if (kind === "session") return { kind: "session", title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
  if (kind === "access") return { kind: "access", title: "Nu ai acces", message: said || "Contul agenției nu are acces aici.", retry: false };
  if (kind === "preview") return { kind: "preview", title: "Indisponibil în previzualizare", message: PROBLEM_TEXTS.preview, retry: false };
  if (kind === "missing") return { kind: "gone", title: what === "member" ? "Agentul nu a fost găsit" : "Tichetul nu a fost găsit", message: said || "Nu mai există sau nu îl poți vedea.", retry: false };
  const names: Record<What, string> = {
    team: "Agenții nu au putut fi încărcați",
    member: "Agentul nu a putut fi încărcat",
    settings: "Setările agenției nu au putut fi încărcate",
    tickets: "Tichetele nu au putut fi încărcate",
    ticket: "Tichetul nu a putut fi încărcat",
  };
  return { kind: "server", title: names[what], message: said || "Încearcă din nou peste câteva momente.", retry: true };
}
