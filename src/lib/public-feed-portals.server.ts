import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { dynamicPortalDefinition, type DynamicFeedPortal } from "./dynamic-feed-portals";
import { confirmationConfig } from "./portals/portal-confirmation";
import { STATIC_PORTALS, PROMOTION_CATALOGS, type PortalDefinition } from "./portals/registry";
/**
 * IM1: definiția publică rămâne cea de până acum; de la un portal cu confirmare ajung pe site numai pașii de activare
 * și rândurile „Bine de știut”, nu și linkul contului, regulile sau limita din panoul agenției.
 */
export type PortalFeedback = { status: boolean; link: boolean };
export function publicPortalDefinition(row: DynamicFeedPortal, feedback?: PortalFeedback): PortalDefinition {
  const { activation_mode, activation_config, ...publicRow } = row;
  // IN2: starea și linkul se promit public numai la portalul care le-a trimis; fără citire, nu se promite nimic.
  const direct: PortalDefinition = { ...dynamicPortalDefinition(publicRow), ...(feedback ? { feedback } : {}) };
  if (activation_mode !== "portal_confirmation") return direct;
  // AP1: un portal cu confirmare nu apare public ca „îl activezi singur”.
  const definition: PortalDefinition = { ...direct, activation: "approval" };
  const { steps, notes } = confirmationConfig(activation_config);
  if (!steps.length && !notes.length) return definition;
  return { ...definition, confirmation: { accountUrl: null, rules: [], listingLimit: null, sectorRequired: false, steps, notes, panelStep: null } };
}
export async function loadPublicDynamicFeedPortals() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Configurația publică lipsește.");
  const db = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => { const headers = new Headers(init?.headers); if (key.startsWith("sb_")) headers.delete("authorization"); headers.set("apikey", key); return fetch(input, { ...init, headers }); } },
  });
  const { data, error } = await db.from("dynamic_feed_portals").select("slug,display_name,key_prefix,website,logo_path,xml_enabled,active,show_public,integration_mode,public_description,activation_mode,activation_config").eq("active", true).eq("show_public", true).eq("agency_visible", true).order("slug");
  if (error) throw new Error("Catalogul public nu poate fi încărcat.");
  const reserved = new Set([...STATIC_PORTALS, ...PROMOTION_CATALOGS].map(p => p.id));
  // O citire eșuată a răspunsurilor nu oprește paginile: textele rămân fără promisiunea stării sau a linkului.
  const sent = await db.rpc("public_partner_portal_feedback");
  if (sent.error) console.error("[public-feed-portals] feedback read failed", sent.error.code);
  const feedback = new Map((sent.data ?? []).map((r) => [r.slug, { status: r.reports_status === true, link: r.reports_link === true }]));
  return (data ?? []).filter(p => !reserved.has(p.slug)).map((p) => publicPortalDefinition(p, feedback.get(p.slug) ?? (sent.error ? undefined : { status: false, link: false })));
}

/** Paginile /integrari/<slug> ale portalurilor din SuperAdmin active și publice; la eroare, niciuna. */
export async function publicDynamicIntegrationPages() {
  const { publicRead } = await import("./public-read");
  const { dynamicIntegrationPages } = await import("./portals/integration-pages");
  return dynamicIntegrationPages(await publicRead("dynamic_public_portals", loadPublicDynamicFeedPortals, []));
}
