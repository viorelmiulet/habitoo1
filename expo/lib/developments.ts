// „Ansambluri” on the phone: shapes from the generated contract and the few rules the screens need.
// What a card says, whether a tick can change, every count and every message come computed from the CRM;
// here are only the draft of unsaved ticks, the changed fields of the edit form and the words around them.
import type {
  GetMobileDevelopmentOutput,
  GetMobileDevelopmentPortalsOutput,
  ListMobileDevelopmentCandidatesOutput,
  ListMobileDevelopmentsOutput,
  ListMobileDevelopmentUnitsOutput,
  ResyncMobileDevelopmentsOutput,
} from "./api.gen";
import type { OwnerProblem } from "./owner-listings";
import { PROBLEM_TEXTS, type ProblemKind } from "./problems";

export type DevelopmentPage = ListMobileDevelopmentsOutput;
export type Development = DevelopmentPage["developments"][number];
export type DevelopmentDetail = GetMobileDevelopmentOutput;
export type DevelopmentForm = NonNullable<DevelopmentDetail["form"]>;
export type DevelopmentJob = NonNullable<DevelopmentDetail["allocation"]>;
export type DevelopmentUnitsPage = ListMobileDevelopmentUnitsOutput;
export type DevelopmentUnit = DevelopmentUnitsPage["units"][number];
export type DevelopmentPortals = GetMobileDevelopmentPortalsOutput;
export type DevelopmentPortalCard = DevelopmentPortals["cards"][number];
export type DevelopmentCandidate = ListMobileDevelopmentCandidatesOutput["candidates"][number];
export type DevelopmentResync = ResyncMobileDevelopmentsOutput;
export type DevelopmentFilters = { q: string; status: string };

export const NO_DEVELOPMENT_FILTERS: DevelopmentFilters = { q: "", status: "" };
export const DEVELOPMENT_ALL = "Toate";
export const DEVELOPMENT_SAVE = "Salvează";
export const DEVELOPMENT_SAVING = "Se salvează…";
export const DEVELOPMENT_SAVED = "Ansamblul a fost salvat.";
export const DEVELOPMENT_NO_CHANGES = "Nicio modificare de salvat.";
export const DEVELOPMENT_BACKGROUND_NOTE = "Lucrul continuă pe server și dacă închizi aplicația. La redeschidere vezi starea reală.";
export const DEVELOPMENT_PORTALS_HINT = "Bifează portalurile, apoi apasă „Salvează”. Un portal debifat retrage unitățile de acolo.";
export const DEVELOPMENT_CONFIRM = "Da, pornește";
export const DEVELOPMENT_CANCEL = "Renunță";
export const DEVELOPMENT_RESYNC_TITLE = "Resincronizează toate";
export const DEVELOPMENT_ALLOCATE_TITLE = "Alocă proprietăți";
/** The short name on the development's bottom bar, beside „Portaluri”. */
export const DEVELOPMENT_ALLOCATE_SHORT = "Alocare";
export const DEVELOPMENT_ALLOCATE_NOTE = "Anunțurile alese rămân neschimbate; în ansamblu ajung copii cu referințe noi.";
/** How often a screen asks again while something runs in the background. */
export const DEVELOPMENT_POLL_MS = 4000;

/** What the list asks the server for; an empty search or status is left out. */
export function developmentFilterInput(filters: DevelopmentFilters, offset: number): { q?: string; status?: string; offset?: number } {
  const q = filters.q.trim().slice(0, 100);
  return { ...(q ? { q } : {}), ...(filters.status ? { status: filters.status } : {}), ...(offset > 0 ? { offset } : {}) };
}

export function developmentStatusOptions(statuses: readonly { key: string; label: string }[]): { value: string; label: string }[] {
  return [{ value: "", label: DEVELOPMENT_ALL }, ...statuses.map((s) => ({ value: s.key, label: s.label }))];
}

export function developmentsTotal(total: number): string {
  if (total === 0) return "Niciun ansamblu";
  if (total === 1) return "1 ansamblu";
  return `${total} ${total % 100 === 0 || total % 100 >= 20 ? "de ansambluri" : "ansambluri"}`;
}

/** „29 active din 30 de unități”, the pair the site's list shows as „active / total”. */
export function developmentUnitsLine(active: number, total: number): string {
  if (total === 0) return "Nicio unitate";
  const of = total === 1 ? "o unitate" : `${total} ${total % 100 === 0 || total % 100 >= 20 ? "de unități" : "unități"}`;
  return `${active} ${active === 1 ? "activă" : "active"} din ${of}`;
}

export function unitsTotal(total: number): string {
  if (total === 0) return "Nicio unitate";
  if (total === 1) return "1 unitate";
  return `${total} ${total % 100 === 0 || total % 100 >= 20 ? "de unități" : "unități"}`;
}

/** A later page never repeats a row the list already shows (a row can move while the agent scrolls). */
export function mergeById<T extends { id: string }>(shown: readonly T[], more: readonly T[]): T[] {
  const seen = new Set(shown.map((row) => row.id));
  return [...shown, ...more.filter((row) => !seen.has(row.id))];
}

