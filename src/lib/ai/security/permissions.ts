/**
 * Stratul de permisiuni.
 *
 * Modelul poate CERE un tool. Habitoo decide dacă tool-ul se execută:
 * autentificare → apartenență la agenție → capabilitate de rol → tool permis.
 * Nicio decizie de acces nu este delegată modelului.
 */
import type { AiActor, AiRole } from "../gateway/types";

export const AI_CAPABILITIES = [
  "read:properties",
  "read:contacts",
  "read:leads",
  "read:requests",
  "read:activities",
  "read:acp",
  "read:prospecting",
  "write:prospecting",
  "write:crm",
  "read:developments",
  "read:contracts",
  "read:reports",
  "read:portals",
  "write:portals",
  "read:help",
  "read:agency",
] as const;

export type AiCapability = (typeof AI_CAPABILITIES)[number];

/**
 * Toate rolurile agenției pot citi datele agenției și pot PROPUNE acțiuni CRM;
 * scrierea rămâne condiționată de aprobare umană explicită, iar restricțiile
 * fine (de exemplu alocarea unui lead altcuiva) sunt verificate în executor.
 */
/** Întrebările despre toată agenția (cine are lead-uri neatinse) sunt doar ale administratorului. */
const AGENT_CAPABILITIES = AI_CAPABILITIES.filter((capability) => capability !== "read:agency");

const ROLE_CAPABILITIES: Record<AiRole, readonly AiCapability[]> = {
  agent: AGENT_CAPABILITIES,
  admin: AI_CAPABILITIES,
  superadmin: AI_CAPABILITIES,
};

export function capabilitiesForRole(role: AiRole): readonly AiCapability[] {
  return ROLE_CAPABILITIES[role] ?? [];
}

export type AiToolAuthorization =
  | { allowed: true; capability: AiCapability }
  | {
      allowed: false;
      reason: "unknown_tool" | "missing_organization" | "forbidden";
      message: string;
    };

/**
 * Verifică dacă actorul poate executa tool-ul cerut.
 * `capabilityOf` vine din registry, ca permisiunile să nu depindă de model.
 */
export function authorizeAiTool(
  actor: Partial<AiActor> | null | undefined,
  toolName: string,
  capabilityOf: (name: string) => AiCapability | null,
): AiToolAuthorization {
  const capability = capabilityOf(toolName);
  if (!capability) {
    return {
      allowed: false,
      reason: "unknown_tool",
      message: "Instrumentul cerut nu există.",
    };
  }
  if (!actor?.userId) {
    return {
      allowed: false,
      reason: "forbidden",
      message: "Sesiune invalidă.",
    };
  }
  if (!actor.organizationId) {
    return {
      allowed: false,
      reason: "missing_organization",
      message: "Habi – asistentul AI este disponibil doar utilizatorilor unei agenții.",
    };
  }
  if (!capabilitiesForRole(actor.role ?? "agent").includes(capability)) {
    return {
      allowed: false,
      reason: "forbidden",
      message: "Nu ai permisiunea necesară pentru această informație.",
    };
  }
  return { allowed: true, capability };
}
