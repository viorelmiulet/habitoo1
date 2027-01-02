import { z } from "zod";
import type { PortalDefinition } from "./portals/registry";
import { confirmationConfig } from "./portals/portal-confirmation";
import { isActivationNoticePortal } from "./portals/activation-notice";

export type DynamicFeedPortal = {
  slug: string; display_name: string; key_prefix: string; website: string;
  logo_path: string | null; xml_enabled: boolean; propertybook_xml_enabled?: boolean; active: boolean; show_public: boolean;
  integration_mode?: "feed" | "api" | "both" | string;
  public_description?: string | null;
  /**
   * PI2: `portal_confirmation` = cerere cu acord, apoi aprobarea SuperAdmin. AP1: `approval` (și lipsă) = agenția
   * activează singură, pe loc; valoarea salvată și-a păstrat numele vechi.
   */
  activation_mode?: string | null;
  activation_config?: unknown;
  /** PI2: `false` = portal în probe, ascuns agențiilor; lipsă = vizibil. */
  agency_visible?: boolean | null;
};
/** Portalurile pe care le pot vedea agențiile: cele ascunse (în probe) lipsesc din orice listă a lor. */
export const agencyVisiblePortals = <T extends { agency_visible?: boolean | null }>(rows: readonly T[]): T[] => rows.filter((row) => row.agency_visible !== false);
export const dynamicFeedPortalSchema = z.object({
  slug: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/, "Identificatorul trebuie să aibă 2–40 de litere mici, cifre sau cratime."),
  display_name: z.string().trim().min(2).max(100),
  website: z.string().url().max(500).refine(v => new URL(v).protocol === "https:", "Folosește o adresă HTTPS."),
  xml_enabled: z.boolean().default(false), propertybook_xml_enabled: z.boolean().default(false), show_public: z.boolean().default(false),
  logo_path: z.string().regex(/^[a-z][a-z0-9-]{1,39}\/[a-f0-9-]{36}\.(png|jpg|webp|svg)$/).nullable().default(null),
});
/**
 * AP1: cum își activează agenția un portal adăugat din SuperAdmin. Direct, fără aprobare, în afară de portalul cu
 * confirmare (PI2) și de cel la care cererea pleacă pe e-mail către portal (`ACTIVATION_NOTICE_PORTALS`).
 */
export function dynamicActivationMode(row: Pick<DynamicFeedPortal, "slug" | "activation_mode">): "self_service" | "approval" | "portal_confirmation" {
  if (row.activation_mode === "portal_confirmation") return "portal_confirmation";
  return isActivationNoticePortal(row.slug) ? "approval" : "self_service";
}
export function dynamicPortalDefinition(row: DynamicFeedPortal): PortalDefinition {
  return { id: row.slug, display_name: row.display_name,
    description: row.integration_mode === "api" ? `${row.display_name} primește anunțurile numai de la agențiile care îl activează. Administratorul agenției îl activează singur, pe loc.` : `${row.display_name} preia automat anunțurile selectate, agenții și fotografiile din feedul Habitoo.`,
    logo: row.display_name.slice(0, 2).toUpperCase(), status: row.active ? "available" : "disabled",
    activation: dynamicActivationMode(row),
    ...(row.activation_mode === "portal_confirmation" ? { confirmation: confirmationConfig(row.activation_config) } : {}),
    directions: ["habitoo_to_portal"], authentication: ["none"],
    capabilities: ["feed_pull", "test_connection", "update_listing", "withdraw_listing", "sync"],
    receives_leads: true, withdraws_via_feed: true, configuration_schema: { fields: [] },
    website: row.website, dynamic_feed: true, show_public: row.show_public,
    logo_url: row.logo_path ? `/api/public/feed/${row.slug}/logo` : undefined,
    integration_mode: row.integration_mode ?? "feed", public_description: row.public_description?.trim() || null,
  };
}
/** Deterministic slug-derived search; all 676 combinations are considered, uniqueness is also transactional. */
export function chooseFeedPrefix(slug: string, occupied: Iterable<string>): string {
  const taken = new Set(occupied);
  const letters = slug.replace(/[^a-z]/g, "");
  const preferred = `hb${letters.slice(0, 2).padEnd(2, "x")}_`;
  if (!taken.has(preferred)) return preferred;
  const offset = [...slug].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 676, 0);
  for (let i = 0; i < 676; i++) {
    const n = (offset + i) % 676;
    const prefix = `hb${String.fromCharCode(97 + Math.floor(n / 26), 97 + n % 26)}_`;
    if (!taken.has(prefix)) return prefix;
  }
  throw new Error("Nu mai există prefixe disponibile.");
}