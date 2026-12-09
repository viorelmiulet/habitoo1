import { PROMOTION_CATALOGS, STATIC_PORTALS } from "@/lib/portals/registry";

/** Portals defined in code can never be deleted from SuperAdmin, even when they also have a catalog row. */
export function isBuiltinPortal(slug: string): boolean {
  return [...STATIC_PORTALS, ...PROMOTION_CATALOGS].some(p => p.id === slug);
}

export type PartnerPortalDeletionSummary = {
  api_keys: number;
  index_keys: number;
  webhooks: number;
  agencies: number;
  listings: number;
};

const FIELDS = ["api_keys", "index_keys", "webhooks", "agencies", "listings"] as const;

export function parseDeletionSummary(value: unknown): PartnerPortalDeletionSummary {
  const row = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const out = {} as PartnerPortalDeletionSummary;
  for (const field of FIELDS) out[field] = Number(row[field] ?? 0) || 0;
  return out;
}

export const PORTAL_DELETE_SUMMARY_LABELS: Record<keyof PartnerPortalDeletionSummary, string> = {
  api_keys: "Chei API",
  index_keys: "Chei de index",
  webhooks: "Webhook-uri",
  agencies: "Agenții activate",
  listings: "Anunțuri selectate",
};
