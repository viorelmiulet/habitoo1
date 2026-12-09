/**
 * Construcția feedului XML Kyero pentru BazarulDeCase.ro (server-only).
 * Aceleași oferte ca feedul JSON al portalului: agenția din token, oferte publicate,
 * nearhivate, cu status public și bifate pentru portal (inventarul comun).
 */
import type { PropertyRow } from "@/lib/site-feed/mapper";
import { loadPortalFeedInventory } from "@/lib/site-feed/inventory.server";
import { publicLocation } from "@/lib/geo";
import { BAZARULDECASE_PORTAL, kyeroDocument, kyeroProperties } from "./kyero";

export type KyeroFeedBuild = { xml: string; properties: number; offers: number; warnings: string[] };

const amenities = (p: PropertyRow) => [
  ...new Set([
    ...(p.features ?? []), ...(p.additional_spaces ?? []), ...(p.kitchen_features ?? []), ...(p.metering ?? []),
    ...(p.appliances ?? []), ...(p.building_amenities ?? []), ...(p.street_arrangement ?? []),
    ...(((p as unknown as { views?: string[] }).views) ?? []), ...(p.misc_features ?? []), ...(p.cooling_systems ?? []),
  ]),
];

export async function buildBazarulKyeroFeed(input: { organizationId: string; requestUrl: URL | string; portal?: string }): Promise<KyeroFeedBuild> {
  const inventory = await loadPortalFeedInventory({ organizationId: input.organizationId, requestUrl: input.requestUrl, portal: input.portal ?? BAZARULDECASE_PORTAL });
  const xml: string[] = [];
  const warnings: string[] = [];
  for (const p of inventory.rows) {
    const c = publicLocation(p).coords;
    const r = kyeroProperties({
      property: { ...p, features: amenities(p) },
      images: inventory.imagesByProperty.get(p.id) ?? [],
      agent: p.assigned_to ? inventory.agentById.get(p.assigned_to) ?? null : null,
      coords: c ? { lat: c.lat, lng: c.lng } : null,
    });
    if (!r.xml.length) throw new Error("JSON-eligible offer cannot be rendered in Kyero");
    xml.push(...r.xml);
    warnings.push(...r.warnings);
  }
  // Unsupported data must fail the entire XML, never silently withdraw a JSON-eligible offer.
  if (warnings.length) throw new Error("Kyero inventory cannot be rendered completely");
  return { xml: kyeroDocument(xml), properties: xml.length, offers: inventory.rows.length, warnings };
}
