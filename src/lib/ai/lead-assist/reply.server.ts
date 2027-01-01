/**
 * Citirile și apelurile la model pentru răspunsul la un lead. Anunțul se citește numai cu coloanele publice,
 * alternativele numai din ofertele publicate ale aceleiași agenții, iar ciorna trece prin `repairLeadReply`.
 */
import type { AIProvider, AiGenerateRequest, AiGenerateResult } from "@/lib/ai/providers/types";
import { parseJsonLoose } from "@/lib/ai/listing-autofill/autofill.server";
import { publicOfferLink } from "@/lib/marketing/offer-link";
import { effectiveCommission } from "@/lib/property-commission";
import { formatClientPrice, formatClientSurface, isStudioLike } from "@/lib/property-naming";
import { withRetry, type AiRetryOptions } from "../reliability/retry";
import { fold, sanitizeExtraction, type ExtractedRequest } from "./schema";
import {
  buildLeadExtractRequest, buildLeadReplyRequest, fallbackLeadReply, leadAlternativeName, leadExtractionSchema, leadOfferState,
  leadReplyRetryReasons, repairLeadReply, settleLeadReply,
  type LeadAlternative, type LeadDraftMeta, type LeadReplyInput, type LeadReplyProperty,
} from "./reply";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;

/** Numai coloane publice: proprietarul, notele interne, numărul străzii și comisionul de colaborare nu se citesc. */
export const LEAD_REPLY_COLUMNS = [
  "id,reference,title,description,property_type,category,transaction_kind,status,price,currency,negotiable,price_plus_vat,commission",
  "surface,usable_surface,built_surface,land_surface,total_usable_surface,balcony_surface,terrace_surface,garden_surface",
  "rooms,bedrooms,bathrooms,kitchens,balconies,terraces,floor,floor_label,building_floors,build_year,renovation_year",
  "layout,comfort,furnishing,heating,heating_systems,cooling_systems,utilities,features,appliances,building_amenities,kitchen_features,additional_spaces,misc_features,views",
  "parking,parking_spaces,garages,balcony,pet_friendly,orientation,finish_state,construction_stage,energy_class",
  "city,county,district,street,location_precise,development_id,public_slug,publish_status,deleted_at,archived_at",
  "organizations(public_hidden_by_admin,default_commission_sale,default_commission_rent)",
].join(",");

/** Copiere câmp cu câmp: ce nu este în listă nu ajunge la model, orice ar întoarce citirea. */
export function toLeadReplyProperty(row: Record<string, any>, developmentName: string | null): LeadReplyProperty {
  const agency = row.organizations ?? null;
  const transaction = row.transaction_kind === "rent" ? "rent" : "sale";
  return {
    id: row.id ?? null, reference: row.reference ?? null, title: row.title ?? "", description: row.description ?? null,
    property_type: row.property_type ?? "", category: row.category ?? null, transaction_kind: row.transaction_kind ?? "sale", status: row.status ?? null,
    price: row.price ?? null, currency: row.currency ?? "EUR", negotiable: row.negotiable ?? null, price_plus_vat: row.price_plus_vat ?? null,
    client_commission: effectiveCommission({ commission: row.commission ?? null }, agency, transaction)?.value ?? null,
    surface: row.surface ?? null, usable_surface: row.usable_surface ?? null, built_surface: row.built_surface ?? null, land_surface: row.land_surface ?? null,
    total_usable_surface: row.total_usable_surface ?? null, balcony_surface: row.balcony_surface ?? null, terrace_surface: row.terrace_surface ?? null, garden_surface: row.garden_surface ?? null,
    rooms: row.rooms ?? null, bedrooms: row.bedrooms ?? null, bathrooms: row.bathrooms ?? null, kitchens: row.kitchens ?? null, balconies: row.balconies ?? null, terraces: row.terraces ?? null,
    floor: row.floor ?? null, floor_label: row.floor_label ?? null, building_floors: row.building_floors ?? null, build_year: row.build_year ?? null, renovation_year: row.renovation_year ?? null,
    layout: row.layout ?? null, comfort: row.comfort ?? null, furnishing: row.furnishing ?? null, heating: row.heating ?? null,
    heating_systems: row.heating_systems ?? null, cooling_systems: row.cooling_systems ?? null, utilities: row.utilities ?? null, features: row.features ?? null,
    appliances: row.appliances ?? null, building_amenities: row.building_amenities ?? null, kitchen_features: row.kitchen_features ?? null,
    additional_spaces: row.additional_spaces ?? null, misc_features: row.misc_features ?? null, views: row.views ?? null,
    parking: row.parking ?? null, parking_spaces: row.parking_spaces ?? null, garages: row.garages ?? null, balcony: Boolean(row.balcony), pet_friendly: row.pet_friendly ?? null,
    orientation: row.orientation ?? null, finish_state: row.finish_state ?? null, construction_stage: row.construction_stage ?? null, energy_class: row.energy_class ?? null,
    city: row.city ?? null, county: row.county ?? null, district: row.district ?? null,
    // Strada apare numai când anunțul are locația exactă; numărul nu apare niciodată.
    street: row.location_precise ? row.street ?? null : null,
    development_name: developmentName, deleted_at: row.deleted_at ?? null, archived_at: row.archived_at ?? null,
    public_link: publicOfferLink({ ...row, agencyHidden: Boolean(agency?.public_hidden_by_admin) }),
  };
}

