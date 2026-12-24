import type { IconName } from "@/components/app/Icon";

import { statusNote } from "./data";
import type { Property, PropertyListItem } from "./data";
import { counted, whole } from "./home";

// Rules of the Proprietăți list without interface. No React Native imports: they run under `bun test`.

/** What a card needs. The four list fields may be missing while the server is an older version. */
export type PropertyCardData = Pick<Property, "zone" | "area" | "status"> & Partial<Pick<Property, "title" | "deal">> & Partial<Pick<PropertyListItem, "floor" | "portalCount" | "newLeads" | "hasDescription">>;

/** „etajul 4 din 8” when the label starts with a digit; a word („Parter”, „Mansardă”) stays as it comes. */
export function floorText(floor: string | null | undefined): string | null {
  const label = (floor ?? "").trim();
  if (!label) return null;
  return /^\d/.test(label) ? `etajul ${label}` : label;
}

const DEAL_WORDS: Record<string, string> = { sale: "vânzare", rent: "închiriere" };

/**
 * The quiet line of a card, as the model writes it: usable area, floor and the kind of deal, only the ones that exist.
 * The zone comes first when the title does not already name it.
 */
export function propertyFacts(property: PropertyCardData): string {
  const zone = property.zone?.trim() || null;
  const named = zone !== null && (property.title ?? "").toLowerCase().includes(zone.toLowerCase());
  const area = typeof property.area === "number" && property.area > 0 ? `${Math.round(property.area)} m²` : null;
  const deal = property.deal ? (DEAL_WORDS[property.deal] ?? null) : null;
  return [named ? null : zone, area, floorText(property.floor), deal].filter(Boolean).join(" · ");
}

/** The price as a card writes it: a rent reads „450 € pe lună”. */
export const cardPrice = (cost: string) => cost.replace(" / lună", " pe lună");

export const portalsLabel = (count: number) => `pe ${counted(count, { one: "un portal", many: "portaluri" })}`;
export const newLeadsTagLabel = (count: number) => counted(count, { one: "un lead nou", many: "lead-uri noi" });

export interface PropertyTag {
  key: "portals" | "leads" | "status";
  label: string;
  /** The tint; the colors live once in `lib/theme.ts`. */
  tone: "green" | "copper" | "neutral";
  /** The app's own line icon (components/app/Icon.tsx). */
  icon: IconName;
}

/** The small labels of a card, in order: portals, new leads, listing status. Only the ones with something to show. */
export function propertyTags(property: PropertyCardData): PropertyTag[] {
  const tags: PropertyTag[] = [];
  const portals = whole(property.portalCount);
  const leads = whole(property.newLeads);
  const note = statusNote(property.status);
  if (portals > 0) tags.push({ key: "portals", label: portalsLabel(portals), tone: "green", icon: "globe" });
  if (leads > 0) tags.push({ key: "leads", label: newLeadsTagLabel(leads), tone: "copper", icon: "userplus" });
  // A draft says what it still lacks, as in the model; an older server does not say, and then the label stays short.
  const lacks = property.status === "draft" && property.hasDescription === false ? " · lipsește descrierea" : "";
  if (note) tags.push({ key: "status", label: `${note}${lacks}`, tone: "neutral", icon: "note" });
  return tags;
}

/** What a screen reader says for a card: title, zone, price and the labels. */
export function propertyCardLabel(property: PropertyCardData & Pick<Property, "title">, cost: string): string {
  return [property.title, property.zone?.trim() || null, cost, ...propertyTags(property).map((tag) => tag.label)].filter(Boolean).join(", ");
}
