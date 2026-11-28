import { z } from "zod";
import { stripJsonFence } from "@/lib/ai/agents/marketing/content";
import type { AiGenerateResult, AiGroundingSource } from "@/lib/ai/providers/types";
import { developmentResearchFactSchema, type DevelopmentDescriptionValues, type DevelopmentResearchFact, type DevelopmentResearchSource } from "./schema";

const researchResponseSchema = z.object({ facts: z.array(z.string().trim().min(8).max(500)).max(12) });
const BLOCKED_HOST = /(?:imobiliare\.ro|storia\.|olx\.|homezz|vrexa|housera|ofera|facebook\.|instagram\.|tiktok\.|youtube\.|reddit\.|forum\.)/i;
const AGENCY_OR_PORTAL = /\b(?:agentie|agentii|agenție|agenții|portal imobiliar|imobiliare\.ro|storia|homezz|vrexa|housera|ofera)\b/i;

function normalized(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}
function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}
function hostOf(url: string): string | null {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; }
}
function blockedSource(source: DevelopmentResearchSource): boolean {
  const host = hostOf(source.url);
  return !host || BLOCKED_HOST.test(host) || AGENCY_OR_PORTAL.test(source.title);
}
function strongSource(source: DevelopmentResearchSource, fields: DevelopmentDescriptionValues): boolean {
  if (blockedSource(source)) return false;
  const host = hostOf(source.url) ?? "";
  const website = typeof fields["developer_website"] === "string" ? hostOf(fields["developer_website"]) : null;
  if (website && (host === website || host.endsWith(`.${website}`) || website.endsWith(`.${host}`))) return true;
  if (/(?:\.gov\.|\.edu\.|primaria|transport|metrorex|\bstb\.)/i.test(host)) return true;
  const developer = normalized(typeof fields["developer_name"] === "string" ? String(fields["developer_name"]) : "");
  return developer.length >= 5 && (normalized(source.title).includes(developer) || normalized(host).includes(developer.replace(/[^a-z0-9]/g, "")));
}

/** Prețuri, date de contact, agenții și liste de surse nu sunt conținut acceptat. */
export function developmentTextIssue(text: string): string | null {
  const plain = normalized(text);
  if (/\b(?:pret|cost|tarif)\b|\d[\d\s.,]*\s*(?:eur|euro|lei|ron)\b|[€$]/.test(plain)) return "Textul conține prețuri.";
  if (/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text) || /(?:\+?40[\s.-]?)?0?7(?:[\s.-]?\d){8}\b/.test(text) || /\b(?:telefon|contacta|contacteaz|whatsapp|e-mail|email)\b/i.test(text)) return "Textul conține date de contact.";
  if (AGENCY_OR_PORTAL.test(text)) return "Textul conține o agenție sau un portal.";
  if (/https?:\/\/|www\.|\bsursa\b|\binformatii gasite pe internet\b/i.test(plain)) return "Descrierea nu poate conține surse sau adrese web.";
  return null;
}

/** O valoare publică care contrazice un câmp Habitoo este ignorată, indiferent de sursă. */
export function developmentResearchFactConflicts(text: string, fields: DevelopmentDescriptionValues): boolean {
  const plain = normalized(text);
  const rules: { key: string; pattern: RegExp }[] = [
    { key: "total_units", pattern: /(\d+)\s*(?:de\s+)?(?:unitati|apartamente|locuinte|case)\b/ },
    { key: "buildings_count", pattern: /(\d+)\s*(?:de\s+)?(?:cladiri|blocuri|corpuri de cladire)\b/ },
    { key: "floors_count", pattern: /(\d+)\s*(?:de\s+)?(?:etaje|nivele)\b/ },
  ];
  for (const rule of rules) {
    const expected = numberValue(fields[rule.key]);
    const match = rule.pattern.exec(plain);
    if (expected !== null && match && Number(match[1]) !== expected) return true;
  }
  const delivery = typeof fields["delivery_date"] === "string" ? fields["delivery_date"].slice(0, 4) : "";
  const deliveryMatch = /(?:livrare|finalizare|termen)[^\d]{0,40}(20\d{2})/.exec(plain);
  if (/^20\d{2}$/.test(delivery) && deliveryMatch && deliveryMatch[1] !== delivery) return true;
  const start = typeof fields["construction_start_date"] === "string" ? fields["construction_start_date"].slice(0, 4) : "";
  const startMatch = /(?:inceperea constructiei|constructia a inceput)[^\d]{0,40}(20\d{2})/.exec(plain);
  if (/^20\d{2}$/.test(start) && startMatch && startMatch[1] !== start) return true;
  return false;
}

function acceptedSources(sources: DevelopmentResearchSource[], fields: DevelopmentDescriptionValues): DevelopmentResearchSource[] {
  const unique = [...new Map(sources.filter(source => !blockedSource(source)).map(source => [source.url, source])).values()].slice(0, 6);
  const strong = unique.filter(source => strongSource(source, fields));
  if (strong.length) return strong;
  const hosts = new Set(unique.map(source => hostOf(source.url)).filter(Boolean));
  // O singură sursă slabă nu este suficientă; două domenii independente sunt.
  return hosts.size >= 2 ? unique : [];
}

export function sanitizeDevelopmentResearchFacts(facts: DevelopmentResearchFact[], fields: DevelopmentDescriptionValues): DevelopmentResearchFact[] {
  return facts.flatMap(fact => {
    const checked = developmentResearchFactSchema.safeParse(fact);
    if (!checked.success || developmentTextIssue(fact.text) || developmentResearchFactConflicts(fact.text, fields)) return [];
    const sources = acceptedSources(fact.sources, fields);
    return sources.length ? [{ text: fact.text.trim(), sources }] : [];
  }).slice(0, 12);
}

function supportingSources(raw: string, fact: string, result: AiGenerateResult): AiGroundingSource[] {
  const grounding = result.grounding;
  if (!grounding) return [];
  const position = raw.indexOf(fact);
  const plainFact = normalized(fact);
  const indices = grounding.supports.flatMap(support => {
    const byText = plainFact.length > 0 && normalized(support.text).includes(plainFact);
    const byPosition = position >= 0 && support.startIndex !== null && support.endIndex !== null && support.startIndex <= position && support.endIndex >= position + fact.length;
    return byText || byPosition ? support.sourceIndices : [];
  });
  return [...new Set(indices)].flatMap(index => {
    const source = grounding.sources[index];
    return source ? [source] : [];
  });
}

/** Acceptă numai afirmații legate de grounding; URL-urile inventate de model nu sunt folosite. */
export function parseGroundedDevelopmentResearch(result: AiGenerateResult, fields: DevelopmentDescriptionValues): DevelopmentResearchFact[] {
  let parsed: unknown;
  try { parsed = JSON.parse(stripJsonFence(result.text)); } catch { return []; }
  const checked = researchResponseSchema.safeParse(parsed);
  if (!checked.success) return [];
  const candidates = checked.data.facts.map(text => ({
    text,
    sources: supportingSources(result.text, text, result).map(source => ({ url: source.uri, title: source.title })),
  }));
  return sanitizeDevelopmentResearchFacts(candidates, fields);
}

export function developmentResearchSourceCount(facts: DevelopmentResearchFact[]): number {
  return new Set(facts.flatMap(fact => fact.sources.map(source => source.url))).size;
}
