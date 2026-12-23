import { statusNote } from "./data";
import type { Property, PropertyListItem } from "./data";
import { counted, whole } from "./home";

// Rules of the Proprietăți list without interface. No React Native imports: they run under `bun test`.

/** What a card needs. The four list fields may be missing while the server is an older version. */
export type PropertyCardData = Pick<Property, "zone" | "area" | "status"> & Partial<Pick<PropertyListItem, "floor" | "portalCount" | "newLeads">>;

/** „etaj 4 din 8” when the label starts with a digit; a word („Parter”, „Mansardă”) stays as it comes. */
export function floorText(floor: string | null | undefined): string | null {
  const label = (floor ?? "").trim();
  if (!label) return null;
  return /^\d/.test(label) ? `etaj ${label}` : label;
}

/** Zone, usable area and floor on one line, only the ones that exist; empty when there is none. */
export function propertyFacts(property: PropertyCardData): string {
  const area = typeof property.area === "number" && property.area > 0 ? `${Math.round(property.area)} m²` : null;
  return [property.zone?.trim() || null, area, floorText(property.floor)].filter(Boolean).join(" · ");
}

export const portalsLabel = (count: number) => `pe ${counted(count, { one: "un portal", many: "portaluri" })}`;
export const newLeadsTagLabel = (count: number) => counted(count, { one: "un lead nou", many: "lead-uri noi" });

export interface PropertyTag {
  key: "portals" | "leads" | "status";
  label: string;
  /** The tint; the colors live once in `lib/theme.ts`. */
  tone: "green" | "copper" | "neutral";
}

/** The small labels of a card, in order: portals, new leads, listing status. Only the ones with something to show. */
export function propertyTags(property: PropertyCardData): PropertyTag[] {
  const tags: PropertyTag[] = [];
  const portals = whole(property.portalCount);
  const leads = whole(property.newLeads);
  const note = statusNote(property.status);
  if (portals > 0) tags.push({ key: "portals", label: portalsLabel(portals), tone: "green" });
  if (leads > 0) tags.push({ key: "leads", label: newLeadsTagLabel(leads), tone: "copper" });
  if (note) tags.push({ key: "status", label: note, tone: "neutral" });
  return tags;
}

/** What a screen reader says for a card: title, zone, price and the labels. */
export function propertyCardLabel(property: PropertyCardData & Pick<Property, "title">, cost: string): string {
  return [property.title, property.zone?.trim() || null, cost, ...propertyTags(property).map((tag) => tag.label)].filter(Boolean).join(", ");
}
