import { z } from "zod";
import { DESCRIPTION_LENGTHS, DESCRIPTION_TONES, visualOptions } from "@/lib/ai/description/schema";

export type DevelopmentDescriptionValue = string | number | boolean | string[];
export type DevelopmentDescriptionValues = Record<string, DevelopmentDescriptionValue>;
export type DevelopmentResearchSource = { url: string; title: string };
export type DevelopmentResearchFact = { text: string; sources: DevelopmentResearchSource[] };

export const DEVELOPMENT_DESCRIPTION_FIELD_LABELS: Record<string, string> = {
  name: "Nume ansamblu",
  developer_name: "Dezvoltator",
  district: "Zonă",
  city: "Localitate",
  county: "Județ",
  street: "Stradă",
  street_number: "Număr",
  status: "Status",
  construction_stage: "Stadiu construcție",
  delivery_date: "Data livrării",
  construction_start_date: "Începerea construcției",
  buildings_count: "Număr clădiri",
  floors_count: "Număr etaje",
  total_units: "Număr total unități",
  area_from: "Suprafață minimă",
  area_to: "Suprafață maximă",
  estate_type: "Tip unități",
  amenities: "Facilități",
  ceiling_height_from_cm: "Înălțime tavan de la (cm)",
  ceiling_height_to_cm: "Înălțime tavan până la (cm)",
  net_area_m2: "Suprafață utilă (m²)",
  number_of_rooms: "Număr de camere",
  remote_services: "Servicii la distanță",
  on_demand: "La cerere",
};
export const DEVELOPMENT_DESCRIPTION_KEYS = Object.keys(DEVELOPMENT_DESCRIPTION_FIELD_LABELS);
const PRIVATE_DEFAULTS = new Set(["street", "street_number"]);

export const developmentResearchFactSchema = z.object({
  text: z.string().trim().min(8).max(500),
  sources: z.array(z.object({
    url: z.string().url().max(2000).refine(value => value.startsWith("https://"), "Sursa trebuie să folosească HTTPS."),
    title: z.string().trim().min(1).max(300),
  })).min(1).max(6),
});
export const developmentDescriptionInputSchema = z.object({
  organizationId: z.string().uuid().optional(),
  fields: z.record(z.string().max(100), z.union([
    z.string().max(1000), z.number().finite(), z.boolean(), z.array(z.string().max(200)).max(60),
  ])).refine(value => Object.keys(value).length <= 100),
  selected: z.array(z.string().max(100)).max(100),
  images: z.array(z.object({
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    base64: z.string().regex(/^[A-Za-z0-9+/=]+$/).max(1_500_000),
  })).max(20),
  tone: z.enum(["professional", "warm", "premium"]),
  length: z.enum(["short", "medium", "long"]),
  research: z.boolean(),
  researchMode: z.enum(["search", "reuse"]).default("search"),
  researchFacts: z.array(developmentResearchFactSchema).max(12).default([]),
});
export type DevelopmentDescriptionInput = z.infer<typeof developmentDescriptionInputSchema>;
export const developmentDescriptionResponseSchema = z.object({
  description: z.string().trim().min(1).max(6000),
  visuals: z.array(z.object({
    photoIndex: z.number().int().min(0).max(19),
    kind: z.enum(["light", "finishes", "furniture", "view"]),
    value: z.string().max(100),
  })).max(60).default([]),
});
export type DevelopmentDescriptionContent = z.infer<typeof developmentDescriptionResponseSchema>;
export type DevelopmentDescriptionResult = {
  ok: true;
  content: DevelopmentDescriptionContent;
  valid: boolean;
  warnings: string[];
  researchFacts: DevelopmentResearchFact[];
  researchMessage: string | null;
} | { ok: false; message: string };

export function developmentDescriptionFieldOptions(values: Record<string, unknown>) {
  return DEVELOPMENT_DESCRIPTION_KEYS.flatMap(key => {
    const value = values[key];
    if (value == null || value === "" || Array.isArray(value) && !value.length || typeof value === "object" && !Array.isArray(value)) return [];
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean" && !Array.isArray(value)) return [];
    return [{ key, label: DEVELOPMENT_DESCRIPTION_FIELD_LABELS[key] ?? key, value: value as DevelopmentDescriptionValue, checked: !PRIVATE_DEFAULTS.has(key) }];
  });
}

export function developmentDescriptionValueLabel(value: DevelopmentDescriptionValue): string {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "Da" : "Nu";
  return String(value);
}

export function selectedDevelopmentDescriptionFacts(input: Pick<DevelopmentDescriptionInput, "fields" | "selected">): DevelopmentDescriptionValues {
  const selected = new Set(input.selected);
  const out: DevelopmentDescriptionValues = {};
  for (const key of DEVELOPMENT_DESCRIPTION_KEYS) {
    const value = input.fields[key];
    if (!selected.has(key) || value == null || value === "" || Array.isArray(value) && !value.length) continue;
    out[key] = value;
  }
  return out;
}

export function developmentResearchContext(fields: Record<string, DevelopmentDescriptionValue>) {
  return Object.fromEntries(["name", "developer_name", "developer_website", "district", "city", "county"]
    .flatMap(key => {
      const value = fields[key];
      return typeof value === "string" && value.trim() ? [[key, value.trim()]] : [];
    }));
}

export { DESCRIPTION_LENGTHS, DESCRIPTION_TONES, visualOptions };
