// MB1 — acțiunile din fișa proprietății pentru aplicația de telefon: ce vede agentul, cu textele și regulile site-ului.
// Modul pur: fiecare propoziție de aici este cea din fereastra de pe site (comparate în `mobile-property-actions.test.ts`),
// iar telefonul afișează doar ce primește.
import { formatDateTime } from "@/lib/format";
import { COLLABORATOR_CHANNELS } from "@/lib/neutral-offer";
import { OFFER_CHANNEL_LABELS, type OfferChannel } from "@/lib/offer-client";
import { geographyKey } from "@/lib/private-listing-geography";
import { DELETE_PROPERTY_TEXT, canDeleteProperty } from "@/lib/property-delete-rules";

/** Același loc ca pe site (`DOCS_BUCKET` din `storage.ts`). */
export const MOBILE_DOCS_BUCKET = "crm-documents";
export const MOBILE_DOC_MAX_BYTES = 15 * 1024 * 1024;
/** Câte rezultate de căutare pleacă spre telefon; lista întreagă rămâne pe server. */
export const MOBILE_OFFER_RECIPIENTS = 20;

export type MobileOfferKind = "client" | "collaborator";

export const MOBILE_OFFER_TEXT = {
  sentEmail: "Oferta a fost trimisă.",
  savedClient: "Activitatea „Ofertă trimisă” a fost salvată.",
  savedCollaborator: "Activitatea „Ofertă trimisă colaboratorului” a fost salvată.",
  handoff: "După ce trimiți mesajul, confirmă aici pentru a salva activitatea.",
  failed: "Oferta nu a putut fi trimisă.",
  loadFailed: "Oferta nu poate fi încărcată.",
  linkFailed: "Linkul nu poate fi generat.",
  revoked: "Codul a fost dezactivat.",
  revokeFailed: "Codul nu poate fi dezactivat.",
} as const;

/** Canalele ferestrei de pe site, în aceeași ordine; „Copiază linkul” este pe telefon meniul de distribuire. */
export function mobileOfferChannels(kind: MobileOfferKind): { id: OfferChannel; label: string }[] {
  const ids: readonly OfferChannel[] = kind === "client" ? ["whatsapp", "email", "sms", "copy"] : COLLABORATOR_CHANNELS;
  return ids.map((id) => ({ id, label: id === "copy" ? "Distribuie linkul" : OFFER_CHANNEL_LABELS[id] }));
}

export function missingOriginalsNote(count: number): string | null {
  return count > 0 ? `${count} fotografii nu au original fără watermark disponibil și nu apar în oferta neutră.` : null;
}

/** Căutarea din fereastra de pe site: aceeași potrivire, cel mult `MOBILE_OFFER_RECIPIENTS` rânduri. */
export function searchOfferRecipients<T>(rows: T[], q: string | undefined, words: (row: T) => (string | null | undefined)[]): T[] {
  const key = geographyKey(q ?? "");
  if (!key) return [];
  return rows.filter((row) => geographyKey(words(row).join(" ")).includes(key)).slice(0, MOBILE_OFFER_RECIPIENTS);
}

export function offerDoneNotice(kind: MobileOfferKind, channel: OfferChannel, notice?: string | null): string {
  if (kind === "collaborator") return MOBILE_OFFER_TEXT.savedCollaborator;
  return notice ?? (channel === "email" ? MOBILE_OFFER_TEXT.sentEmail : MOBILE_OFFER_TEXT.savedClient);
}

