/**
 * Titlul și descrierea propuse de „Completează cu AI” (HA4): se scriu numai din valorile finale verificate și trec
 * prin această verificare înainte să ajungă la agent. Corectează ce se poate (propoziții repetate), restul devine
 * motiv pentru a doua încercare a modelului. Modul pur.
 */
import { buildMarketingFactSheet, validateMarketingFacts } from "@/lib/ai/agents/marketing/facts";
import { plainRo } from "./facts";
import { AUTOFILL_FIELDS } from "./schema";

export type AutofillTextLimits = { titleMin: number; titleMax: number; descriptionMin: number; descriptionMax: number };
export const AUTOFILL_TEXT_LIMITS: AutofillTextLimits = { titleMin: 10, titleMax: 70, descriptionMin: 80, descriptionMax: 1500 };

const PRICE = /\d[\d.,\s]*\s*(?:€|euro\b|eur\b|lei\b|ron\b)|\bpre[țt](?:ul)?\s*(?:de\s*|:\s*)?\d/i;
const PHONE = /(?:\+?4)?0\s*[237]\d(?:[\s.-]?\d){7}\b|\b\d{10}\b/;
const NEIGHBOURHOOD = /\b(metrou\w*|tramvai\w*|autobuz\w*|troleibuz\w*|scoal\w*|scoli\w*|gradinit\w*|lice\w*|universit\w*|spital\w*|policlinic\w*|mall\w*|supermarket\w*|parc(?:ul|uri|urile|ului)?|lac(?:ul|uri|ului)?|padur\w*|plaj\w*|aeroport\w*|gar(?:a|ii)|stadion\w*)\b/g;
const TYPE_WORDS: Record<string, RegExp> = {
  apartment: /\b(?:apartament\w*|penthouse|duplex)\b/, studio: /\b(?:garsonier\w*|studio)\b/, house: /\b(?:casa|case|casei|vila|vile|vilei)\b/,
  land: /\bteren\w*\b/, commercial: /\bspatiu\w* comercial\w*\b/, office: /\bbirou\w*\b/, industrial: /\bhal[ae]\w*\b/,
};
const BOOLEAN_WORDS: Record<string, string> = { balcony: "balcon", bathroom_window: "geam la baie", open_kitchen: "bucătărie deschisă open space", pet_friendly: "animale de companie pet friendly", has_loft: "pod", has_basement: "subsol", has_semi_basement: "demisol", has_attic: "mansardă" };
const COUNT_WORDS: Record<string, string> = { balconies: "balcon", terraces: "terasă", garages: "garaj", parking_spaces: "parcare", bathrooms: "baie" };

