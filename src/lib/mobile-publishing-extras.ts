/**
 * Catalog Facebook, site-ul agenției și Colaborare Habitoo pe telefon: aceleași carduri, texte și drepturi
 * ca în fila Publicare de pe site, înaintea portalurilor. Pur, fără I/O.
 */
import type { PropertyAgencySite } from "@/lib/agency-site.functions";
import { COLLABORATION_IMPORT_LOCKED_TEXT } from "@/lib/collaboration-import";
import { collaborationRepresentedText } from "@/lib/collaboration";
import type { PropertyCollaborationRow } from "@/lib/collaboration.functions";
import { FACEBOOK_LISTING_FIX, facebookListingState } from "@/lib/facebook-catalog-status";
import type { PropertyFacebookCatalog } from "@/lib/facebook-catalog-listings.functions";
import { mobilePortalLogos } from "@/lib/mobile-portals";
import type { PortalPill } from "@/lib/portals/portal-tick";
import { AGENCY_SITE_PORTAL_KEY, agencySiteRowLabel, agencySiteStatusLabel } from "@/lib/site-feed/agency-site";

export const MOBILE_EXTRA_IDS = ["facebook_catalog", AGENCY_SITE_PORTAL_KEY, "habitoo_collaboration"] as const;
export type MobileExtraId = (typeof MOBILE_EXTRA_IDS)[number];

export const FACEBOOK_CATALOG_NAME = "Catalog Facebook";
export const COLLABORATION_NAME = "Colaborare Habitoo";
export const FACEBOOK_CATALOG_MANAGER_ONLY_TEXT = "Doar managerul agenției poate adăuga anunțuri în Catalog Facebook.";
export const MOBILE_NO_RIGHT = "Nu poți schimba portalurile acestui anunț.";
export const COLLABORATION_COMMISSION_ON_SITE = "Lipsește comisionul oferit pentru colaborare. Se completează pe site.";

/** Ce a citit serverul; `null` = cardul nu apare (site inactiv, agenție neparticipantă sau citire eșuată). */
export type MobileExtrasState = {
  facebook: PropertyFacebookCatalog | null;
  site: PropertyAgencySite | null;
  collaboration: (PropertyCollaborationRow & { imported: boolean }) | null;
  canManage: boolean;
};

export type MobileExtraRow = {
  id: MobileExtraId;
  name: string;
  logos: string[];
  /** Inițialele de rezervă, ca pe site (FB, WEB). */
  initials: string | null;
  selected: boolean;
  state: "published" | "not_selected";
  stateLabel: string;
  stateTone: PortalPill;
  configured: boolean;
  error: null;
  warning: string | null;
  publicUrl: null;
  missing: string[];
  scheduled: boolean;
  lock: string | null;
  slots: null;
  /** Rândul de explicație de sub stare, ca pe site. */
  note: string | null;
};

const row = (input: Pick<MobileExtraRow, "id" | "name" | "logos" | "initials" | "selected" | "stateLabel" | "stateTone" | "lock" | "note"> & { warning?: string | null }): MobileExtraRow => ({
  ...input,
  state: input.selected ? "published" : "not_selected",
  configured: true,
  error: null,
  warning: input.warning ?? null,
  publicUrl: null,
  missing: [],
  scheduled: false,
  slots: null,
});

const percent = (value: number) => String(value).replace(".", ",");

/** Comisionul de colaborare lipsește: nici pe anunț, nici standardul agenției. */
export function collaborationCommissionMissing(collaboration: Pick<PropertyCollaborationRow, "commissionPercent" | "defaultCommissionPercent">): boolean {
  return collaboration.commissionPercent === null && collaboration.defaultCommissionPercent === null;
}