export const MOBILE_PROPERTY_TEXT = {
  cloned: (reference: string | null, id: string) => `Anunț clonat: ${reference ?? id}`,
  archived: "Proprietatea a fost arhivată. Datele rămân intacte.",
  unarchived: "Proprietatea a fost readusă în circulație.",
  archiveNote:
    "Proprietatea nu va mai apărea în lista de proprietăți, în căutare sau în matching. Fotografiile, documentele, lead-urile legate și istoricul rămân intacte, iar oricând o poți readuce în circulație din filtrul „Arată și arhivate”.",
  archiveBlocked: "Proprietatea are anunțuri active. Dacă ar dispărea din CRM, ar rămâne vizibilă public, fără să mai poți interveni asupra ei.",
  archiveWithdraw: (names: string[]) => `La arhivare, anunțul se retrage automat de pe: ${names.join(", ")}.`,
  deleteQuestion: "Ștergi anunțul?",
  deleteText: DELETE_PROPERTY_TEXT,
  deleteConfirm: "Șterge anunțul",
  deleted: "Anunțul a fost șters.",
  deleteUnconfirmed: "Confirmă ștergerea anunțului.",
  agentLabel: "Noul agent responsabil",
  agentNote: "Anunțurile mutate se actualizează acum pe portalurile active, cu noul agent drept contact. Portalurile pe feed preiau schimbarea la următoarea citire.",
  agentConfirm: "Confirmă mutarea",
  agentMoved: "Agentul responsabil a fost schimbat.",
  agentSame: "Anunțul avea deja acest agent.",
  agentBlocked: "Mutarea este blocată.",
  agentNoRight: "Doar administratorul agenției poate schimba agentul responsabil.",
} as const;

type Who = { userId: string; isAdmin: boolean; isSuperadmin: boolean };
type ActionProperty = { status: string; publish_status: string | null; deleted_at: string | null; assigned_to: string | null };

/** Ce poate face cel conectat în fișă: aceleași reguli ca meniul „Mai multe acțiuni” și fila „Agent” de pe site. */
export function propertyActionRights(who: Who, property: ActionProperty) {
  const own = canDeleteProperty(who, property);
  return {
    clone: own,
    remove: own,
    // Serverul site-ului: administratorul arhivează orice anunț al agenției, agentul doar pe ale lui.
    archive: who.isAdmin || who.isSuperadmin || property.assigned_to === who.userId,
    archived: property.status === "archived",
    changeAgent: who.isAdmin || who.isSuperadmin,
  };
}

const BLOCKER_STATUS: Record<string, string> = { selected: "Selectat pentru publicare" };
export function archiveBlockerLabel(status: string): string {
  return BLOCKER_STATUS[status] ?? "Activ";
}

export function reassignOutcome(result: { moved: number; skipped: number; blocked: { message: string }[]; phoneWarning?: string | null; syncWarning?: string | null }) {
  const warnings = [result.phoneWarning, result.syncWarning].filter((w): w is string => Boolean(w));
  if (result.blocked.length > 0) return { done: false, message: result.blocked[0]?.message ?? MOBILE_PROPERTY_TEXT.agentBlocked, warnings };
  return { done: true, message: result.moved > 0 ? MOBILE_PROPERTY_TEXT.agentMoved : MOBILE_PROPERTY_TEXT.agentSame, warnings };
}

// ---- Documente
export const MOBILE_DOCUMENT_TEXT = {
  emptyTitle: "Niciun document",
  emptyNote: "Încarcă contracte, acte sau alte fișiere.",
  added: "Document(e) încărcat(e).",
  removed: "Document șters.",
  deleteQuestion: "Ștergi documentul?",
  deleteText: (name: string) => `„${name}” va fi șters definitiv. Această acțiune nu poate fi anulată.`,
  linkFailed: "Nu s-a putut genera linkul de descărcare.",
  notArrived: "Documentul nu a ajuns pe server. Încearcă din nou.",
  tooLarge: "Documentul depășește 15 MB.",
  noRight: "Nu poți modifica documentele acestei proprietăți.",
  gone: "Documentul nu mai există.",
} as const;

