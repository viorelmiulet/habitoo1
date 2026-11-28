import type { Tables, TablesInsert } from "@/integrations/supabase/types";

type PropertyRow = Tables<"properties">;

/** Numai identitatea, referința, actorul/datele și identificatorii publici externi se schimbă. */
export const PROPERTY_DUPLICATE_EXCLUDED_FIELDS = [
  "id",
  "created_at",
  "updated_at",
  "created_by",
  "updated_by",
  "reference",
  "published_at",
  "external_id",
] as const satisfies readonly (keyof PropertyRow)[];

/** Copie exactă: statusul, publicarea generală și toate datele descriptive rămân identice. */
export function buildDuplicatedProperty(
  source: PropertyRow,
  input: { id: string; organizationId: string; actorId: string; reference: string | null; now: string },
): TablesInsert<"properties"> {
  const copy = { ...source } as Record<string, unknown>;
  for (const key of PROPERTY_DUPLICATE_EXCLUDED_FIELDS) delete copy[key];

  return {
    ...(copy as TablesInsert<"properties">),
    id: input.id,
    organization_id: input.organizationId,
    created_at: input.now,
    updated_at: input.now,
    created_by: input.actorId,
    updated_by: input.actorId,
    reference: input.reference,
    status: source.status,
    publish_status: source.publish_status,
    published_at: null,
    external_id: null,
  };
}

export function duplicateStoragePath(
  organizationId: string,
  destinationPropertyId: string,
  sourcePath: string,
  fallbackName: string,
) {
  const rawName = sourcePath.split("/").pop() || fallbackName;
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]+/g, "-");
  return `${organizationId}/${destinationPropertyId}/${crypto.randomUUID()}-${safeName}`;
}
