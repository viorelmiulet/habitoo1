/**
 * Registry-ul de tool-uri Habitoo (Stage 11A — doar citire).
 *
 * Fiecare tool declară: capabilitatea necesară, schema Zod de validare și
 * schema JSON trimisă providerului. Tool-urile distructive nu există în
 * registry, deci modelul nu le poate cere nici măcar prin nume.
 */
import { z } from "zod";
import type { AiCapability } from "../security/permissions";
import type { AiToolDeclaration } from "../providers/types";
import { CRM_ACTION_SCHEMAS } from "../agents/crm/actions";
import { PORTAL_ACTION_SCHEMAS } from "../agents/portal/actions";
import {
  MARKETING_CHANNELS,
  MARKETING_CONTENT_TYPES,
  MARKETING_LENGTHS,
  MARKETING_TONES,
} from "../agents/marketing/channels";

const uuid = z.string().uuid("Identificator invalid.");

const searchLimit = z.number().int().min(1).max(20).optional();

/**
 * Ciorna de marketing salvată după aprobare. Câmpurile de validare și de
 * context sunt completate de server (nu de model): leagă ciorna de datele
 * exacte folosite la generare.
 */
export const MARKETING_DRAFT_SCHEMA = z.object({
  propertyId: uuid,
  channel: z.enum(MARKETING_CHANNELS),
  contentType: z.enum(MARKETING_CONTENT_TYPES),
  tone: z.enum(MARKETING_TONES),
  length: z.enum(MARKETING_LENGTHS),
  title: z.string().max(300).nullable().optional(),
  body: z.string().min(1).max(8000),
  shortVariants: z.array(z.string().max(1000)).max(4).optional(),
  cta: z.string().max(300).nullable().optional(),
  hashtags: z.array(z.string().max(60)).max(10).optional(),
  missingData: z.array(z.object({ field: z.string(), question: z.string() })).max(20).optional(),
  validationStatus: z.enum(["valid", "warning", "invalid"]),
  validationIssues: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
  contextVersion: z.string().max(40),
  contextHash: z.string().max(80),
  contextSnapshot: z.record(z.string(), z.unknown()).optional(),
  provider: z.string().max(40).nullable().optional(),
  model: z.string().max(80).nullable().optional(),
  runId: z.string().uuid().nullable().optional(),
});


export type AiToolName =
  | "search_prospects"
  | "get_prospect"
  | "get_prospecting_run"
  | "list_prospecting_sources"
  | "preview_source"
  | "get_prospect_duplicates"
  | "score_prospect"
  | "create_prospect"
  | "approve_prospect"
  | "reject_prospect"
  | "import_prospect_to_crm"
  | "link_prospect_to_existing_contact"
  | "search_properties"
  | "get_property"
  | "search_clients"
  | "get_client"
  | "search_leads"
  | "get_lead"
  | "get_acp"
  | "get_acp_history"
  | "get_acp_report"
  | "get_comparables"
  | "search_crm_properties"
  | "search_crm_contacts"
  | "search_crm_leads"
  | "search_crm_requests"
  | "get_crm_contact"
  | "get_crm_lead"
  | "get_crm_property"
  | "get_crm_activity_history"
  | "match_client_to_properties"
  | "get_crm_priorities"
  | "create_task"
  | "create_note"
  | "update_lead_status"
  | "assign_lead"
  | "create_property_match"
  | "create_client_property_match"
  | "generate_property_description"
  | "generate_offer_draft"
  | "get_property_marketing_context"
  | "get_property_media_context"
  | "get_existing_listing_text"
  | "get_agency_branding_context"
  | "validate_marketing_facts"
  | "save_marketing_draft"
  | "apply_marketing_draft"
  | "draft_client_message"
  | "find_properties"
  | "get_property_details"
  | "get_property_portals"
  | "list_portal_schedules"
  | "count_portal_listings"
  | "list_agency_portals"
  | "list_activities"
  | "find_developments"
  | "find_contracts"
  | "get_report"
  | "get_agency_insight"
  | "get_today_actions"
  | "get_help"
  | "portal_publish"
  | "portal_withdraw"
  | "portal_schedule"
  | "portal_schedule_cancel";

export type AiToolDefinition = {
  name: AiToolName;
  description: string;
  capability: AiCapability;
  /** Categoria de context pe care o alimentează rezultatul. */
  category: "property" | "client" | "lead" | "acp" | "prospect" | "crm" | "marketing" | "habi" | "portal";

  /**
   * `read` = citire pură; `action` = modifică date CRM și cere OBLIGATORIU
   * aprobare umană explicită înainte de execuție.
   */
  kind: "read" | "action";
  schema: z.ZodTypeAny;
  parameters: Record<string, unknown>;
};

