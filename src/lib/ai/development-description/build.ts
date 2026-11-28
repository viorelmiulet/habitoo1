import { buildMarketingFactSheet, validateMarketingFacts, type MarketingFactIssue, type MarketingFactSheet } from "@/lib/ai/agents/marketing/facts";
import { developmentTextIssue } from "./research";
import { selectedDevelopmentDescriptionFacts, visualOptions, type DevelopmentDescriptionContent, type DevelopmentDescriptionValues, type DevelopmentResearchFact } from "./schema";

function finite(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
function year(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(20\d{2})/.exec(value);
  return match ? Number(match[1]) : null;
}

export function developmentDescriptionFactSheet(fields: DevelopmentDescriptionValues, research: DevelopmentResearchFact[], visuals: string[]): MarketingFactSheet {
  const additionalNumbers = Object.entries(fields).flatMap(([key, value]) => {
    if (["price_from", "price_to", "price_per_sqm_from"].includes(key)) return [];
    const parsed = finite(value);
    return parsed === null ? [] : [parsed];
  });
  for (const key of ["delivery_date", "construction_start_date"]) {
    const value = year(fields[key]);
    if (value !== null) additionalNumbers.push(value);
  }
  const stringFacts = Object.entries(fields).flatMap(([key, value]) => key !== "name" && typeof value === "string" ? [value] : []);
  const amenities = Array.isArray(fields["amenities"]) ? fields["amenities"] : [];
  const facts = buildMarketingFactSheet({
    property_type: fields["estate_type"] === "houses" ? "house" : fields["estate_type"] === "flats" ? "apartment" : null,
    status: fields["status"] ?? null,
    rooms: finite(fields["number_of_rooms"]),
    building_floors: finite(fields["floors_count"]),
    usable_surface: finite(fields["area_from"]),
    build_year: year(fields["delivery_date"]),
    renovation_year: year(fields["construction_start_date"]),
    city: fields["city"] ?? null,
    county: fields["county"] ?? null,
    district: fields["district"] ?? null,
    features: [...amenities, ...stringFacts, ...visuals],
    description: research.map(fact => fact.text).join("\n"),
    image_count: 0,
  });
  facts.additionalNumbers = [...(facts.additionalNumbers ?? []), ...additionalNumbers];
  return facts;
}

export function validateDevelopmentDescription(content: DevelopmentDescriptionContent, fields: DevelopmentDescriptionValues, research: DevelopmentResearchFact[], imageCount: number) {
  const visuals = content.visuals.filter(item => item.photoIndex < imageCount && (visualOptions[item.kind] as readonly string[]).includes(item.value)).map(item => item.value);
  const facts = developmentDescriptionFactSheet(fields, research, visuals);
  const validation = validateMarketingFacts(content.description, facts);
  const issues: MarketingFactIssue[] = [...validation.issues];
  const unsafe = developmentTextIssue(content.description);
  if (unsafe) issues.push({ type: "unverifiable_claim", severity: "error", claim: unsafe, message: unsafe });
  if (/\b(?:cel mai|cea mai|unic pe piata|oportunitate unica|perfect|garantat)\b/i.test(content.description.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))) {
    issues.push({ type: "unverifiable_claim", severity: "error", claim: "superlativ", message: "Afirmație neverificabilă." });
  }
  return {
    valid: !issues.some(issue => issue.severity === "error"),
    warnings: [...new Set(issues.map(issue => issue.message.replace(/proprietății/g, "ansamblului")))],
  };
}

export function selectedDevelopmentFactsForValidation(input: Parameters<typeof selectedDevelopmentDescriptionFacts>[0]) {
  return selectedDevelopmentDescriptionFacts(input);
}
