// SA2 — the platform administrator's portal tools, without interface: what the phone asks the CRM for and what it
// sends back. Every screen, row, question and sentence comes written by the CRM (`getMobilePlatformPortalTool`); here
// are only the rules of the phone: nothing with a question leaves without its confirmation, a form sends nothing
// untouched, and a new key lives in one variable of one screen until that screen closes. No React Native imports.
import type { ActMobilePlatformPortalToolInput, ActMobilePlatformPortalToolOutput, GetMobilePlatformPortalToolInput, GetMobilePlatformPortalToolOutput } from "./api.gen";

export type ToolView = GetMobilePlatformPortalToolOutput;
/** The screens this copy of the app knows; a newer CRM may name one it does not, which is then not opened. */
export type ToolName = GetMobilePlatformPortalToolInput["tool"];
export type ToolSection = ToolView["sections"][number];
export type ToolItem = ToolSection["items"][number];
export type ToolRow = ToolView["rows"][number];
export type ToolFilter = ToolView["filters"][number];
export type ToolForm = NonNullable<ToolView["form"]>;
export type ToolField = ToolForm["sections"][number]["fields"][number];
export type ToolRef = NonNullable<ToolItem["open"]>;
export type ToolAsk = GetMobilePlatformPortalToolInput;
export type ToolRequest = ActMobilePlatformPortalToolInput;
export type ToolAct = ActMobilePlatformPortalToolOutput;
export type ToolSecret = NonNullable<ToolAct["secret"]>;
export type ToolTarget = { tool: ToolName; id: string | null; agencyId: string | null };

/**
 * What the shared tool screens may also be given by a family of tools newer than the portal ones (SA3): a drawn
 * preview on a screen, a question before a form is saved, a form that may be sent untouched, an address to open and a
 * screen to go to after an action.
 */
export type AnyToolView = ToolView & { html?: string | null };
export type AnyToolForm = ToolForm & { ask?: ToolItem["ask"]; ready?: boolean };
export type AnyToolAct = Omit<ToolAct, "secret" | "view"> & { view: AnyToolView | null; secret?: ToolSecret | null; open?: string | null; go?: ToolRef | null };
/** One family of tools drawn by the shared screens: where its screens live and how it talks to the CRM. */
export interface ToolFamily {
  /** The name beside „Înapoi” when a screen says nothing else. */
  root: string;
  isTool: (value: unknown) => boolean;
  /** The function each first screen belongs to on Acasă (its tile and colours are in lib/home-icons.ts). */
  homeKey: Record<string, string>;
  /** What stands beside „Înapoi” on a screen that is not a first screen. */
  parent: Record<string, string>;
  listPath: "/platform/portal-tools/[tool]" | "/platform/comm-tools/[tool]" | "/platform/system-tools/[tool]";
  formPath: "/platform/portal-form" | "/platform/comm-form" | "/platform/system-form";
}
export const PORTAL_FAMILY: ToolFamily = {
  root: "Portaluri",
  isTool: (value) => isToolName(value),
  homeKey: { agencies: "platform-portal-hub", feed: "platform-portal-feed", api: "platform-portal-api", settings: "platform-portal-settings", logs: "platform-portal-logs", immoflux: "platform-immoflux" },
  parent: { agency: "Portaluri", "feed-portal": "Portaluri cu feed", "api-portal": "Portaluri API", "api-logs": "Portaluri API" },
  listPath: "/platform/portal-tools/[tool]",
  formPath: "/platform/portal-form",
};
/** What stands beside „Înapoi”: the family's own word for the screen, else what the CRM calls its parent. */
export const parentTitle = (family: ToolFamily, tool: string, subtitle: string | null | undefined) => family.parent[tool] ?? (subtitle?.trim() ? subtitle : family.root);

/**
 * One thing on its way at a time. `enter` lets the first press through and refuses every other one until `leave`:
 * a second tap on „Trimite” while the first is travelling sends nothing.
 */
export function pressGate() {
  let busy = false;
  return { enter: () => (busy ? false : (busy = true)), leave: () => void (busy = false), busy: () => busy };
}

export const TOOL_NAMES: readonly ToolName[] = ["agencies", "agency", "agency-portal", "feed", "feed-portal", "api", "api-portal", "api-logs", "settings", "logs", "immoflux"];
export const isToolName = (value: unknown): value is ToolName => typeof value === "string" && (TOOL_NAMES as readonly string[]).includes(value);

/** The words the phone itself says on these screens. */
export const TOOL_TEXT = {
  loading: "Se încarcă",
  failed: "Pagina nu a putut fi încărcată",
  actFailed: "Acțiunea nu a putut fi făcută. Încearcă din nou.",
  saveFailed: "Datele nu au putut fi salvate. Încearcă din nou.",
  copied: "Copiat",
  copyFailed: "Copierea nu este disponibilă. Ține apăsat pe text ca să îl selectezi.",
  copy: "Copiază",
  revoke: "Revocă",
  logoPick: "Alege sigla din galerie",
  logoChange: "Alege altă siglă",
  logoPicked: "Siglă aleasă. Se trimite la salvare.",
  logoFailed: "Sigla nu a putut fi trimisă. Încearcă din nou.",
  logoOld: "Pentru a alege o siglă, actualizează aplicația.",
  logoNeedsSlug: "Scrie întâi identificatorul portalului.",
  guarded: "Capturile de ecran sunt blocate cât cheia este pe ecran.",
  secretShow: "Arată",
  secretHide: "Ascunde",
  openFailed: "Fișierul nu a putut fi deschis. Încearcă din nou.",
  previewOld: "Previzualizarea are nevoie de versiunea nouă a aplicației. O poți vedea pe site.",
  more: "Detalii",
  less: "Ascunde detaliile",
} as const;

