import { readCompleteRows } from "./site-feed/complete-read.server";

type PortalTextRow = {
  organization_id: string;
  property_id: string;
  portal_key: string;
  title: string | null;
  description: string | null;
  enabled?: boolean;
};
type PropertyTextRow = {
  id: string;
  organization_id: string;
  title?: string | null;
  description?: string | null;
};
// Accept either the authenticated client (RLS) or the caller's existing admin client.
type PortalTextDb = { from(table: "property_portal_texts"): any };
const BATCH_SIZE = 200;

/** Independent fallback, without mutating the general property or other destinations. */
export function applyPropertyPortalTexts<T extends PropertyTextRow>(
  properties: readonly T[],
  texts: readonly PortalTextRow[],
  organizationId: string,
  portal: string | null,
): T[] {
  const byProperty = new Map(texts
    .filter(text => text.organization_id === organizationId && text.portal_key === portal)
    .map(text => [text.property_id, text]));
  return properties.map(property => {
    const text = property.organization_id === organizationId ? byProperty.get(property.id) : undefined;
    if (!text || text.enabled === false) return property;
    return {
      ...property,
      ...(text.title?.trim() ? { title: text.title } : {}),
      ...(text.description?.trim() ? { description: text.description } : {}),
    };
  });
}

/** One destination, bounded ID batches, complete reads, no per-property queries. */
export async function hydratePropertyPortalTexts<T extends PropertyTextRow>(
  db: PortalTextDb,
  organizationId: string,
  portal: string | null,
  properties: readonly T[],
): Promise<T[]> {
  if (!portal || !properties.length) return [...properties];
  const ids = [...new Set(properties.filter(p => p.organization_id === organizationId).map(p => p.id))];
  const texts: PortalTextRow[] = [];
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    texts.push(...await readCompleteRows<PortalTextRow>((from, to) => db.from("property_portal_texts")
      .select("organization_id,property_id,portal_key,title,description,enabled")
      .eq("organization_id", organizationId).eq("portal_key", portal)
      .in("property_id", ids.slice(i, i + BATCH_SIZE)).order("property_id").range(from, to)));
  }
  return applyPropertyPortalTexts(properties, texts, organizationId, portal);
}

/** Copy descriptive rows only: no selections, publication state or publish-job RPCs. */
export async function clonePropertyPortalTexts(
  db: PortalTextDb,
  organizationId: string,
  sourceId: string,
  destinationId: string,
  actorId: string,
): Promise<void> {
  const texts = await readCompleteRows<PortalTextRow>((from, to) => db.from("property_portal_texts")
    .select("organization_id,property_id,portal_key,title,description,enabled")
    .eq("organization_id", organizationId).eq("property_id", sourceId)
    .order("portal_key").range(from, to));
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const { error } = await db.from("property_portal_texts").insert(texts.slice(i, i + BATCH_SIZE).map(text => ({
      organization_id: organizationId,
      property_id: destinationId,
      portal_key: text.portal_key,
      title: text.title,
      description: text.description,
      enabled: text.enabled !== false,
      created_by: actorId,
      updated_by: actorId,
    })));
    if (error) throw new Error(error.message);
  }
}
