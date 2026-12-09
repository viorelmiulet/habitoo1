/**
 * Feedul XML PropertyBook v1.4 al unei agenții (server-only): aceleași oferte ca
 * feedul JSON și Kyero pentru același portal, din inventarul comun.
 */
import { loadPortalFeedInventory } from "@/lib/site-feed/inventory.server";
import { readCompleteRows } from "@/lib/site-feed/complete-read.server";
import { agencyLogoFeedUrl, agentPhotoUrl, httpsUrlOrNull, offerUrl } from "@/lib/site-feed/mapper";
import { publicLocation } from "@/lib/geo";
import { propertybookDocument, propertybookListings, type PropertyBookAgency, type PropertyBookBroker } from "./xml";

export type PropertyBookFeedBuild = { xml: string; listings: number; offers: number };
const clean = (v: string | null | undefined) => v?.trim() || null;

export async function buildPropertyBookFeed(input: { organizationId: string; requestUrl: URL | string; portal: string; now?: Date }): Promise<PropertyBookFeedBuild> {
  const inventory = await loadPortalFeedInventory(input);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const orgs = await readCompleteRows((from, to) => supabaseAdmin.from("organizations")
    .select("id, name, email, phone, logo_url, logo_path, material_address, material_email, material_phone")
    .eq("id", input.organizationId).order("id").range(from, to));
  const org = orgs[0];
  if (!org) throw new Error("Agency could not be read");
  const agency: PropertyBookAgency = {
    id: org.id, name: clean(org.name), address: clean(org.material_address),
    email: clean(org.material_email) ?? clean(org.email), phone: clean(org.material_phone) ?? clean(org.phone),
    logo: agencyLogoFeedUrl(org.id, Boolean(clean(org.logo_path)) || Boolean(httpsUrlOrNull(org.logo_url)), inventory.baseUrl),
  };

  const brokers = new Map<string, PropertyBookBroker>();
  const listings: string[] = [];
  for (const p of inventory.rows) {
    const agent = p.assigned_to ? inventory.agentById.get(p.assigned_to) ?? null : null;
    if (agent && !brokers.has(agent.id)) {
      brokers.set(agent.id, { id: agent.id, name: clean(agent.full_name), phone: clean(agent.phone), email: clean(agent.email), agency: org.id, photo: agentPhotoUrl(agent, inventory.baseUrl) });
    }
    const location = publicLocation(p);
    const r = propertybookListings({
      property: p,
      location: { street: location.street, street_number: location.street_number, coords: location.coords ? { lat: location.coords.lat, lng: location.coords.lng } : null },
      images: inventory.imagesByProperty.get(p.id) ?? [],
      url: offerUrl(inventory.publicSiteUrl, p.id, p.public_slug),
      agencyId: org.id,
      brokerId: agent?.id ?? null,
    });
    // Ca la Kyero: o ofertă eligibilă în JSON nu dispare în tăcere din XML.
    if (!r.xml.length || r.warnings.length) throw new Error("PropertyBook inventory cannot be rendered completely");
    listings.push(...r.xml);
  }
  return { xml: propertybookDocument({ generatedAt: input.now ?? new Date(), agency, brokers: [...brokers.values()], listings }), listings: listings.length, offers: inventory.rows.length };
}
