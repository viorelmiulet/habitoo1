/**
 * Asistentul AI unic (bula din colț) — modul pur.
 *
 * Decide doar CE funcție de server existentă primește mesajul și ce sugestii
 * apar pe pagina curentă. Nu atinge providerul, baza de date sau regulile de
 * acces: fiecare funcție de server își păstrează propriile verificări.
 */
import { routeManagerRequest } from "@/lib/ai/agents/manager/intent";
import { agencyQueryFor } from "@/lib/ai/agents/manager/agency-insights";

export const LEGACY_ASSISTANT_PATHS = [
  "/app/ai",
  "/app/ai-crm",
  "/app/ai-manager",
  "/app/ai-marketing",
] as const;

export function isLegacyAssistantPath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "");
  return (LEGACY_ASSISTANT_PATHS as readonly string[]).includes(clean);
}

/** Unde ajunge un link vechi: pagina de pe care s-a venit sau Acasă. */
export function legacyAssistantTarget(lastHref: string | null): string {
  if (!lastHref || !lastHref.startsWith("/app")) return "/app";
  const pathname = lastHref.split(/[?#]/)[0] ?? "";
  return isLegacyAssistantPath(pathname) ? "/app" : lastHref;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PROPERTY_PAGE = new RegExp(`^/app/properties/(${UUID})(?:/|$)`, "i");
const CONTACT_PAGE = new RegExp(`^/app/contacts/(${UUID})(?:/|$)`, "i");
const UUID_ONLY = new RegExp(`^${UUID}$`, "i");

export type AssistantPage = {
  kind: "home" | "property" | "lead" | "contact" | "other";
  propertyId: string | null;
  leadId: string | null;
  contactId: string | null;
};

/** Contextul paginii curente, citit doar din adresă. */
export function assistantPageContext(
  pathname: string,
  search: Record<string, unknown> = {},
): AssistantPage {
  const path = pathname.replace(/\/+$/, "") || "/";
  const base = { propertyId: null, leadId: null, contactId: null };
  if (path === "/app") return { kind: "home", ...base };
  const property = PROPERTY_PAGE.exec(path);
  if (property?.[1]) return { kind: "property", ...base, propertyId: property[1] };
  const contact = CONTACT_PAGE.exec(path);
  if (contact?.[1]) return { kind: "contact", ...base, contactId: contact[1] };
  const lead = search["lead"];
  if (path === "/app/leads" && typeof lead === "string" && UUID_ONLY.test(lead)) {
    return { kind: "lead", ...base, leadId: lead };
  }
  return { kind: "other", ...base };
}

export type AssistantRoute =
  /** Asistentul de conversație (cu istoric). */
  | { kind: "chat" }
  /** Agentul CRM: întrebări și acțiuni propuse, cu aprobare. */
  | { kind: "crm" }
  /** Managerul: planuri cu ACP, promovare și marketing fără proprietate deschisă. */
  | { kind: "manager" }
  /** Texte de marketing pentru proprietatea curentă; nu se salvează. */
  | { kind: "marketing"; contentType: "listing" | "social_post"; channel: "site" | "facebook" }
  /** Verificarea anunțului de pe fișa proprietății (fără apel AI). */
  | { kind: "listing_check" };

export type AssistantSuggestion = { label: string; message: string; route: AssistantRoute };

export const MAX_ASSISTANT_SUGGESTIONS = 4;

/** Sugestiile de deasupra câmpului de mesaj, după pagina curentă (maximum 4). */
export function assistantSuggestions(page: AssistantPage): AssistantSuggestion[] {
  const list: AssistantSuggestion[] =
    page.kind === "home"
      ? [
          { label: "Ce am de făcut azi?", message: "Ce am de făcut azi?", route: { kind: "chat" } },
          {
            label: "Lead-uri fără follow-up",
            message: "Ce lead-uri nu au primit follow-up?",
            route: { kind: "crm" },
          },
        ]
      : page.kind === "property"
        ? [
            {
              label: "Verifică anunțul",
              message: "Verifică anunțul",
              route: { kind: "listing_check" },
            },
            {
              label: "Scrie descriere",
              message: "Scrie un titlu și o descriere pentru această proprietate.",
              route: { kind: "marketing", contentType: "listing", channel: "site" },
            },
            {
              label: "Postare pentru social media",
              message: "Scrie o postare pentru social media pentru această proprietate.",
              route: { kind: "marketing", contentType: "social_post", channel: "facebook" },
            },
          ]
        : page.kind === "lead" || page.kind === "contact"
          ? [
              {
                label: "Propune răspuns",
                message:
                  page.kind === "lead"
                    ? "Propune un răspuns pentru acest lead."
                    : "Propune un răspuns pentru acest client.",
                route: { kind: "crm" },
              },
              {
                label: "Ce proprietăți i se potrivesc?",
                message: "Ce proprietăți i se potrivesc acestui client?",
                route: { kind: "crm" },
              },
            ]
          : [
              {
                label: "Prioritățile mele",
                message: "Care sunt lead-urile mele prioritare azi?",
                route: { kind: "crm" },
              },
              {
                label: "Clienții mei activi",
                message: "Arată-mi clienții mei activi.",
                route: { kind: "crm" },
              },
            ];
  return list.slice(0, MAX_ASSISTANT_SUGGESTIONS);
}

function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const DAILY = /ce\s+am\s+de\s+facut\s+(?:azi|astazi)/;
const SOCIAL = /postare|social|facebook|instagram|hashtag/;
/** Cuvinte care arată o cerere pentru agentul CRM (date de lucru sau o acțiune). */
const CRM_WORK =
  /follow|urmarire|task|sarcin|reamint|creeaz|adaug|programeaz|seteaz|muta|schimba|actualizeaz|noteaz|marcheaz|atribui|propune|potriv|priorit|necontactat|client activ|clientii mei|lead-urile mele|leadurile mele/;

/**
 * Alege funcția de server existentă pentru un mesaj scris liber. Textul este
 * DATĂ: se citesc doar cuvinte-cheie, iar permisiunile rămân ale serverului.
 */
export function routeAssistantMessage(text: string, page: AssistantPage): AssistantRoute {
  const folded = fold(text);
  if (DAILY.test(folded) || agencyQueryFor(text)) return { kind: "chat" };

  const intent = routeManagerRequest(text).intent;
  if (intent === "marketing_content") {
    if (!page.propertyId) return { kind: "manager" };
    return SOCIAL.test(folded)
      ? { kind: "marketing", contentType: "social_post", channel: "facebook" }
      : { kind: "marketing", contentType: "listing", channel: "site" };
  }
  if (
    intent === "property_promotion" ||
    intent === "acp_analysis" ||
    intent === "prospecting_discovery" ||
    intent === "unavailable"
  ) {
    return { kind: "manager" };
  }
  if (intent === "crm_followup") return { kind: "crm" };
  if (page.kind === "lead" || page.kind === "contact") return { kind: "crm" };
  return CRM_WORK.test(folded) ? { kind: "crm" } : { kind: "chat" };
}