function objectSchema(
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> {
  return { type: "object", properties, required };
}

const PORTAL_PARAMS = {
  propertyIds: { type: "array", items: { type: "string" }, description: "ID-urile anunțurilor numite de utilizator: anunțul deschis sau cele găsite prin instrumente" },
  portals: { type: "array", items: { type: "string" }, description: "Portalurile, cu numele din cerere, așa cum le-a spus utilizatorul: „Storia”, „OLX”, „Imobiliare.ro”, „deal alert”, „cauta.ro”" },
};

/** HP4: publicarea și retragerea primesc și o selecție pe care o rezolvă serverul, în locul unei liste de ID-uri. */
const PORTAL_BATCH_PARAMS = {
  ...PORTAL_PARAMS,
  selection: {
    type: "object",
    description:
      "În locul lui propertyIds, pentru „toate anunțurile…”: serverul găsește singur anunțurile, cu aceleași filtre ca la count_portal_listings. Nu scrii tu ID-uri. „Toate anunțurile publicate pe Storia” = { portal: „Storia”, state: „published” }; „toate anunțurile mele” = { mine: true }.",
    properties: {
      portal: { type: "string", description: "Portalul pe care anunțurile sunt ACUM în starea cerută (de unde le iei), cu numele spus de utilizator. Nu este portalul pe care publici." },
      state: { type: "string", enum: ["published", "unpublished", "error", "in_progress"], description: "Starea pe acel portal; implicit published" },
      mine: { type: "boolean", description: "Numai anunțurile utilizatorului" },
      agentId: { type: "string", description: "Numai anunțurile unui agent" },
      includeDevelopmentUnits: { type: "boolean", description: "Include și unitățile din ansambluri" },
    },
  },
};

export const AI_TOOLS: readonly AiToolDefinition[] = [
  {
    name: "search_properties",
    description:
      "Caută proprietăți din portofoliul agenției după text, oraș, tip, tranzacție sau interval de preț.",
    capability: "read:properties",
    category: "property",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      city: z.string().max(80).optional(),
      propertyType: z.string().max(40).optional(),
      transaction: z.enum(["sale", "rent"]).optional(),
      minPrice: z.number().nonnegative().optional(),
      maxPrice: z.number().nonnegative().optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string", description: "Text liber: titlu, referință, adresă" },
      city: { type: "string" },
      propertyType: { type: "string" },
      transaction: { type: "string", enum: ["sale", "rent"] },
      minPrice: { type: "number" },
      maxPrice: { type: "number" },
      limit: { type: "integer", description: "Maximum 20" },
    }),
  },
  {
    name: "get_property",
    description: "Returnează detaliile unei proprietăți din agenție, după ID.",
    capability: "read:properties",
    category: "property",
    kind: "read",
    schema: z.object({ propertyId: uuid }),
    parameters: objectSchema({ propertyId: { type: "string" } }, ["propertyId"]),
  },
  {
    name: "search_clients",
    description: "Caută clienți/contacte ale agenției după nume, email, telefon sau tip.",
    capability: "read:contacts",
    category: "client",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      type: z.string().max(40).optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string" },
      type: { type: "string" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "get_client",
    description: "Returnează detaliile unui client/contact al agenției, după ID.",
    capability: "read:contacts",
    category: "client",
    kind: "read",
    schema: z.object({ clientId: uuid }),
    parameters: objectSchema({ clientId: { type: "string" } }, ["clientId"]),
  },
  {
    name: "search_leads",
    description: "Caută leaduri ale agenției după text, etapă sau sursă.",
    capability: "read:leads",
    category: "lead",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      stage: z.string().max(40).optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string" },
      stage: { type: "string" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "get_lead",
    description: "Returnează detaliile unui lead al agenției, după ID.",
    capability: "read:leads",
    category: "lead",
    kind: "read",
    schema: z.object({ leadId: uuid }),
    parameters: objectSchema({ leadId: { type: "string" } }, ["leadId"]),
  },
  {
    name: "get_acp",
    description:
      "Returnează cea mai recentă analiză comparativă de piață (ACP) finalizată a unei proprietăți.",
    capability: "read:acp",
    category: "acp",
    kind: "read",
    schema: z.object({ propertyId: uuid }),
    parameters: objectSchema({ propertyId: { type: "string" } }, ["propertyId"]),
  },
  {
    name: "get_acp_history",
    description: "Returnează istoricul versiunilor ACP ale unei proprietăți.",
    capability: "read:acp",
    category: "acp",
    kind: "read",
    schema: z.object({ propertyId: uuid, limit: searchLimit }),
    parameters: objectSchema({ propertyId: { type: "string" }, limit: { type: "integer" } }, [
      "propertyId",
    ]),
  },
  {
    name: "get_acp_report",
    description:
      "Returnează metadatele rapoartelor PDF ale unei analize ACP (versiune, dată, stare). Nu returnează fișierul.",
    capability: "read:acp",
    category: "acp",
    kind: "read",
    schema: z.object({ analysisId: uuid, limit: searchLimit }),
    parameters: objectSchema({ analysisId: { type: "string" }, limit: { type: "integer" } }, [
      "analysisId",
    ]),
  },
  {
    name: "get_comparables",
    description:
      "Returnează comparabilele selectate ale unei analize ACP, cu scor de similaritate și preț ajustat.",
    capability: "read:acp",
    category: "acp",
    kind: "read",
    schema: z.object({ analysisId: uuid, limit: searchLimit }),
    parameters: objectSchema({ analysisId: { type: "string" }, limit: { type: "integer" } }, [
      "analysisId",
    ]),
  },
  /* --------------------- Prospecting: tool-uri de CITIRE -------------------- */
  {
    name: "search_prospects",
    description:
      "Caută oportunități (prospecte) descoperite de agent, după text, oraș, tip vânzător, status sau scor minim.",
    capability: "read:prospecting",
    category: "prospect",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      city: z.string().max(80).optional(),
      sellerType: z.enum(["unknown", "private", "agency", "developer"]).optional(),
      status: z
        .enum(["new", "reviewed", "approved", "imported", "rejected", "duplicate", "expired", "error"])
        .optional(),
      minScore: z.number().min(0).max(100).optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string" },
      city: { type: "string" },
      sellerType: { type: "string", enum: ["unknown", "private", "agency", "developer"] },
      status: { type: "string" },
      minScore: { type: "number" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "get_prospect",
    description: "Returnează detaliile unei oportunități din agenție, după ID.",
    capability: "read:prospecting",
    category: "prospect",
    kind: "read",
    schema: z.object({ prospectId: uuid }),
    parameters: objectSchema({ prospectId: { type: "string" } }, ["prospectId"]),
  },
  {
    name: "get_prospecting_run",
    description: "Returnează starea și contoarele unei rulări de prospectare.",
    capability: "read:prospecting",
    category: "prospect",
    kind: "read",
    schema: z.object({ runId: uuid }),
    parameters: objectSchema({ runId: { type: "string" } }, ["runId"]),
  },
  {
    name: "list_prospecting_sources",
    description: "Listează sursele de prospectare disponibile agenției și starea lor.",
    capability: "read:prospecting",
    category: "prospect",
    kind: "read",
    schema: z.object({ limit: searchLimit }),
    parameters: objectSchema({ limit: { type: "integer" } }),
  },
  {
    name: "preview_source",
    description:
      "Verifică starea unei surse (health check) fără să colecteze date, pentru diagnostic.",
    capability: "read:prospecting",
    category: "prospect",
    kind: "read",
    schema: z.object({ sourceId: uuid }),
    parameters: objectSchema({ sourceId: { type: "string" } }, ["sourceId"]),
  },
  {
    name: "get_prospect_duplicates",
    description: "Returnează oportunitățile din același grup de duplicate.",
    capability: "read:prospecting",
    category: "prospect",
    kind: "read",
    schema: z.object({ prospectId: uuid }),
    parameters: objectSchema({ prospectId: { type: "string" } }, ["prospectId"]),
  },
  {
    name: "score_prospect",
    description:
      "Returnează scorul determinist de oportunitate și explicația lui, exact cum a fost calculat.",
    capability: "read:prospecting",
    category: "prospect",
    kind: "read",
    schema: z.object({ prospectId: uuid }),
    parameters: objectSchema({ prospectId: { type: "string" } }, ["prospectId"]),
  },
  /* ------- Prospecting: tool-uri de ACȚIUNE (numai cu aprobare umană) ------- */
  {
    name: "create_prospect",
    description:
      "Creează manual o oportunitate în agenție. Necesită aprobare umană explicită.",
    capability: "write:prospecting",
    category: "prospect",
    kind: "action",
    schema: z.object({
      title: z.string().min(3).max(240),
      sourceUrl: z.string().url().max(500).optional(),
      city: z.string().max(80).optional(),
      price: z.number().positive().optional(),
      rooms: z.number().int().min(1).max(30).optional(),
      surfaceUseful: z.number().positive().optional(),
      sellerPhone: z.string().max(30).optional(),
      description: z.string().max(4000).optional(),
    }),
    parameters: objectSchema(
      {
        title: { type: "string" },
        sourceUrl: { type: "string" },
        city: { type: "string" },
        price: { type: "number" },
        rooms: { type: "integer" },
        surfaceUseful: { type: "number" },
        sellerPhone: { type: "string" },
        description: { type: "string" },
      },
      ["title"],
    ),
  },
  {
    name: "approve_prospect",
    description: "Marchează o oportunitate ca aprobată. Necesită aprobare umană explicită.",
    capability: "write:prospecting",
    category: "prospect",
    kind: "action",
    schema: z.object({ prospectId: uuid, notes: z.string().max(500).optional() }),
    parameters: objectSchema({ prospectId: { type: "string" }, notes: { type: "string" } }, [
      "prospectId",
    ]),
  },
  {
    name: "reject_prospect",
    description: "Marchează o oportunitate ca respinsă. Necesită aprobare umană explicită.",
    capability: "write:prospecting",
    category: "prospect",
    kind: "action",
    schema: z.object({ prospectId: uuid, notes: z.string().max(500).optional() }),
    parameters: objectSchema({ prospectId: { type: "string" }, notes: { type: "string" } }, [
      "prospectId",
    ]),
  },
  {
    name: "import_prospect_to_crm",
    description:
      "Importă o oportunitate aprobată în CRM (contact + lead), idempotent. Necesită aprobare umană explicită.",
    capability: "write:prospecting",
    category: "prospect",
    kind: "action",
    schema: z.object({ prospectId: uuid }),
    parameters: objectSchema({ prospectId: { type: "string" } }, ["prospectId"]),
  },
  {
    name: "link_prospect_to_existing_contact",
    description:
      "Asociază o oportunitate aprobată unui contact existent, fără a crea un duplicat. Necesită aprobare umană explicită.",
    capability: "write:prospecting",
    category: "prospect",
    kind: "action",
    schema: z.object({ prospectId: uuid, contactId: uuid }),
    parameters: objectSchema({ prospectId: { type: "string" }, contactId: { type: "string" } }, [
      "prospectId",
      "contactId",
    ]),
  },
  /* ------------------- CRM Agent (Stage 14): tool-uri de CITIRE ------------------- */
  {
    name: "search_crm_properties",
    description:
      "Caută proprietăți în CRM cu filtre CRM: text, oraș, tip, tranzacție, camere, preț, status și proprietăți adăugate recent.",
    capability: "read:properties",
    category: "crm",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      city: z.string().max(80).optional(),
      propertyType: z.string().max(40).optional(),
      transaction: z.enum(["sale", "rent"]).optional(),
      status: z.string().max(30).optional(),
      roomsMin: z.number().int().min(1).max(30).optional(),
      roomsMax: z.number().int().min(1).max(30).optional(),
      minPrice: z.number().nonnegative().optional(),
      maxPrice: z.number().nonnegative().optional(),
      createdWithinDays: z.number().int().min(1).max(365).optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string" },
      city: { type: "string" },
      propertyType: { type: "string" },
      transaction: { type: "string", enum: ["sale", "rent"] },
      status: { type: "string" },
      roomsMin: { type: "integer" },
      roomsMax: { type: "integer" },
      minPrice: { type: "number" },
      maxPrice: { type: "number" },
      createdWithinDays: { type: "integer" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "search_crm_contacts",
    description:
      "Caută clienți în CRM după text, tip, status, responsabil sau clienți cu cereri active.",
    capability: "read:contacts",
    category: "crm",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      type: z.string().max(40).optional(),
      status: z.string().max(40).optional(),
      assignedToMe: z.boolean().optional(),
      withActiveRequests: z.boolean().optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string" },
      type: { type: "string" },
      status: { type: "string" },
      assignedToMe: { type: "boolean" },
      withActiveRequests: { type: "boolean" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "search_crm_leads",
    description:
      "Caută leaduri în CRM după text, etapă, sursă (inclusiv „prospecting”), responsabil, zile fără activitate sau lipsa follow-up-ului.",
    capability: "read:leads",
    category: "crm",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      stage: z.string().max(40).optional(),
      source: z.string().max(40).optional(),
      assignedToMe: z.boolean().optional(),
      noActivityDays: z.number().int().min(1).max(365).optional(),
      withoutFollowup: z.boolean().optional(),
      createdWithinDays: z.number().int().min(1).max(365).optional(),
      openOnly: z.boolean().optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string" },
      stage: { type: "string" },
      source: { type: "string", description: "Ex.: prospecting, site, portal" },
      assignedToMe: { type: "boolean" },
      noActivityDays: { type: "integer" },
      withoutFollowup: { type: "boolean" },
      createdWithinDays: { type: "integer" },
      openOnly: { type: "boolean" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "search_crm_requests",
    description:
      "Caută cereri ale clienților (ce caută clientul) după text, tip, oraș, camere, buget sau status.",
    capability: "read:requests",
    category: "crm",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      kind: z.enum(["buy", "rent", "invest"]).optional(),
      city: z.string().max(80).optional(),
      contactId: uuid.optional(),
      roomsMin: z.number().int().min(1).max(30).optional(),
      maxBudget: z.number().nonnegative().optional(),
      status: z.string().max(30).optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string" },
      kind: { type: "string", enum: ["buy", "rent", "invest"] },
      city: { type: "string" },
      contactId: { type: "string" },
      roomsMin: { type: "integer" },
      maxBudget: { type: "number" },
      status: { type: "string" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "get_crm_contact",
    description:
      "Returnează un client cu cererile lui active și leadurile asociate, din agenția utilizatorului.",
    capability: "read:contacts",
    category: "crm",
    kind: "read",
    schema: z.object({ contactId: uuid }),
    parameters: objectSchema({ contactId: { type: "string" } }, ["contactId"]),
  },
  {
    name: "get_crm_lead",
    description:
      "Returnează un lead cu etapa, responsabilul, ultima interacțiune, follow-up-ul planificat și scorul de prioritate calculat determinist.",
    capability: "read:leads",
    category: "crm",
    kind: "read",
    schema: z.object({ leadId: uuid }),
    parameters: objectSchema({ leadId: { type: "string" } }, ["leadId"]),
  },
  {
    name: "get_crm_property",
    description: "Returnează o proprietate cu datele relevante pentru discuția cu clientul.",
    capability: "read:properties",
    category: "crm",
    kind: "read",
    schema: z.object({ propertyId: uuid }),
    parameters: objectSchema({ propertyId: { type: "string" } }, ["propertyId"]),
  },
  {
    name: "get_crm_activity_history",
    description:
      "Returnează istoricul de activități (apeluri, întâlniri, vizionări, taskuri, note) pentru un lead, client sau proprietate.",
    capability: "read:activities",
    category: "crm",
    kind: "read",
    schema: z.object({
      leadId: uuid.optional(),
      contactId: uuid.optional(),
      propertyId: uuid.optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      leadId: { type: "string" },
      contactId: { type: "string" },
      propertyId: { type: "string" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "match_client_to_properties",
    description:
      "Calculează potrivirile dintre cererea unui client și proprietățile agenției, cu scor determinist, criterii îndeplinite și criterii lipsă.",
    capability: "read:properties",
    category: "crm",
    kind: "read",
    schema: z.object({
      contactId: uuid.optional(),
      requestId: uuid.optional(),
      minScore: z.number().min(0).max(100).optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      contactId: { type: "string" },
      requestId: { type: "string" },
      minScore: { type: "number" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "get_crm_priorities",
    description:
      "Returnează leadurile prioritare, cele fără follow-up și cele stagnante, cu scor de prioritate explicabil (calculat determinist de Habitoo).",
    capability: "read:leads",
    category: "crm",
    kind: "read",
    schema: z.object({
      focus: z.enum(["priority", "without_followup", "stagnant"]).optional(),
      days: z.number().int().min(1).max(365).optional(),
      assignedToMe: z.boolean().optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      focus: { type: "string", enum: ["priority", "without_followup", "stagnant"] },
      days: { type: "integer" },
      assignedToMe: { type: "boolean" },
      limit: { type: "integer" },
    }),
  },
  /* ---------- CRM Agent: tool-uri de ACȚIUNE (numai cu aprobare umană) ---------- */
  {
    name: "create_task",
    description:
      "Propune o sarcină sau o programare (apel, întâlnire, vizionare, follow-up) legată de un lead, client sau proprietate. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.create_task,
    parameters: objectSchema(
      {
        leadId: { type: "string" },
        contactId: { type: "string" },
        propertyId: { type: "string" },
        assigneeId: { type: "string" },
        title: { type: "string" },
        dueAt: { type: "string", description: "Data și ora în format ISO" },
        kind: { type: "string", enum: ["task", "call", "meeting", "viewing", "followup"], description: "Felul activității: sarcină (implicit) sau o programare: apel, întâlnire, vizionare, follow-up" },
        priority: { type: "string", enum: ["low", "normal", "high"] },
        description: { type: "string" },
      },
      ["title", "dueAt"],
    ),
  },
  {
    name: "create_note",
    description:
      "Propune o notă în istoricul unui lead, client sau proprietate. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.create_note,
    parameters: objectSchema(
      {
        leadId: { type: "string" },
        contactId: { type: "string" },
        propertyId: { type: "string" },
        title: { type: "string" },
        body: { type: "string" },
      },
      ["title", "body"],
    ),
  },
  {
    name: "update_lead_status",
    description:
      "Propune schimbarea etapei unui lead, cu motiv. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.update_lead_status,
    parameters: objectSchema(
      {
        leadId: { type: "string" },
        stage: { type: "string" },
        reason: { type: "string" },
      },
      ["leadId", "stage"],
    ),
  },
  {
    name: "assign_lead",
    description:
      "Propune alocarea unui lead către un membru al agenției. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.assign_lead,
    parameters: objectSchema(
      { leadId: { type: "string" }, assigneeId: { type: "string" }, reason: { type: "string" } },
      ["leadId", "assigneeId"],
    ),
  },
  {
    name: "create_property_match",
    description:
      "Propune înregistrarea unei potriviri între cererea unui client și o proprietate, ca activitate de urmărire. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.create_property_match,
    parameters: objectSchema(
      { requestId: { type: "string" }, propertyId: { type: "string" }, note: { type: "string" } },
      ["requestId", "propertyId"],
    ),
  },
  {
    name: "create_client_property_match",
    description:
      "Propune înregistrarea unei potriviri între un client și o proprietate, cu motiv. Nu creează o potrivire duplicată. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.create_client_property_match,
    parameters: objectSchema(
      { contactId: { type: "string" }, propertyId: { type: "string" }, reason: { type: "string" } },
      ["contactId", "propertyId"],
    ),
  },
  {
    name: "generate_property_description",
    description:
      "Propune o CIORNĂ de descriere pentru o proprietate, scrisă doar din câmpurile proprietății. Nu înlocuiește descrierea publicată și nu publică nimic. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.generate_property_description,
    parameters: objectSchema(
      {
        propertyId: { type: "string" },
        draft: { type: "string", description: "Textul ciornei, în română" },
        title: { type: "string" },
      },
      ["propertyId", "draft"],
    ),
  },
  {
    name: "generate_offer_draft",
    description:
      "Propune o CIORNĂ de ofertă/anunț pentru o proprietate, opțional pentru un client. Nu publică pe portaluri și nu modifică valorile ACP. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.generate_offer_draft,
    parameters: objectSchema(
      {
        propertyId: { type: "string" },
        contactId: { type: "string" },
        draft: { type: "string", description: "Textul ciornei, în română" },
        title: { type: "string" },
      },
      ["propertyId", "draft"],
    ),
  },
  {
    name: "draft_client_message",
    description:
      "Propune textul unui mesaj pentru un client (lead sau contact), opțional despre o proprietate. După aprobare se salvează ca notă; NU se trimite nimănui. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "crm",
    kind: "action",
    schema: CRM_ACTION_SCHEMAS.draft_client_message,
    parameters: objectSchema(
      {
        leadId: { type: "string" },
        contactId: { type: "string" },
        propertyId: { type: "string" },
        message: { type: "string", description: "Textul mesajului, în română, gata de trimis de către agent" },
      },
      ["message"],
    ),
  },
  /* ---------------- Marketing Agent (Stage 16): citiri + ciorne ---------------- */
  {
    name: "get_property_marketing_context",
    description:
      "Întoarce fișa de fapte a unei proprietăți (suprafețe, camere, etaj, an, preț, zonă, dotări) plus lista datelor care lipsesc. Singura sursă permisă pentru conținutul de marketing.",
    capability: "read:properties",
    category: "marketing",
    kind: "read",
    schema: z.object({ propertyId: uuid }),
    parameters: objectSchema({ propertyId: { type: "string" } }, ["propertyId"]),
  },
  {
    name: "get_property_media_context",
    description:
      "Întoarce numărul de imagini publicabile și textele alternative ale unei proprietăți. Nu întoarce imagini confidențiale.",
    capability: "read:properties",
    category: "marketing",
    kind: "read",
    schema: z.object({ propertyId: uuid }),
    parameters: objectSchema({ propertyId: { type: "string" } }, ["propertyId"]),
  },
  {
    name: "get_existing_listing_text",
    description:
      "Întoarce titlul și descrierea existente ale proprietății, plus ultimele ciorne de marketing.",
    capability: "read:properties",
    category: "marketing",
    kind: "read",
    schema: z.object({ propertyId: uuid }),
    parameters: objectSchema({ propertyId: { type: "string" } }, ["propertyId"]),
  },
  {
    name: "get_agency_branding_context",
    description:
      "Întoarce datele publice de brand ale agenției (nume, oraș, website, contact de marketing), folosite pentru ton și semnătură.",
    capability: "read:properties",
    category: "marketing",
    kind: "read",
    schema: z.object({}),
    parameters: objectSchema({}),
  },
  {
    name: "validate_marketing_facts",
    description:
      "Verifică determinist un text de marketing împotriva datelor reale ale proprietății și întoarce afirmațiile care nu pot fi susținute.",
    capability: "read:properties",
    category: "marketing",
    kind: "read",
    schema: z.object({ propertyId: uuid, text: z.string().min(1).max(8000) }),
    parameters: objectSchema({ propertyId: { type: "string" }, text: { type: "string" } }, [
      "propertyId",
      "text",
    ]),
  },
  {
    name: "save_marketing_draft",
    description:
      "Salvează o CIORNĂ de marketing versionată pentru o proprietate. Nu publică nimic și nu modifică anunțul existent. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "marketing",
    kind: "action",
    schema: MARKETING_DRAFT_SCHEMA,
    parameters: objectSchema(
      {
        propertyId: { type: "string" },
        channel: { type: "string" },
        contentType: { type: "string" },
        tone: { type: "string" },
        length: { type: "string" },
        title: { type: "string" },
        body: { type: "string" },
      },
      ["propertyId", "channel", "contentType", "tone", "length", "body"],
    ),
  },
  {
    name: "apply_marketing_draft",
    description:
      "Aplică o ciornă validată peste titlul și descrierea proprietății. Nu publică pe portaluri. Necesită aprobare umană explicită.",
    capability: "write:crm",
    category: "marketing",
    kind: "action",
    schema: z.object({ propertyId: uuid, draftId: uuid }),
    parameters: objectSchema({ propertyId: { type: "string" }, draftId: { type: "string" } }, [
      "propertyId",
      "draftId",
    ]),
  },
  /* ------ Habi (HA2): citiri cu drepturile utilizatorului, ca ecranul corespunzător ------ */
  {
    name: "find_properties",
    description:
      "Caută anunțurile pe care utilizatorul le vede în lista Proprietăți, după tip, tranzacție, camere, preț, suprafață, zonă, ansamblu, stare sau referință. Tolerează lipsa diacriticelor. Întoarce `total` (câte sunt în total), `inDevelopments` (câte unități din ansambluri nu sunt arătate) și primele rezultate, cu link.",
    capability: "read:properties",
    category: "habi",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      reference: z.string().max(60).optional(),
      propertyType: z.enum(["apartment", "studio", "house", "land", "commercial", "office", "industrial"]).optional(),
      transaction: z.enum(["sale", "rent"]).optional(),
      roomsMin: z.number().int().min(0).max(30).optional(),
      roomsMax: z.number().int().min(0).max(30).optional(),
      minPrice: z.number().nonnegative().optional(),
      maxPrice: z.number().nonnegative().optional(),
      surfaceMin: z.number().nonnegative().optional(),
      surfaceMax: z.number().nonnegative().optional(),
      zone: z.string().max(80).optional(),
      development: z.string().max(120).optional(),
      developmentId: uuid.optional(),
      status: z.enum(["draft", "active", "reserved", "negotiation", "sold", "rented", "expired", "archived"]).optional(),
      mine: z.boolean().optional(),
      includeDevelopmentUnits: z.boolean().optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string", description: "Cuvinte din titlu, adresă sau stradă" },
      reference: { type: "string", description: "Referința anunțului, întreagă sau parțială" },
      propertyType: { type: "string", enum: ["apartment", "studio", "house", "land", "commercial", "office", "industrial"], description: "studio = garsonieră" },
      transaction: { type: "string", enum: ["sale", "rent"], description: "Vânzare sau închiriere. Se pune ori de câte ori întrebarea o arată, inclusiv prin buget: zeci sau sute de mii = vânzare, câteva sute sau mii pe lună = chirie. Fără el, un preț maxim de vânzare aduce și chiriile" },
      roomsMin: { type: "integer" },
      roomsMax: { type: "integer" },
      minPrice: { type: "number" },
      maxPrice: { type: "number" },
      surfaceMin: { type: "number", description: "Suprafața utilă minimă, mp" },
      surfaceMax: { type: "number" },
      zone: { type: "string", description: "Cartier, localitate sau județ" },
      development: { type: "string", description: "Numele ansamblului" },
      developmentId: { type: "string" },
      status: { type: "string", enum: ["draft", "active", "reserved", "negotiation", "sold", "rented", "expired", "archived"], description: "Fără el: toate, în afară de arhivate" },
      mine: { type: "boolean", description: "Doar anunțurile utilizatorului" },
      includeDevelopmentUnits: { type: "boolean", description: "Include și unitățile din ansambluri" },
      limit: { type: "integer", description: "Maximum 20" },
    }),
  },
  {
    name: "get_property_details",
    description:
      "Detaliile unui anunț pe care utilizatorul îl vede: date, descriere, agent responsabil, ansamblu, linkul din Habitoo și linkul public (numai dacă oferta e publică). După ID sau după referință.",
    capability: "read:properties",
    category: "habi",
    kind: "read",
    schema: z.object({ propertyId: uuid.optional(), reference: z.string().max(60).optional() }),
    parameters: objectSchema({ propertyId: { type: "string" }, reference: { type: "string" } }),
  },
  {
    name: "get_property_portals",
    description:
      "Starea unui anunț pe portaluri, ca în fila Publicare: unde e bifat, starea pe fiecare portal, ultima eroare, linkul public de pe portal și ce date lipsesc. Doar citește.",
    capability: "read:portals",
    category: "habi",
    kind: "read",
    schema: z.object({ propertyId: uuid }),
    parameters: objectSchema({ propertyId: { type: "string" } }, ["propertyId"]),
  },
  {
    name: "list_portal_schedules",
    description:
      "Publicările programate pe portaluri pe care utilizatorul le vede: totalul exact și lista, după portal, zi sau interval, parte a zilei, agent, anunț și stare (programată, executată, eșuată cu motiv, anulată). Pentru „azi” și „mâine” trimiți `day`, nu calculezi tu data: instrumentul le socotește pe data României și întoarce data exactă a fiecărei zile. Fiecare rând are referința cu link, portalul și ora României. Singura sursă pentru „ce am programat”, „câte am programate”. Doar citește.",
    capability: "read:portals",
    category: "habi",
    kind: "read",
    schema: z.object({
      portal: z.string().max(60).optional(),
      day: z.enum(["today", "tomorrow"]).optional(),
      from: z.string().max(10).optional(),
      to: z.string().max(10).optional(),
      part: z.enum(["morning", "afternoon", "evening"]).optional(),
      status: z.enum(["scheduled", "executed", "failed", "cancelled", "all"]).optional(),
      mine: z.boolean().optional(),
      agentId: uuid.optional(),
      propertyId: uuid.optional(),
      limit: z.number().int().min(1).max(30).optional(),
    }),
    parameters: objectSchema({
      portal: { type: "string", description: "Numele portalului, cum l-a spus utilizatorul (Storia, OLX, imobiliare). Lipsă = toate portalurile" },
      day: { type: "string", enum: ["today", "tomorrow"], description: "„azi” sau „mâine”, exact cum a spus utilizatorul" },
      from: { type: "string", description: "Prima zi, AAAA-LL-ZZ, numai pentru o dată sau un interval numit explicit" },
      to: { type: "string", description: "Ultima zi, AAAA-LL-ZZ" },
      part: { type: "string", enum: ["morning", "afternoon", "evening"], description: "morning = dimineața" },
      status: { type: "string", enum: ["scheduled", "executed", "failed", "cancelled", "all"], description: "Implicit scheduled = încă programate" },
      mine: { type: "boolean", description: "Doar anunțurile utilizatorului sau programările făcute de el" },
      agentId: { type: "string" },
      propertyId: { type: "string" },
      limit: { type: "integer", description: "Maximum 30 de rânduri pe zi" },
    }),
  },
  {
    name: "count_portal_listings",
    description:
      "Numără dintr-o singură cerere anunțurile pe care utilizatorul le vede, după starea pe un portal: publicate, nepublicate (din care în curs și programate) și cu eroare, cu totalul exact, aceeași definiție ca filtrul Portaluri din lista Proprietăți. Cu `state` și un portal întoarce și primele rânduri din starea cerută. Fără portal: toate portalurile activate. Singura sursă pentru „câte anunțuri am publicate / nepublicate / cu erori pe …”. Doar citește.",
    capability: "read:portals",
    category: "habi",
    kind: "read",
    schema: z.object({
      portal: z.string().max(60).optional(),
      state: z.enum(["published", "unpublished", "in_progress", "error"]).optional(),
      mine: z.boolean().optional(),
      agentId: uuid.optional(),
      includeDevelopmentUnits: z.boolean().optional(),
      limit: z.number().int().min(1).max(20).optional(),
    }),
    parameters: objectSchema({
      portal: { type: "string", description: "Numele portalului, cum l-a spus utilizatorul. Lipsă = toate portalurile activate" },
      state: { type: "string", enum: ["published", "unpublished", "in_progress", "error"], description: "Starea pentru care vrei și primele rânduri" },
      mine: { type: "boolean", description: "Doar anunțurile unde utilizatorul este agentul responsabil" },
      agentId: { type: "string" },
      includeDevelopmentUnits: { type: "boolean", description: "Numără și unitățile din ansambluri" },
      limit: { type: "integer", description: "Maximum 20 de rânduri" },
    }),
  },
  {
    name: "list_agency_portals",
    description:
      "Portalurile activate ale agenției, cu numele lor, inclusiv cele adăugate recent. Singura sursă pentru „ce portaluri am active”, „pe ce portaluri pot publica”. Nu numără anunțuri. Doar citește.",
    capability: "read:portals",
    category: "habi",
    kind: "read",
    schema: z.object({}),
    parameters: objectSchema({}),
  },
  {
    name: "list_activities",
    description:
      "Activitățile și vizionările pe care utilizatorul le vede în Activități și Calendar: pe interval de zile, fel, stare, sau pentru un lead, client ori anunț. Fără interval: de azi înainte. Întoarce totalul și, pentru fiecare, ora pe ora României, agentul, lead-ul și anunțul, cu nume și link.",
    capability: "read:activities",
    category: "habi",
    kind: "read",
    schema: z.object({
      from: z.string().max(40).optional(),
      to: z.string().max(40).optional(),
      kind: z.enum(["call", "meeting", "viewing", "task", "email", "followup", "note"]).optional(),
      status: z.enum(["planned", "done", "cancelled"]).optional(),
      mine: z.boolean().optional(),
      leadId: uuid.optional(),
      contactId: uuid.optional(),
      propertyId: uuid.optional(),
      limit: z.number().int().min(1).max(30).optional(),
    }),
    parameters: objectSchema({
      from: { type: "string", description: "Prima zi, AAAA-LL-ZZ" },
      to: { type: "string", description: "Ultima zi, AAAA-LL-ZZ" },
      kind: { type: "string", enum: ["call", "meeting", "viewing", "task", "email", "followup", "note"], description: "viewing = vizionare" },
      status: { type: "string", enum: ["planned", "done", "cancelled"] },
      mine: { type: "boolean", description: "Doar ale utilizatorului (implicit). false = tot ce vede el" },
      leadId: { type: "string" },
      contactId: { type: "string" },
      propertyId: { type: "string" },
      limit: { type: "integer", description: "Maximum 30" },
    }),
  },
  {
    name: "find_developments",
    description:
      "Ansamblurile pe care utilizatorul le vede, după nume, dezvoltator sau localitate (fără diacritice), cu numărul de unități active și total. Pentru apartamentele unui ansamblu se folosește find_properties cu developmentId.",
    capability: "read:developments",
    category: "habi",
    kind: "read",
    schema: z.object({ query: z.string().max(120).optional(), developmentId: uuid.optional(), limit: searchLimit }),
    parameters: objectSchema({ query: { type: "string" }, developmentId: { type: "string" }, limit: { type: "integer" } }),
  },
  {
    name: "find_contracts",
    description:
      "Contractele pe care utilizatorul le vede, cu starea lor: număr, fel, stare, proprietate, date și câte părți au semnat. Fără date personale ale părților.",
    capability: "read:contracts",
    category: "habi",
    kind: "read",
    schema: z.object({
      query: z.string().max(120).optional(),
      status: z.string().max(40).optional(),
      kind: z.string().max(40).optional(),
      limit: searchLimit,
    }),
    parameters: objectSchema({
      query: { type: "string", description: "Număr, titlu sau proprietate" },
      status: { type: "string", description: "draft, sent, partially_signed, signed, cancelled" },
      kind: { type: "string" },
      limit: { type: "integer" },
    }),
  },
  {
    name: "get_report",
    description:
      "Cifrele din pagina Rapoarte pentru o perioadă: proprietăți active, lead-uri noi, conversie, vândute/închiriate, lead-uri pe surse și etape, activitatea pe agenți. Aceleași calcule ca pagina; nu se recalculează.",
    capability: "read:reports",
    category: "habi",
    kind: "read",
    schema: z.object({
      period: z.enum(["month", "3months", "6months", "year", "custom"]).optional(),
      from: z.string().max(10).optional(),
      to: z.string().max(10).optional(),
      agentId: uuid.optional(),
    }),
    parameters: objectSchema({
      period: { type: "string", enum: ["month", "3months", "6months", "year", "custom"], description: "Implicit ultimele 6 luni" },
      from: { type: "string", description: "Numai la custom: AAAA-LL-ZZ" },
      to: { type: "string" },
      agentId: { type: "string" },
    }),
  },
  {
    name: "get_agency_insight",
    description:
      "Numai pentru administratorul agenției: agenții cu lead-uri neatinse (untouched_leads) sau anunțurile active fără lead-uri luna aceasta (properties_without_leads).",
    capability: "read:agency",
    category: "habi",
    kind: "read",
    schema: z.object({ query: z.enum(["untouched_leads", "properties_without_leads"]) }),
    parameters: objectSchema({ query: { type: "string", enum: ["untouched_leads", "properties_without_leads"] } }, ["query"]),
  },
  {
    name: "get_today_actions",
    description:
      "Lista „Ce am de făcut azi” de pe Acasă: lead-uri de contactat, activități restante, vizionări, potriviri netrimise, anunțuri cu date lipsă, cu motivul fiecăreia.",
    capability: "read:activities",
    category: "habi",
    kind: "read",
    schema: z.object({ limit: searchLimit }),
    parameters: objectSchema({ limit: { type: "integer" } }),
  },
  {
    name: "get_help",
    description:
      "Caută în ghidurile Habitoo cum se face ceva în aplicație („cum adaug o proprietate”, „unde public pe portaluri”). Întoarce pașii din ghidurile potrivite. Dacă nu găsește nimic, nu există documentație despre asta: o a doua căutare cu alte cuvinte nu ajută.",
    capability: "read:help",
    category: "habi",
    kind: "read",
    schema: z.object({ topic: z.string().min(2).max(160) }),
    parameters: objectSchema({ topic: { type: "string" } }, ["topic"]),
  },
  /* ---------- HP1: acțiuni de portal (numai cu aprobare umană) ---------- */
  {
    name: "portal_publish",
    description:
      "Propune publicarea unuia sau mai multor anunțuri pe unul sau mai multe portaluri. Citește singur starea reală (portaluri activate, deja publicat sau programat, ce lipsește din anunț, locuri libere) și răspunde cu propunerea pregătită sau cu ce împiedică publicarea și unde se rezolvă. Pentru multe anunțuri trimiți `selection` în loc de `propertyIds`: rezultă un singur card pentru tot lotul (cel mult 500 de perechi anunț–portal), în care anunțurile cu probleme sunt sărite și numărate pe motive. Nu publică: utilizatorul aprobă.",
    capability: "write:portals",
    category: "portal",
    kind: "action",
    schema: PORTAL_ACTION_SCHEMAS.portal_publish,
    parameters: objectSchema(PORTAL_BATCH_PARAMS, ["portals"]),
  },
  {
    name: "portal_withdraw",
    description:
      "Propune retragerea unuia sau mai multor anunțuri de pe portalurile numite: după aprobare, anunțul dispare de acolo. Citește singur starea reală și spune dacă anunțul nu este publicat pe acel portal. Pentru multe anunțuri trimiți `selection` în loc de `propertyIds` („retrage tot de pe OLX” = selection { portal: „OLX”, state: „published” }, portals [„OLX”]): un singur card pentru tot lotul. Nu retrage: utilizatorul aprobă.",
    capability: "write:portals",
    category: "portal",
    kind: "action",
    schema: PORTAL_ACTION_SCHEMAS.portal_withdraw,
    parameters: objectSchema(PORTAL_BATCH_PARAMS, ["portals"]),
  },
  {
    name: "portal_schedule",
    description:
      "Propune programarea publicării pe portaluri la o dată și o oră, pe ora României (între 5 minute și 90 de zile de acum). „Mâine dimineață la 8” = data de mâine față de „acum” și ora 08:00. Verifică singur starea reală. Un anunț deja programat pe acel portal la altă oră este mutat la ora nouă, cu aceeași aprobare. Nu programează: utilizatorul aprobă.",
    capability: "write:portals",
    category: "portal",
    kind: "action",
    schema: PORTAL_ACTION_SCHEMAS.portal_schedule,
    parameters: objectSchema(
      { ...PORTAL_PARAMS, date: { type: "string", description: "Ziua, pe ora României: AAAA-LL-ZZ" }, time: { type: "string", description: "Ora României: HH:MM" } },
      ["propertyIds", "portals", "date", "time"],
    ),
  },
  {
    name: "portal_schedule_cancel",
    description:
      "Propune anularea publicării programate a unui anunț pe portalurile numite. Verifică singur dacă există o programare. Nu anulează: utilizatorul aprobă.",
    capability: "write:portals",
    category: "portal",
    kind: "action",
    schema: PORTAL_ACTION_SCHEMAS.portal_schedule_cancel,
    parameters: objectSchema(PORTAL_PARAMS, ["propertyIds", "portals"]),
  },
] as const;

const BY_NAME = new Map<string, AiToolDefinition>(AI_TOOLS.map((tool) => [tool.name, tool]));

export function findAiTool(name: string): AiToolDefinition | null {
  return BY_NAME.get(name) ?? null;
}

/** Capabilitatea necesară pentru un tool, sau `null` dacă tool-ul nu există. */
export function aiToolCapability(name: string): AiCapability | null {
  return BY_NAME.get(name)?.capability ?? null;
}

export function isAiActionTool(name: string): boolean {
  return BY_NAME.get(name)?.kind === "action";
}

/**
 * Declarațiile trimise providerului. Implicit doar tool-urile de citire:
 * acțiunile intră în conversație numai când fluxul cere explicit aprobare.
 */
export function aiToolDeclarations(includeActions = false): AiToolDeclaration[] {
  return AI_TOOLS.filter((tool) => includeActions || tool.kind === "read").map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));
}

/**
 * Tool-uri interzise: sursa unică este `security/policy.ts`, aplicată la
 * execuție în `executeAiTool`. Reexportul păstrează importurile existente.
 */
export { AI_FORBIDDEN_TOOL_NAMES } from "../security/policy";