/** Fișa de fapte a textelor: valorile finale plus cuvintele agentului, fără preț. */
export function autofillTextFacts(final: Record<string, unknown>, agentText: string) {
  const features: string[] = [];
  for (const [key, value] of Object.entries(final)) {
    const def = AUTOFILL_FIELDS[key];
    if (def?.kind === "multi" && Array.isArray(value)) features.push(...value.filter((v): v is string => typeof v === "string"));
    else if (def?.kind === "select" && typeof value === "string") features.push(value);
    else if (value === true && BOOLEAN_WORDS[key]) features.push(BOOLEAN_WORDS[key]);
    else if (typeof value === "number" && value > 0 && COUNT_WORDS[key]) features.push(COUNT_WORDS[key]);
  }
  const furnishing = final["furnishing"];
  if (typeof furnishing === "string" && furnishing !== "Nemobilat") features.push("mobilat");
  if (final["furnishing"] === "Nemobilat") features.push("nemobilat");
  if (typeof final["renovation_year"] === "number" || final["finish_state"] === "Renovat") features.push("renovat");
  if (Array.isArray(final["heating_systems"]) && final["heating_systems"].some((v) => /central/i.test(String(v)))) features.push("centrală");
  const { price: _price, ...rest } = final;
  return buildMarketingFactSheet({ ...rest, transaction_kind: final["transaction"], description: agentText || null, features });
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

/** Scoate propozițiile repetate, păstrând paragrafele. */
export function withoutRepeatedSentences(text: string): string {
  const seen = new Set<string>();
  return text.split(/\n/).map((line) => sentences(line).filter((s) => {
    const key = plainRo(s).replace(/[^a-z0-9 ]/g, "");
    if (key.length < 12) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(" ")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Motivele pentru care un text nu poate fi propus; listă goală = bun. */
export function generatedTextIssues(kind: "title" | "description", text: string, final: Record<string, unknown>, agentText: string, limits: AutofillTextLimits): string[] {
  const issues: string[] = [];
  const plain = plainRo(text);
  if (kind === "title") {
    if (text.length > limits.titleMax) issues.push(`titlul are ${text.length} caractere; maximum ${limits.titleMax}`);
    if (text.length < limits.titleMin) issues.push(`titlul are ${text.length} caractere; minimum ${limits.titleMin}`);
  } else {
    if (text.length > limits.descriptionMax) issues.push(`descrierea are ${text.length} caractere; maximum ${limits.descriptionMax}`);
    if (text.length < limits.descriptionMin) issues.push(`descrierea are ${text.length} caractere; minimum ${limits.descriptionMin}`);
  }
  if (PRICE.test(text) || (typeof final["price"] === "number" && final["price"] >= 100 && plain.replace(/(\d)[.\s](?=\d{3}\b)/g, "$1").includes(String(final["price"])))) issues.push("conține prețul");
  if (PHONE.test(text)) issues.push("conține un număr de telefon");
  const facts = autofillTextFacts(final, agentText);
  for (const issue of validateMarketingFacts(text, facts).issues) {
    if (issue.severity !== "error" || issue.message.startsWith("Facilitate de zonă")) continue;
    // Suprafața totală și cea a grădinii sunt fapte, chiar dacă fișa de marketing le ține separat.
    if (issue.message.includes("(suprafață)") && (facts.additionalNumbers ?? []).includes(Number(/\d+(?:[.,]\d+)?/.exec(issue.claim)?.[0]?.replace(",", ".")))) continue;
    issues.push(`${issue.message.replace(/\.$/, "")}: „${issue.claim}”`);
  }
  const evidence = plainRo([agentText, ...facts.features, facts.location.city ?? "", facts.location.district ?? ""].join(" | "));
  for (const match of plain.matchAll(NEIGHBOURHOOD)) {
    if (!evidence.includes(match[1]!.slice(0, 4))) issues.push(`facilitate de zonă nespusă de agent: „${match[1]}”`);
  }
  const transaction = final["transaction"];
  if (transaction === "sale" && /\b(?:de inchiriat|inchiriere|chirie)\b/.test(plain)) issues.push("vorbește despre închiriere, dar tranzacția este vânzare");
  if (transaction === "rent" && /\b(?:de vanzare|vanzare|se vinde)\b/.test(plain)) issues.push("vorbește despre vânzare, dar tranzacția este închiriere");
  if (final["furnishing"] === "Nemobilat" && /(?<!ne)\bmobilat\w*/.test(plain.replace(/\bnemobilat\w*/g, ""))) issues.push("spune „mobilat”, dar proprietatea este nemobilată");
  if (typeof final["furnishing"] === "string" && final["furnishing"] !== "Nemobilat" && /\bnemobilat\w*/.test(plain)) issues.push("spune „nemobilat”, dar proprietatea este mobilată");
  const type = typeof final["property_type"] === "string" ? final["property_type"] : null;
  if (type && kind === "title") {
    const own = TYPE_WORDS[type === "villa" ? "house" : type];
    const other = Object.entries(TYPE_WORDS).find(([key, re]) => key !== type && re !== own && re.test(plain));
    if (other && own && !own.test(plain) && !(type === "studio" && other[0] === "apartment")) issues.push("titlul numește alt tip de proprietate decât cel din formular");
  }
  if (kind === "description") {
    const counts = new Map<string, number>();
    for (const m of plain.matchAll(/\b\d+(?:[.,]\d+)?\s*(?:mp|camere|dormitoare|bai)\b/g)) counts.set(m[0], (counts.get(m[0]) ?? 0) + 1);
    for (const [claim, count] of counts) if (count >= 3) issues.push(`repetă „${claim}” de ${count} ori`);
  }
  return [...new Set(issues)];
}
