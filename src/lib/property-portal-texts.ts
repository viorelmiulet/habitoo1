import type { DescriptionInput } from "@/lib/ai/description/schema";

export type PropertyPortalText = { portalKey: string; title: string; description: string; enabled: boolean };
export type PortalTextLimits = { titleMax: number; descriptionMax: number };

/** Limite confirmate în mappere; valorile generale rămân plafonul dialogului existent. */
const LIMITS: Record<string, PortalTextLimits> = {
  storia: { titleMax: 70, descriptionMax: 6000 },
  olx_direct: { titleMax: 150, descriptionMax: 6000 },
  imobiliare_ro: { titleMax: 80, descriptionMax: 6000 },
  romimo: { titleMax: 100, descriptionMax: 6000 },
  imo24: { titleMax: 60, descriptionMax: 2000 },
  zonata: { titleMax: 150, descriptionMax: 4000 },
  homezz: { titleMax: 60, descriptionMax: 5000 },
  vrexa: { titleMax: 100, descriptionMax: 6000 },
  housera: { titleMax: 90, descriptionMax: 6000 },
  homedirect: { titleMax: 150, descriptionMax: 6000 },
  homepitch: { titleMax: 120, descriptionMax: 6000 },
  vumsi: { titleMax: 120, descriptionMax: 6000 },
};
export function portalTextLimits(portalId: string): PortalTextLimits {
  return LIMITS[portalId] ?? { titleMax: 120, descriptionMax: 6000 };
}
export function portalAiTextLimits(portalId: string): PortalTextLimits {
  const limits = portalTextLimits(portalId);
  return { titleMax: Math.min(120, limits.titleMax), descriptionMax: Math.min(6000, limits.descriptionMax) };
}
export function defaultPortalDescriptionLength(portalId: string): DescriptionInput["length"] {
  return portalTextLimits(portalId).descriptionMax < 1200 ? "short" : "medium";
}
export function hasOwnPortalText(text: Pick<PropertyPortalText, "title" | "description"> | undefined): boolean {
  return Boolean(text?.title.trim() || text?.description.trim());
}
export function portalsWithoutOwnText<T extends { portalId: string }>(portals: T[], texts: Record<string, Pick<PropertyPortalText, "title" | "description"> | undefined>): T[] {
  return portals.filter(portal => !hasOwnPortalText(texts[portal.portalId]));
}
export function normalizePortalText(value: string): string {
  return value.trim().toLocaleLowerCase("ro").replace(/\s+/g, " ");
}
export function portalTextDiffers(title: string, description: string, avoidTexts: { title: string; description: string }[]): boolean {
  const candidateTitle = normalizePortalText(title);
  const candidateDescription = normalizePortalText(description);
  return avoidTexts.every(other => candidateTitle !== normalizePortalText(other.title) && candidateDescription !== normalizePortalText(other.description));
}
export function shouldShowPortalTextSuggestion(marked: boolean, dismissed: boolean, selectedPortalCount: number): boolean {
  return marked && !dismissed && selectedPortalCount >= 2;
}
export function portalTextSuggestionKey(propertyId: string): string {
  return `property-portal-text-suggestion:${propertyId}`;
}
export function portalTextDismissedKey(propertyId: string, userId: string): string {
  return `property-portal-text-dismissed:${userId}:${propertyId}`;
}