export async function loadLeadReplyProperty(db: Db, organizationId: string, propertyId: string): Promise<LeadReplyProperty | null> {
  const { data: row } = await db.from("properties").select(LEAD_REPLY_COLUMNS).eq("id", propertyId).eq("organization_id", organizationId).maybeSingle();
  if (!row) return null;
  const development = row.development_id
    ? (await db.from("developments").select("name").eq("id", row.development_id).eq("organization_id", organizationId).maybeSingle()).data
    : null;
  return toLeadReplyProperty(row, development?.name ?? null);
}

const ALTERNATIVE_COLUMNS = "id,organization_id,title,property_type,transaction_kind,status,price,currency,rooms,surface,usable_surface,land_surface,city,district,public_slug,publish_status,deleted_at,archived_at,cloned_from_property_id";
const typeGroup = (p: { property_type: string; rooms: number | null }) => (isStudioLike(p) ? "studio" : p.property_type);

/**
 * Cel mult trei oferte publicate ale aceleiași agenții, cu link public, care se potrivesc cu ce a cerut clientul:
 * aceeași tranzacție, același fel de proprietate și aceeași localitate ca anunțul întrebat, iar unde clientul a spus
 * altceva (camere, buget, zonă), cu ce a spus el. Fără potrivire nu se propune nimic.
 */
export async function loadLeadAlternatives(db: Db, organizationId: string, property: LeadReplyProperty, extracted: ExtractedRequest | null): Promise<LeadAlternative[]> {
  if (leadOfferState(property) === "active") return [];
  let query = db.from("properties").select(ALTERNATIVE_COLUMNS)
    .eq("organization_id", organizationId).eq("status", "active").eq("publish_status", "published").is("deleted_at", null)
    .eq("transaction_kind", property.transaction_kind);
  if (property.id) query = query.neq("id", property.id);
  const budget = extracted?.budget_max ?? null;
  const sameCurrency = !extracted?.currency || extracted.currency === property.currency;
  if (typeof property.price === "number" && property.price > 0) {
    query = query.eq("currency", property.currency)
      .gte("price", Math.round(property.price * 0.7))
      .lte("price", budget && sameCurrency ? budget : Math.round(property.price * 1.2));
  }
  const { data, error } = await query.order("price", { ascending: true }).limit(200);
  if (error) return [];
  const cities = (extracted?.cities.length ? extracted.cities : property.city ? [property.city] : []).map(fold);
  const areas = (extracted?.areas ?? []).map(fold);
  const roomsMin = extracted?.rooms_min ?? extracted?.rooms_max ?? (typeGroup(property) === "apartment" ? property.rooms : null);
  const roomsMax = extracted?.rooms_max ?? extracted?.rooms_min ?? (typeGroup(property) === "apartment" ? property.rooms : null);
  const wantedType = extracted?.property_type ?? typeGroup(property);
  const rows = ((data ?? []) as Record<string, any>[]).filter((row) => {
    // Filtrele se aplică din nou în cod: lista nu depinde de ce a întors citirea.
    if (row.organization_id !== organizationId) return false;
    if (row.status !== "active" || row.publish_status !== "published" || row.deleted_at || row.archived_at || row.cloned_from_property_id) return false;
    if (row.transaction_kind !== property.transaction_kind || (property.id && row.id === property.id)) return false;
    if (typeGroup(row as never) !== wantedType && !(wantedType === "apartment" && typeGroup(row as never) === "studio" && roomsMin === 1)) return false;
    if (cities.length && !cities.includes(fold(row.city ?? ""))) return false;
    if (areas.length && !areas.some((a) => fold(row.district ?? "").includes(a))) return false;
    if (typeGroup(row as never) === "apartment" && roomsMin !== null && (Number(row.rooms) < Number(roomsMin) || Number(row.rooms) > Number(roomsMax))) return false;
    return Boolean(publicOfferLink(row));
  });
  const near = (row: Record<string, any>) => (fold(row.district ?? "") === fold(property.district ?? "") && property.district ? 0 : 1);
  const gap = (row: Record<string, any>) => Math.abs(Number(row.price ?? 0) - Number(property.price ?? 0));
  return rows.sort((a, b) => near(a) - near(b) || gap(a) - gap(b)).slice(0, 3).map((row) => {
    const surface = row.property_type === "land" ? row.land_surface : row.usable_surface ?? row.surface;
    return {
      link: publicOfferLink(row)!, name: leadAlternativeName(row as never),
      price: typeof row.price === "number" ? formatClientPrice(row.price, row.currency) : null,
      surface: typeof surface === "number" ? formatClientSurface(surface) : null, district: row.district ?? null, city: row.city ?? null,
    };
  });
}