/** 0..1 for the progress bar; a job with nothing to do counts as done. */
export function jobProgress(job: { processed: number; total: number; running: boolean }): number {
  if (job.total <= 0) return job.running ? 0 : 1;
  return Math.max(0, Math.min(1, job.processed / job.total));
}

/** Something is still running on the server, so the screen keeps asking. */
export function developmentBusy(detail: Pick<DevelopmentDetail, "allocation" | "unitOperation"> | null): boolean {
  return Boolean(detail?.allocation?.running || detail?.unitOperation?.running);
}
export function portalsBusy(portals: Pick<DevelopmentPortals, "running" | "cards"> | null): boolean {
  return Boolean(portals && (portals.running.length > 0 || portals.cards.some((card) => card.working !== null)));
}

// ---------- the unsaved ticks ----------

export type PortalDraft = Record<string, boolean>;

export const cardTicked = (card: Pick<DevelopmentPortalCard, "id" | "checked">, draft: PortalDraft): boolean => draft[card.id] ?? card.checked;

/** The draft after a tap, or null when the card is locked (in work, not allowed, read-only). A tick put back is forgotten. */
export function cardToggle(card: Pick<DevelopmentPortalCard, "id" | "checked" | "locked">, draft: PortalDraft): PortalDraft | null {
  if (card.locked !== null) return null;
  const next = { ...draft };
  const value = !cardTicked(card, draft);
  if (value === card.checked) delete next[card.id];
  else next[card.id] = value;
  return next;
}

/** Only the ticks that differ from what is saved, in the order of the cards; a card locked meanwhile keeps its tick unsent. */
export function portalChanges(cards: readonly Pick<DevelopmentPortalCard, "id" | "checked" | "locked">[], draft: PortalDraft): { portalKey: string; enabled: boolean }[] {
  return cards.flatMap((card) => (card.locked === null && card.id in draft && draft[card.id] !== card.checked ? [{ portalKey: card.id, enabled: draft[card.id] === true }] : []));
}

/** After a reload, a draft tick survives only where it still differs and the card is still free. */
export function keepDraft(cards: readonly Pick<DevelopmentPortalCard, "id" | "checked" | "locked">[], draft: PortalDraft): PortalDraft {
  return Object.fromEntries(portalChanges(cards, draft).map((change) => [change.portalKey, change.enabled]));
}

export function portalChangesLine(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? "1 modificare nesalvată" : `${count} modificări nesalvate`;
}

/** What a screen reader says for a card: the name, ticked or not, why it is locked, then its lines. */
export function cardAnnouncement(card: DevelopmentPortalCard, ticked: boolean): string {
  return [card.name, ticked ? "bifat" : "nebifat", card.locked, ...card.lines, card.error].filter(Boolean).join(", ");
}

export function portalInitialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase() || "?";
}

// ---------- the edit form ----------

/** Only the fields the agent changed travel to the server, so a field left alone is never rewritten. */
export function formChanges(saved: DevelopmentForm, form: DevelopmentForm): Partial<DevelopmentForm> {
  const out: Partial<DevelopmentForm> = {};
  for (const key of Object.keys(saved) as (keyof DevelopmentForm)[]) if (form[key] !== saved[key]) out[key] = form[key];
  return out;
}

export const formDirty = (saved: DevelopmentForm, form: DevelopmentForm): boolean => Object.keys(formChanges(saved, form)).length > 0;

// ---------- allocation ----------

export function allocateLabel(count: number, sending: boolean): string {
  if (sending) return "Se pornește…";
  if (count === 0) return "Alege anunțurile";
  return count === 1 ? "Alocă 1 anunț" : `Alocă ${count} anunțuri`;
}

/** Ticks or unticks a candidate; past `max` nothing more is added. */
export function toggleCandidate(picked: readonly string[], id: string, max: number): string[] {
  if (picked.includes(id)) return picked.filter((p) => p !== id);
  return picked.length >= max ? [...picked] : [...picked, id];
}

// ---------- failed loads ----------

export function developmentProblem(kind: ProblemKind, what: "list" | "development" | "portals" | "resync", sentence?: string | null): OwnerProblem {
  const said = sentence?.trim();
  if (kind === "offline") return { kind: "offline", title: "Fără internet", message: "Verifică conexiunea și încearcă din nou.", retry: true };
  if (kind === "session") return { kind: "session", title: "Sesiunea a expirat", message: "Ieși din cont și intră din nou.", retry: false };
  if (kind === "access") return { kind: "access", title: "Nu ai acces", message: said || "Contul agenției nu are acces la Ansambluri.", retry: false };
  if (kind === "preview") return { kind: "preview", title: "Indisponibil în previzualizare", message: PROBLEM_TEXTS.preview, retry: false };
  if (kind === "missing") return { kind: "gone", title: "Ansamblul nu mai există", message: said || "A fost șters sau nu îți mai este accesibil.", retry: false };
  const names = { list: "Ansamblurile nu au putut fi încărcate", development: "Ansamblul nu a putut fi încărcat", portals: "Portalurile nu au putut fi încărcate", resync: "Verificarea nu a putut fi făcută" };
  return { kind: "server", title: names[what], message: said || "Încearcă din nou peste câteva momente.", retry: true };
}