const clean = (filters: Record<string, string>) => Object.fromEntries(Object.entries(filters).filter(([, value]) => value.trim() !== ""));

/** What a screen asks the CRM for. Empty search and filters are not sent. */
export function toolAsk(target: ToolTarget, state: { search?: string; filters?: Record<string, string>; offset?: number; form?: string } = {}): ToolAsk {
  const filters = clean(state.filters ?? {});
  const search = (state.search ?? "").trim();
  return {
    tool: target.tool,
    ...(target.id ? { id: target.id } : {}),
    ...(target.agencyId ? { agencyId: target.agencyId } : {}),
    ...(search ? { search } : {}),
    ...(state.offset ? { offset: state.offset } : {}),
    ...(Object.keys(filters).length > 0 ? { filters } : {}),
    ...(state.form ? { form: state.form } : {}),
  };
}

/** The filters a screen starts with: the values the CRM shows as chosen. */
export const filtersOf = (view: Pick<ToolView, "filters">): Record<string, string> => Object.fromEntries(view.filters.map((filter) => [filter.key, filter.value]));

/** True when the typed word is exactly the one the question asks for. */
export const typedMatches = (word: string | null | undefined, typed: string) => !word || typed.trim() === word;

/**
 * The request of a row's action. A row with a question gives a request only after the administrator confirmed it, and
 * with the exact word where the question asks for one; a row that says why it cannot be pressed gives none.
 */
export function itemRequest(target: ToolTarget, item: ToolItem, filters: Record<string, string>, answer: { confirmed?: boolean; typed?: string } = {}): ToolRequest | null {
  if (item.refusal) return null;
  if (!["switch", "action", "key"].includes(item.kind)) return null;
  if (item.ask) {
    if (answer.confirmed !== true) return null;
    if (!typedMatches(item.ask.typed, answer.typed ?? "")) return null;
  }
  const sent = clean(filters);
  return {
    tool: target.tool,
    ...(target.id ? { id: target.id } : {}),
    ...(target.agencyId ? { agencyId: target.agencyId } : {}),
    ...(Object.keys(sent).length > 0 ? { filters: sent } : {}),
    action: item.id,
    ...(item.target ? { target: item.target } : {}),
    ...(item.ask ? { confirmed: true } : {}),
    ...(item.ask?.typed ? { typed: (answer.typed ?? "").trim() } : {}),
  };
}
/** A key row can be revoked only while it has its question. */
export const canRevoke = (item: ToolItem) => item.kind === "key" && item.ask !== null && !item.refusal;

/* Forms */
export const formStart = (form: ToolForm): Record<string, string> => Object.fromEntries(form.sections.flatMap((section) => section.fields).map((field) => [field.key, field.value]));
/** A field shows when it has no condition or the field it depends on has the wanted value. */
export const fieldShown = (field: ToolField, values: Record<string, string>) => !field.when || (values[field.when.key] ?? "") === field.when.value;
/** True once something differs from what the CRM sent, or a logo was picked. A secret counts only when typed. */
export function formDirty(form: AnyToolForm, values: Record<string, string>, logoPicked = false): boolean {
  if (logoPicked || form.ready === true) return true;
  return form.sections.flatMap((section) => section.fields).some((field) => (values[field.key] ?? "") !== field.value);
}
/**
 * The values sent back, on the form's own keys. A secret left empty is not sent at all, so the saved one stays; a
 * field the form does not have is never sent.
 */
export function formValues(form: ToolForm, values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of form.sections.flatMap((section) => section.fields)) {
    const value = values[field.key] ?? "";
    if (field.kind === "secret" && value.trim() === "") continue;
    out[field.key] = field.kind === "multiline" ? value : value.trim();
  }
  return out;
}
/** A form with a question gives its request only after the administrator confirmed it. */
export function formRequest(target: ToolTarget, form: AnyToolForm, values: Record<string, string>, logoPath: string | null, confirmed = false): ToolRequest | null {
  if (form.ask && !confirmed) return null;
  return {
    tool: target.tool, ...(target.id ? { id: target.id } : {}), ...(target.agencyId ? { agencyId: target.agencyId } : {}), action: form.id, values: formValues(form, values),
    ...(logoPath ? { logoPath } : {}), ...(form.ask ? { confirmed: true } : {}),
  };
}
/** The portal folder a picked logo goes to: the identifier of the portal being edited, or the one typed for a new one. */
export function logoSlug(target: ToolTarget, values: Record<string, string>): string | null {
  const slug = (target.id ?? values["slug"] ?? "").trim();
  return /^[a-z][a-z0-9-]{1,39}$/.test(slug) ? slug : null;
}

/* Lists */
/** The next page added under what is on screen, without a row twice. */
export function addRows(before: readonly ToolRow[], page: readonly ToolRow[]): ToolRow[] {
  const seen = new Set(before.map((row) => row.id));
  return [...before, ...page.filter((row) => !seen.has(row.id))];
}
export const toolParams = (ref: { tool: string; id: string | null; agencyId: string | null }): Record<string, string> => ({ tool: ref.tool, ...(ref.id ? { id: ref.id } : {}), ...(ref.agencyId ? { agencyId: ref.agencyId } : {}) });
export function targetOf(params: { tool?: unknown; id?: unknown; agencyId?: unknown }, isTool: (value: unknown) => boolean = isToolName): ToolTarget | null {
  if (!isTool(params.tool)) return null;
  return { tool: params.tool as ToolName, id: typeof params.id === "string" && params.id ? params.id : null, agencyId: typeof params.agencyId === "string" && params.agencyId ? params.agencyId : null };
}