export type LeadModelUsage = { inputTokens: number | null; outputTokens: number | null; success: boolean; provider: string; model: string; stage: "extract" | "reply" | "reply_retry" };
export type LeadReplyRuntime = {
  /** Modelul standard, pentru răspuns. */
  provider: AIProvider;
  /** Modelul rapid, pentru extragere; fără el se folosește cel standard. */
  extractProvider?: AIProvider | null;
  usage?: (value: LeadModelUsage) => Promise<void>;
  /** Reluarea în aceeași cerere a unui eșec temporar al furnizorului (analiza pornită de agent). */
  retry?: AiRetryOptions;
};

async function call(runtime: LeadReplyRuntime, provider: AIProvider, request: AiGenerateRequest, stage: LeadModelUsage["stage"]): Promise<AiGenerateResult> {
  const result = runtime.retry ? await withRetry(() => provider.generate(request), runtime.retry) : await provider.generate(request);
  await runtime.usage?.({ inputTokens: result.inputTokens ?? null, outputTokens: result.outputTokens ?? null, success: true, provider: provider.id, model: provider.model, stage });
  return result;
}

export type LeadExtraction = { extracted: ExtractedRequest; intent: string; language: string | null; valid: boolean };
const EMPTY: ExtractedRequest = { kind: null, budget_min: null, budget_max: null, currency: null, cities: [], areas: [], rooms_min: null, rooms_max: null, surface_min: null, property_type: null, wants_parking: null, wants_balcony: null, furnished: null, pets_allowed: null, term: null };

/** Primul apel: ce a cerut clientul. Un răspuns nevalid nu oprește scrierea ciornei. */
export async function extractLeadRequest(runtime: LeadReplyRuntime, message: string): Promise<LeadExtraction> {
  if (!message.trim()) return { extracted: { ...EMPTY }, intent: "other", language: null, valid: true };
  const result = await call(runtime, runtime.extractProvider ?? runtime.provider, buildLeadExtractRequest(message), "extract");
  const parsed = leadExtractionSchema.safeParse(parseJsonLoose(result.text));
  if (!parsed.success) return { extracted: { ...EMPTY }, intent: "other", language: null, valid: false };
  return { extracted: sanitizeExtraction(parsed.data.request, message), intent: parsed.data.intent, language: parsed.data.language ?? null, valid: true };
}

export type LeadReplyResult = { draft: string; meta: LeadDraftMeta };

/**
 * Al doilea apel: răspunsul. Verificarea corectează; dacă tot nu este bun, modelul primește motivul și mai încearcă
 * o dată. Textul general apare numai după a doua încercare nepotrivită, cu motivul în `meta.reason`.
 */
export async function writeLeadReply(runtime: LeadReplyRuntime, input: LeadReplyInput): Promise<LeadReplyResult> {
  const base = { v: 1 as const, alternatives: input.alternatives.length, model: runtime.provider.model };
  const first = await call(runtime, runtime.provider, buildLeadReplyRequest(input), "reply");
  const check = repairLeadReply(first.text, input);
  if (check.text && !check.problems.length) {
    return { draft: check.text, meta: { ...base, source: check.fixes.length ? "corrected" : "model", attempts: 1, fixes: check.fixes } };
  }
  const second = await call(runtime, runtime.provider, buildLeadReplyRequest(input, { previous: first.text, reasons: leadReplyRetryReasons(check) }), "reply_retry");
  const again = repairLeadReply(second.text, input);
  const settled = settleLeadReply(again);
  if (settled) return { draft: settled, meta: { ...base, source: "retry", attempts: 2, fixes: again.fixes } };
  const reason = [...new Set([...again.problems.map((p) => p.code), ...again.removed.map((r) => r.code)])].join(",") || "empty";
  return { draft: fallbackLeadReply(input.property, input.history), meta: { ...base, source: "fallback", attempts: 2, fixes: again.fixes, reason } };
}
