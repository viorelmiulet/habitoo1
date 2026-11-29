/** Selected form facts and visual-only evidence. No writes and no provider imports. */
import { z } from "zod";
import { AUTOFILL_FIELDS } from "@/lib/ai/listing-autofill/schema";
import { extractStatedFacts, plainRo } from "@/lib/ai/listing-autofill/facts";
import { buildMarketingFactSheet, validateMarketingFacts, type MarketingFactIssue, type MarketingFactSheet } from "@/lib/ai/agents/marketing/facts";
import { floorFinishOptions, wallFinishOptions, viewOptions } from "@/lib/property-taxonomy";
import { propertyTypeLabels } from "@/lib/labels";

export type DescriptionValue = string | number | boolean | string[];
export type DescriptionValues = Record<string, DescriptionValue>;
export const DESCRIPTION_MAX_PHOTOS = 20;
export const DESCRIPTION_IMAGE_EDGE = 1024;
export const DESCRIPTION_LENGTHS = { short: 600, medium: 1200, long: 2000 } as const;
export const DESCRIPTION_TONES = { professional: "Profesional", warm: "Cald", premium: "Premium" } as const;
export const DESCRIPTION_FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(AUTOFILL_FIELDS).map(([k, d]) => [k, d.label])),
  title: "Titlu", county: "Județ", features: "Caracteristici", transaction_kind: "Tranzacție", sale_price: "Preț vânzare", rent_price: "Preț închiriere",
};
// No existing description, contacts, IDs, internal notes, agent or portal metadata.
const EXCLUDED_KEYS = new Set(["price", "currency", "transaction"]);
export const DESCRIPTION_KEYS = Object.keys(DESCRIPTION_FIELD_LABELS).filter(k => !EXCLUDED_KEYS.has(k));
const PRIVATE_DEFAULTS = new Set(["address", "sale_price", "rent_price"]);
export const visualOptions = {
  light: ["Lumină naturală", "Încăperi luminoase"],
  finishes: [...floorFinishOptions, ...wallFinishOptions],
  furniture: ["Mobilat", "Mobilată", "Nemobilat", "Nemobilată"],
  view: [...viewOptions],
} as const;
export const descriptionInputSchema = z.object({
  fields: z.record(z.string().max(100), z.union([z.string().max(1000), z.number().finite(), z.boolean(), z.array(z.string().max(200)).max(60)])).refine(v => Object.keys(v).length <= 100),
  selected: z.array(z.string().max(100)).max(100),
  images: z.array(z.object({ mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: z.string().regex(/^[A-Za-z0-9+/=]+$/).max(1_500_000) })).max(DESCRIPTION_MAX_PHOTOS),
  tone: z.enum(["professional", "warm", "premium"]),
  length: z.enum(["short", "medium", "long"]),
  portal: z.object({
    id: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(120),
    titleMax: z.number().int().min(20).max(120), descriptionMax: z.number().int().min(300).max(6000),
    avoidTexts: z.array(z.object({ title: z.string().max(120), description: z.string().max(6000) })).max(30),
    sourceDescription: z.string().max(20000).optional(),
    locationPrecise: z.boolean().optional(),
    development: z.record(z.string().max(100), z.union([z.string().max(20000), z.number().finite(), z.boolean(), z.array(z.string().max(200)).max(60)])).optional(),
  }).optional(),
});
export type DescriptionInput = z.infer<typeof descriptionInputSchema>;
export const descriptionResponseSchema = z.object({
  title: z.string().trim().min(1).max(120), description: z.string().trim().min(1).max(6000),
  visuals: z.array(z.object({ photoIndex: z.number().int().min(0).max(19), kind: z.enum(["light", "finishes", "furniture", "view"]), value: z.string().max(100) })).max(60).default([]),
});
export type DescriptionContent = z.infer<typeof descriptionResponseSchema>;
export type DescriptionResult = { ok: true; content: DescriptionContent; valid: boolean; warnings: string[] } | { ok: false; message: string };