/** Cele trei carduri, în ordinea de pe site: Catalog Facebook, site-ul agenției, Colaborare Habitoo. */
export function mobileExtraRows(state: MobileExtrasState, origin: string): MobileExtraRow[] {
  const rows: MobileExtraRow[] = [];
  const noRight = state.canManage ? null : MOBILE_NO_RIGHT;

  if (state.facebook) {
    const fb = state.facebook;
    const view = facebookListingState(fb.enabled, fb.reason);
    rows.push(
      row({
        id: "facebook_catalog",
        name: FACEBOOK_CATALOG_NAME,
        logos: mobilePortalLogos("facebook_catalog", origin),
        initials: "FB",
        selected: fb.enabled,
        stateLabel: view.label,
        stateTone: view.key === "in_catalog" ? "published" : view.key === "excluded" ? "pending" : "inactive",
        lock: noRight ?? (fb.canEdit ? null : FACEBOOK_CATALOG_MANAGER_ONLY_TEXT),
        note: !fb.canEdit ? null : view.key === "in_catalog" ? "Apare în feedul citit de Meta." : view.key === "excluded" ? "Nu apare în feed până nu completezi datele lipsă." : "Nu intră în Catalogul Facebook.",
        warning: fb.enabled && view.reason ? FACEBOOK_LISTING_FIX[view.reason].hint : null,
      }),
    );
  }

  if (state.site?.available) {
    const site = state.site;
    rows.push(
      row({
        id: AGENCY_SITE_PORTAL_KEY,
        name: agencySiteRowLabel(site.displayName),
        logos: mobilePortalLogos(AGENCY_SITE_PORTAL_KEY, origin),
        initials: "WEB",
        selected: site.enabled,
        stateLabel: agencySiteStatusLabel(site.enabled),
        stateTone: site.enabled ? "published" : "inactive",
        lock: null,
        note: site.enabled ? "Apare în feedul citit de site-ul agenției." : "Nu apare pe site-ul agenției.",
      }),
    );
  }

  if (state.collaboration?.participating) {
    const collab = state.collaboration;
    const enabled = !collab.imported && collab.enabled;
    const missing = collaborationCommissionMissing(collab);
    const details = [
      collab.commissionPercent !== null ? `Comision ${percent(collab.commissionPercent)}%` : collab.defaultCommissionPercent !== null ? `Comision ${percent(collab.defaultCommissionPercent)}% (standard)` : null,
      collab.terms?.trim() ? "+ condiții" : null,
    ].filter(Boolean).join(" ");
    // CD1: oferta nu apare în Colaborare când grupul ei de duplicate are altă reprezentantă.
    const represented = enabled && collab.representative ? `${collaborationRepresentedText(collab.representative.reference)}.` : null;
    const sentence = represented ?? (!collab.offerable && enabled ? "Oferta ajunge la celelalte agenții doar când proprietatea este activă." : enabled ? "Vizibilă altor agenții Habitoo, fără datele proprietarului." : "Neselectat.");
    rows.push(
      row({
        id: "habitoo_collaboration",
        name: COLLABORATION_NAME,
        logos: [`${origin.replace(/\/+$/, "")}/favicon.png`],
        initials: null,
        selected: enabled,
        stateLabel: enabled ? "Activ" : "Inactiv",
        stateTone: enabled ? "published" : "inactive",
        // Un anunț importat din Colaborare nu poate fi oferit mai departe; fără comision, bifarea așteaptă site-ul.
        lock: collab.imported ? COLLABORATION_IMPORT_LOCKED_TEXT : (noRight ?? (!enabled && missing ? COLLABORATION_COMMISSION_ON_SITE : null)),
        note: collab.imported ? null : [sentence, enabled && details ? `${details}.` : null].filter(Boolean).join(" "),
        warning: enabled && missing ? COLLABORATION_COMMISSION_ON_SITE : null,
      }),
    );
  }
  return rows;
}

export type MobileExtraOutcome = { id: MobileExtraId; name: string; saved: boolean; message: string };

/** Ce face fiecare card la salvare; aruncă eroare când nu se salvează. */
export type MobileExtraSavers = Record<MobileExtraId, (enabled: boolean) => Promise<void>>;

const SAVED: Record<MobileExtraId, (name: string, enabled: boolean) => string> = {
  facebook_catalog: (_name, enabled) => (enabled ? "Catalog Facebook: activat" : "Catalog Facebook: dezactivat"),
  [AGENCY_SITE_PORTAL_KEY]: (name, enabled) => `${name}: ${agencySiteStatusLabel(enabled).toLowerCase()}`,
  habitoo_collaboration: (_name, enabled) => (enabled ? "Colaborare Habitoo: ofertă activă" : "Colaborare Habitoo: ofertă retrasă"),
};

/**
 * Aplică bifele cerute de telefon pe cele trei carduri. Doar bifele schimbate se scriu; una nepermisă este refuzată
 * cu motivul de pe card, iar eșecul unui card nu le oprește pe celelalte. Fără cerere (aplicația veche) nu se scrie nimic.
 */
export async function applyMobileExtras(rows: readonly MobileExtraRow[], wanted: readonly { id: string; enabled: boolean }[] | undefined, savers: MobileExtraSavers): Promise<MobileExtraOutcome[]> {
  const outcomes: MobileExtraOutcome[] = [];
  const seen = new Set<string>();
  for (const item of wanted ?? []) {
    if (seen.has(item.id) || !(MOBILE_EXTRA_IDS as readonly string[]).includes(item.id)) continue;
    seen.add(item.id);
    const id = item.id as MobileExtraId;
    const card = rows.find((candidate) => candidate.id === id);
    const fallbackName = id === "facebook_catalog" ? FACEBOOK_CATALOG_NAME : id === "habitoo_collaboration" ? COLLABORATION_NAME : "Site-ul agenției";
    if (!card) {
      if (item.enabled) outcomes.push({ id, name: fallbackName, saved: false, message: `${fallbackName}: nu este disponibil pentru acest anunț.` });
      continue;
    }
    if (item.enabled === card.selected) continue;
    if (card.lock) {
      outcomes.push({ id, name: card.name, saved: false, message: `${card.name}: ${card.lock}` });
      continue;
    }
    try {
      await savers[id](item.enabled);
      outcomes.push({ id, name: card.name, saved: true, message: SAVED[id](card.name, item.enabled) });
    } catch (problem) {
      const reason = problem instanceof Error && problem.message.trim() ? problem.message : "salvarea a eșuat.";
      outcomes.push({ id, name: card.name, saved: false, message: `${card.name}: ${reason}` });
    }
  }
  return outcomes;
}
