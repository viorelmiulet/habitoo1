/**
 * Asistentul AI unic (bula din colț) — modul pur.
 *
 * Orice mesaj scris liber ajunge la același asistent (`chat`); cuvintele din mesaj nu aleg calea. Butoanele de
 * sugestii sunt scurtături: lista zilei, verificarea anunțului și textele de marketing ale proprietății deschise.
 * Nu atinge providerul, baza de date sau regulile de acces: fiecare funcție de server își păstrează verificările.
 */

import type { HabiPresetKey } from "./habi";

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
  /** Habi: un singur asistent, cu istoric, pagina deschisă și toate instrumentele permise utilizatorului. */
  | { kind: "chat"; /** Butonul are un răspuns previzibil: datele se citesc direct, modelul doar formulează. */ preset?: HabiPresetKey }
  /** Scurtătura „Ce am de făcut azi?”: lista de pe Acasă, fără apel la AI. */
  | { kind: "daily" }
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
          { label: "Ce am de făcut azi?", message: "Ce am de făcut azi?", route: { kind: "daily" } },
          {
            label: "Lead-uri fără follow-up",
            message: "Ce lead-uri nu au primit follow-up?",
            route: { kind: "chat", preset: "no_followup" },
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
                route: { kind: "chat" },
              },
              {
                label: "Ce proprietăți i se potrivesc?",
                message: "Ce proprietăți i se potrivesc acestui client?",
                route: { kind: "chat" },
              },
            ]
          : [
              {
                label: "Prioritățile mele",
                message: "Care sunt lead-urile mele prioritare azi?",
                route: { kind: "chat", preset: "priorities" },
              },
              {
                label: "Clienții mei activi",
                message: "Arată-mi clienții mei activi.",
                route: { kind: "chat" },
              },
            ];
  return list.slice(0, MAX_ASSISTANT_SUGGESTIONS);
}

/**
 * Un mesaj scris liber merge mereu la același asistent: textul este DATĂ pentru model, nu o cheie de rutare.
 * Parametrii rămân pentru apelanții existenți.
 */
export function routeAssistantMessage(_text: string, _page: AssistantPage): AssistantRoute {
  return { kind: "chat" };
}