export function descriptionFieldOptions(values: Record<string, unknown>) {
  return DESCRIPTION_KEYS.flatMap(key => {
    const value = values[key];
    if (value == null || value === "" || Array.isArray(value) && !value.length || typeof value === "object" && !Array.isArray(value)) return [];
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean" && !Array.isArray(value)) return [];
    return [{ key, label: DESCRIPTION_FIELD_LABELS[key] ?? key, value: value as DescriptionValue, checked: !PRIVATE_DEFAULTS.has(key) }];
  });
}
export function descriptionValueLabel(key: string, value: DescriptionValue): string {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "Da" : "Nu";
  if (key === "property_type") return propertyTypeLabels[String(value)] ?? String(value);
  if (key === "transaction_kind") return value === "sale" ? "Vânzare" : value === "rent" ? "Închiriere" : "Vânzare și închiriere";
  return String(value);
}
const privacyPatterns = [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i, /(?:\+?40[\s.-]?)?0?7(?:[\s.-]?\d){8}\b/, /\b(?:telefon|contacta|contacteaz|whatsapp|e-mail|email)\b/i, /\b(?:portal|agentie|agenție|imobiliare\.ro|storia|homezz|vrexa|housera|ofera)\b/i];
export function selectedDescriptionFacts(input: Pick<DescriptionInput, "fields" | "selected">): DescriptionValues {
  const selected = new Set(input.selected);
  const out: DescriptionValues = {};
  for (const key of DESCRIPTION_KEYS) {
    const v = input.fields[key];
    if (!selected.has(key) || v == null || v === "" || Array.isArray(v) && !v.length) continue;
    const def = AUTOFILL_FIELDS[key];
    if (def?.options && (Array.isArray(v) ? !v.every(x => def.options?.includes(x)) : typeof v !== "string" || !def.options.includes(v))) continue;
    if (def?.kind === "number" && typeof v !== "number" || def?.kind === "boolean" && typeof v !== "boolean") continue;
    if (typeof v === "string" && privacyPatterns.some(re => re.test(v))) continue;
    out[key] = v;
  }
  if (selected.has("sale_price") && "sale_price" in out && typeof input.fields["sale_currency"] === "string") out["sale_currency"] = input.fields["sale_currency"];
  if (selected.has("rent_price") && "rent_price" in out && typeof input.fields["rent_currency"] === "string") out["rent_currency"] = input.fields["rent_currency"];
  // A selected title is a style reference, not permission to reintroduce unchecked facts.
  if (typeof out["title"] === "string") {
    const base = descriptionFactSheet({ ...out, title: "" }, []);
    if (validateMarketingFacts(out["title"], base).status === "invalid" || descriptionExtraIssues(out["title"], { ...out, title: "" }).length) delete out["title"];
  }
  return out;
}
export function descriptionFacts(input: DescriptionInput): DescriptionValues {
  const facts = selectedDescriptionFacts(input);
  if (!input.portal) return facts;
  // Portal texts never contain prices; imprecise listings never disclose street/number.
  delete facts["sale_price"]; delete facts["sale_currency"]; delete facts["rent_price"]; delete facts["rent_currency"];
  if (input.portal.locationPrecise !== true) delete facts["address"];
  if (input.portal.sourceDescription?.trim()) facts["description"] = input.portal.sourceDescription.trim();
  for (const [key, value] of Object.entries(input.portal.development ?? {})) facts[`development_${key}`] = value;
  return facts;
}
export function descriptionFactSheet(fields: DescriptionValues, visuals: string[]): MarketingFactSheet {
  const labelFacts = typeof fields["floor_label"] === "string" ? extractStatedFacts(fields["floor_label"]) : {};
  const description = [fields["description"], fields["address"]].filter((value): value is string => typeof value === "string").join("\n");
  const row = { ...labelFacts, ...fields, features: visuals, description: description || null };
  const facts = buildMarketingFactSheet(row);
  // Allowed non-numeric form values are evidence, never free text or unchecked values.
  facts.features.push(...Object.entries(fields).flatMap(([k, v]) => k !== "title" && typeof v === "string" ? [v] : []));
  return facts;
}
function descriptionExtraIssues(text: string, fields: DescriptionValues): MarketingFactIssue[] {
  const issue = (claim: string, message: string): MarketingFactIssue => ({ type: "unverifiable_claim", severity: "error", claim, message });
  const issues = privacyPatterns.filter(re => re.test(text)).map(re => issue(re.exec(text)?.[0] ?? "contact", "Textul conține contact, agenție sau portal."));
  const f = extractStatedFacts(text) as Record<string, unknown>;
  for (const [key, value] of Object.entries(f)) {
    if (key === "property_type") {
      if (value === "house" && fields[key] === "villa") continue;
      if (fields[key] !== value) issues.push(issue(String(value), "Tip de proprietate neales sau diferit."));
    } else if (key === "floor" && typeof fields["floor_label"] === "string" && extractStatedFacts(fields["floor_label"]).floor === value) continue;
    else if (key === "rooms" && value === 1 && fields["property_type"] === "studio") continue;
    else if (fields[key] !== value) issues.push(issue(String(value), "Fapt numeric neales sau diferit."));
  }
  if (!("sale_price" in fields) && !("rent_price" in fields) && /\b(?:pret|preț|euro|eur|ron|lei)\b|€/.test(plainRo(text))) issues.push(issue("preț", "Prețul nu a fost ales."));
  if (!("address" in fields) && /\b(?:strada|str\.|bulevard|bd\.|numarul|nr\.)/.test(plainRo(text))) issues.push(issue("adresă", "Adresa exactă nu a fost aleasă."));
  if (/\b(?:cel mai|cea mai|unic pe piata|oportunitate unica|lux absolut|perfect|garantat)\b/.test(plainRo(text))) issues.push(issue("superlativ", "Afirmație neverificabilă."));
  return issues;
}
export function validateDescription(content: DescriptionContent, fields: DescriptionValues, imageCount: number) {
  const visuals = content.visuals.filter(v => v.photoIndex < imageCount && (visualOptions[v.kind] as readonly string[]).includes(v.value)).map(v => v.value);
  const facts = descriptionFactSheet(fields, visuals);
  const text = `${content.title}\n${content.description}`;
  const validation = validateMarketingFacts(text, facts);
  const issues = [...validation.issues, ...descriptionExtraIssues(text, fields)];
  return { valid: !issues.some(i => i.severity === "error"), warnings: [...new Set(issues.map(i => i.message))] };
}
export function applyDescriptionPreview(current: { title: string; description: string }, proposed: Pick<DescriptionContent, "title" | "description">, mode: "replace" | "append") {
  return mode === "replace" ? { title: proposed.title, description: proposed.description } : { title: current.title || proposed.title, description: [current.description.trimEnd(), proposed.description].filter(Boolean).join("\n\n") };
}