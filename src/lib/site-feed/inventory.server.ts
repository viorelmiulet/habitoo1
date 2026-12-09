/**
 * Inventarul comun al feedurilor XML per agenție (Kyero, PropertyBook): aceeași
 * selecție pe portal ca feedul JSON (`selectedPropertyIdsForPortal`), aceleași
 * reguli de publicare, texte per portal, contact de portal și poze cu watermark.
 * Citiri complete; orice eșec oprește documentul, nu îl scurtează.
 */
import { hydratePropertyPortalTexts } from "@/lib/property-portal-texts.server";
import { loadWatermarkFingerprint } from "@/lib/watermark-fingerprint.server";
import { feedUrlsForRequest } from "@/lib/site-feed/config";
import { FEED_PUBLIC_STATUSES, feedImageUrl, isPropertyFeedEligible, isImageFeedEligible, type PropertyImageRow, type PropertyRow } from "@/lib/site-feed/mapper";
import { selectedPropertyIdsForPortal } from "@/lib/site-feed/selection.server";
import { readCompleteRows } from "@/lib/site-feed/complete-read.server";
import { withPortalAgentContacts } from "@/lib/portals/agent-contact.server";

export type FeedInventoryAgent = { id: string; full_name: string | null; email: string | null; phone: string | null; avatar_url: string | null };
export type PortalFeedInventory = {
  baseUrl: string;
  publicSiteUrl: string;
  /** Ofertele eligibile, cele mai recent modificate primele. */
  rows: PropertyRow[];
  /** URL-urile publice ale pozelor publicabile, coperta prima. */
  imagesByProperty: Map<string, string[]>;
  /** Agenții responsabili, cu emailul/telefonul de portal aplicate. */
  agentById: Map<string, FeedInventoryAgent>;
};

export async function loadPortalFeedInventory(input: { organizationId: string; requestUrl: URL | string; portal: string }): Promise<PortalFeedInventory> {
  const url = typeof input.requestUrl === "string" ? new URL(input.requestUrl) : input.requestUrl;
  const { baseUrl, publicSiteUrl } = feedUrlsForRequest(url);
  const empty: PortalFeedInventory = { baseUrl, publicSiteUrl, rows: [], imagesByProperty: new Map(), agentById: new Map() };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const selectedIds = await selectedPropertyIdsForPortal(input.organizationId, input.portal);
  if (!selectedIds.length) return empty;

  let rows: PropertyRow[] = [];
  for (let i = 0; i < selectedIds.length; i += 300) {
    const data = await readCompleteRows((from, to) => supabaseAdmin.from("properties").select("*")
      .eq("organization_id", input.organizationId).in("id", selectedIds.slice(i, i + 300))
      .eq("publish_status", "published").is("deleted_at", null).in("status", [...FEED_PUBLIC_STATUSES]).order("id").range(from, to));
    rows.push(...data.filter(isPropertyFeedEligible));
  }
  rows = await hydratePropertyPortalTexts(supabaseAdmin, input.organizationId, input.portal, rows);
  rows.sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""));
  const ids = rows.map((r) => r.id);
  const agentIds = [...new Set(rows.map((r) => r.assigned_to).filter((v): v is string => !!v))];

  const images: PropertyImageRow[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const data = await readCompleteRows((from, to) => supabaseAdmin.from("property_images").select("*")
      .eq("organization_id", input.organizationId).in("property_id", ids.slice(i, i + 300))
      .eq("include_in_publish", true).eq("is_confidential", false).order("id").range(from, to));
    images.push(...data);
  }
  const agents: FeedInventoryAgent[] = [];
  for (let i = 0; i < agentIds.length; i += 300) {
    agents.push(...await readCompleteRows((from, to) => supabaseAdmin.from("profiles").select("id, full_name, email, phone, avatar_url")
      .eq("organization_id", input.organizationId).in("id", agentIds.slice(i, i + 300)).order("id").range(from, to)));
  }
  // Feedul trimite contactul de portal al agentului, dacă e setat.
  const agentById = new Map((await withPortalAgentContacts(supabaseAdmin, input.portal, agents)).map(a => [a.id, a]));

  const watermark = await loadWatermarkFingerprint(supabaseAdmin, input.organizationId);
  const grouped = new Map<string, PropertyImageRow[]>();
  for (const img of images.filter(isImageFeedEligible)) grouped.set(img.property_id, [...(grouped.get(img.property_id) ?? []), img]);
  const imagesByProperty = new Map<string, string[]>();
  for (const [propertyId, list] of grouped) {
    imagesByProperty.set(propertyId, list
      .sort((a, b) => (a.is_primary === b.is_primary ? (a.position ?? 0) - (b.position ?? 0) : a.is_primary ? -1 : 1))
      .map((img) => feedImageUrl(baseUrl, img.id, watermark)));
  }
  return { baseUrl, publicSiteUrl, rows, imagesByProperty, agentById };
}
