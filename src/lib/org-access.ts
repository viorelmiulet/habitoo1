// Blocare reală (server-side) a accesului pentru agențiile suspendate, anulate sau arhivate.
// Rulează imediat după validarea tokenului JWT, pe orice server function care
// folosește `requireActiveOrgAuth` în loc de `requireSupabaseAuth`.
import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { expiredAccessMessage } from "@/lib/subscription-expiry";

export type OrgBlockReason =
  | "suspended"
  | "archived"
  | "cancelled"
  | "pending_approval"
  | "expired"
  | "trial_expired";

/** Prefix distinct, ca frontendul să poată afișa o pagină dedicată. */
export const ORG_BLOCKED_CODE = "ORG_ACCESS_BLOCKED";

export const ORG_BLOCKED_MESSAGES: Record<OrgBlockReason, string> = {
  suspended: "Contul agenției tale este suspendat. Contactează administratorul platformei.",
  archived: "Contul agenției tale a fost arhivat. Contactează administratorul platformei.",
  cancelled: "Contul agenției tale a fost anulat. Contactează administratorul platformei.",
  // Fără dată și fără rol cunoscut; cu ele, mesajul vine din `orgBlockedMessage`.
  expired: expiredAccessMessage({ trial: false, expiresAt: null, isAdmin: true }),
  trial_expired: expiredAccessMessage({ trial: true, expiresAt: null, isAdmin: true }),
  pending_approval:
    "Contul agenției tale așteaptă aprobare. Vei primi acces imediat ce este validat.",
};


/** Ce se mai știe despre oprire: data expirării și dacă cel oprit este administratorul agenției. */
export type OrgBlockDetail = { expiresAt?: string | null; isAdmin?: boolean };

/**
 * Mesajul unei opriri. La abonament expirat și la perioadă gratuită încheiată spune data, că datele sunt
 * păstrate și telefonul Habitoo; agentul care nu este administrator află și că trebuie să își anunțe administratorul.
 */
export function orgBlockedMessage(reason: OrgBlockReason, detail: OrgBlockDetail = {}): string {
  if (reason !== "expired" && reason !== "trial_expired") return ORG_BLOCKED_MESSAGES[reason];
  return expiredAccessMessage({ trial: reason === "trial_expired", expiresAt: detail.expiresAt ?? null, isAdmin: detail.isAdmin ?? true });
}

export function orgBlockedError(reason: OrgBlockReason, detail: OrgBlockDetail = {}): Error {
  const error = new Error(`${ORG_BLOCKED_CODE}:${reason}: ${orgBlockedMessage(reason, detail)}`);
  (error as Error & { code?: string; reason?: OrgBlockReason }).code = ORG_BLOCKED_CODE;
  (error as Error & { code?: string; reason?: OrgBlockReason }).reason = reason;
  return error;
}

/** Extrage motivul blocării dintr-o eroare venită de la server, dacă există. */
export function parseOrgBlocked(error: unknown): OrgBlockReason | null {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (!raw.includes(ORG_BLOCKED_CODE)) return null;
  if (raw.includes(":archived")) return "archived";
  if (raw.includes(":cancelled")) return "cancelled";
  if (raw.includes(":pending_approval")) return "pending_approval";
  if (raw.includes(":trial_expired")) return "trial_expired";
  if (raw.includes(":expired")) return "expired";
  return "suspended";
}

export function orgBlockReason(
  org:
    | {
        status?: string | null;
        archived_at?: string | null;
        suspended_reason?: string | null;
      }
    | null
    | undefined,
): OrgBlockReason | null {
  if (!org) return null;
  if (org.archived_at) return "archived";
  if (org.status === "suspended") {
    if (org.suspended_reason === "trial_expired") return "trial_expired";
    return org.suspended_reason === "subscription_expired" ? "expired" : "suspended";
  }
  if (org.status === "cancelled") return "cancelled";
  if (org.status === "pending_approval") return "pending_approval";
  return null;
}


export const requireActiveOrgAuth = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const { assertOrgActive } = await import("@/lib/org-access.server");
    await assertOrgActive((context as { userId: string }).userId);
    return next();
  });