/** Regula din panoul „Documente” de pe site. */
export function documentSize(bytes: number | null): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function safeName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9.\-_]+/g, "-").replace(/-+/g, "-");
}
/** Aceeași cale ca `docPath` de pe site: agenție / tip / înregistrare / fișier. */
export function mobileDocPath(orgId: string, propertyId: string, fileName: string, now = Date.now()): string {
  return `${orgId}/property/${propertyId}/${now}-${safeName(fileName)}`;
}
export function docPathBelongs(path: string, orgId: string, propertyId: string): boolean {
  return path.startsWith(`${orgId}/property/${propertyId}/`) && !path.includes("..") && !path.slice(`${orgId}/property/${propertyId}/`.length).includes("/");
}
export function toMobileDocument(row: { id: string; name: string; size_bytes: number | null; created_at: string }) {
  return { id: row.id, name: row.name, detail: `${documentSize(row.size_bytes)} · ${formatDateTime(row.created_at)}` };
}

// ---- Statistici portaluri
export const MOBILE_STATS_TEXT = { period: "Ultimele 30 de zile", empty: "Nicio statistică momentan.", failed: "Statisticile nu au putut fi citite.", labels: ["Vizualizări", "Contacte", "Favorite"] } as const;
export function toMobilePortalStat(row: { portal: string; name: string; views: number; contacts: number; favorites: number }) {
  return { id: row.portal, name: row.name, figures: [
    { label: MOBILE_STATS_TEXT.labels[0], value: row.views },
    { label: MOBILE_STATS_TEXT.labels[1], value: row.contacts },
    { label: MOBILE_STATS_TEXT.labels[2], value: row.favorites },
  ] };
}

// ---- Raportul pentru proprietar
export const MOBILE_OWNER_REPORT_TEXT = {
  title: "Raport lunar pentru proprietar",
  withOwner: "Raport pentru luna încheiată. Tu îl revizuiești și decizi dacă îl trimiți.",
  withoutOwner: "Adaugă proprietarul proprietății ca să poți activa raportul.",
  notAllowed: "Rapoartele sunt vizibile agentului proprietății și administratorului agenției.",
  generate: "Generează raport · luna încheiată",
  generating: "Se generează…",
  generateFailed: "Raportul nu a putut fi generat.",
  empty: "Niciun raport încă.",
  standard: "text standard (fără AI)",
  skipped: "Raportul nu se trimite.",
  recorded: "Trimiterea a fost înregistrată în istoricul proprietarului.",
  failed: "Eroare",
  settingFailed: "Setarea nu a putut fi salvată.",
} as const;
const REPORT_STATUS = { draft: { label: "Ciornă", tone: "info" }, sent: { label: "Trimis", tone: "success" }, skipped: { label: "Omis", tone: "neutral" }, failed: { label: "Eșuat", tone: "warning" } } as const;
type ReportRow = { id: string; week_start: string; week_end: string; status: keyof typeof REPORT_STATUS; is_ai: boolean; sent_at: string | null; sent_via: string | null; send_error: string | null; short_text: string | null; has_pdf: boolean };

export function toMobileOwnerReport(row: ReportRow, formatDay: (day: string) => string) {
  const status = REPORT_STATUS[row.status] ?? REPORT_STATUS.draft;
  const sent = row.sent_at ? `trimis ${formatDateTime(row.sent_at)}${row.sent_via === "auto" ? " automat" : row.sent_via === "whatsapp" ? " pe WhatsApp" : " pe email"}` : null;
  const draft = row.status === "draft";
  return {
    id: row.id,
    period: `${formatDay(row.week_start)} – ${formatDay(row.week_end)}`,
    statusLabel: status.label as string,
    tone: status.tone as "info" | "success" | "neutral" | "warning",
    detail: [!row.is_ai && row.has_pdf ? MOBILE_OWNER_REPORT_TEXT.standard : null, sent].filter(Boolean).join(" · ") || null,
    problem: row.send_error && draft ? row.send_error : null,
    preview: row.short_text,
    hasPdf: row.has_pdf,
    // Pe site: trimiterea, WhatsApp și „Nu trimite raportul” apar doar la ciorna cu PDF.
    canSend: draft && row.has_pdf,
  };
}
export function ownerReportActionNotice(action: "email" | "skip" | "whatsapp"): string {
  return action === "skip" ? MOBILE_OWNER_REPORT_TEXT.skipped : MOBILE_OWNER_REPORT_TEXT.recorded;
}
