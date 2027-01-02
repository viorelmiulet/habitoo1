/**
 * Server functions Habitoo AI (Stage 11A).
 *
 * Interfața nu vorbește niciodată direct cu providerul: trimite un mesaj aici,
 * iar AI Gateway rulează pe server. Actorul (utilizator, agenție, rol) este
 * reconstruit server-side din baza de date — clientul nu îl poate influența.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { AI_MAX_MESSAGE_CHARS, AI_RATE_LIMITS } from "./usage/limits";
import { AI_TOOLS } from "./tools/registry";
import { HABI_PRESET_KEYS } from "./assistant/habi";
import {
  AI_NOT_CONFIGURED,
  AI_NOT_CONFIGURED_MESSAGE,
  emptyAiResponse,
  type AIResponse,
  type AiActor,
  type AiRole,
} from "./gateway/types";
import { aiFeatureDisabledMessage, type AiFeatureKey } from "./features/keys";

type AuthContext = { userId: string };

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Actorul verificat: agenția și rolul vin din baza de date, nu din request. */
async function resolveActor(userId: string): Promise<AiActor | null> {
  const admin = await loadAdmin();
  const { data: profile } = await admin
    .from("profiles")
    .select("organization_id")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.organization_id) return null;

  const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", userId);
  const { activeRoles } = await import("@/lib/workspace.server");
  // Rolul de platformă al unui cont care are și agenție contează numai în spațiul platformei (DU1).
  const list = await activeRoles(userId, (roles ?? []).map((row) => String(row.role)));
  const role: AiRole = list.includes("superadmin")
    ? "superadmin"
    : list.includes("admin")
      ? "admin"
      : "agent";

  return { userId, organizationId: profile.organization_id, role };
}

const AI_FEATURE: AiFeatureKey = "ai_assistant";

/** Mesajul de indisponibilitate când agenția nu are funcția activată. */
async function aiFeatureBlocked(organizationId: string): Promise<string | null> {
  const { isAiFeatureEnabled } = await import("./features/features.server");
  return (await isAiFeatureEnabled(organizationId, AI_FEATURE))
    ? null
    : aiFeatureDisabledMessage(AI_FEATURE);
}

export type AiStatus = {
  configured: boolean;
  provider: string;
  providerLabel: string;
  model: string | null;
  runtime: string;
  plannedProviders: string[];
  providers: {
    id: string;
    role: "primary" | "fallback";
    model: string;
    configured: boolean;
    models?: { fast: string; standard: string };
  }[];
  /** Funcția este activată de administratorul platformei pentru agenția ta. */
  featureEnabled: boolean;
  message: string;
  tools: { name: string; description: string }[];
  limits: {
    perUserMinute: number;
    perUserHour: number;
    perOrganizationHour: number;
    maxMessageChars: number;
  };
  usage: {
    requestsLast24h: number;
    requestsLast30d: number;
    inputTokens30d: number | null;
    outputTokens30d: number | null;
    failures30d: number;
  } | null;
};

const PROVIDER_LABELS: Record<string, string> = {
  mistral: "Mistral",
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic",
};

/** Starea AI pentru pagina de setări. Nu returnează niciodată chei sau erori brute. */
export const getAiStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<AiStatus> => {
    const { userId } = context as AuthContext;
    const { aiProviderStatus } = await import("./providers/registry.server");
    const status = await aiProviderStatus();
    const actor = await resolveActor(userId);
    const featureEnabled = actor ? !(await aiFeatureBlocked(actor.organizationId)) : false;

    const base: AiStatus = {
      configured: status.configured,
      provider: status.provider,
      providerLabel: PROVIDER_LABELS[status.provider] ?? status.provider,
      model: status.configured ? status.model : null,
      runtime: "mastra",
      plannedProviders: status.plannedProviders.map((id) => PROVIDER_LABELS[id] ?? id),
      providers: status.providers,
      featureEnabled,
      message: !featureEnabled
        ? aiFeatureDisabledMessage(AI_FEATURE)
        : status.configured
          ? "Habi – asistentul AI este configurat."
          : AI_NOT_CONFIGURED_MESSAGE,
      tools: AI_TOOLS.map((tool) => ({ name: tool.name, description: tool.description })),
      limits: {
        perUserMinute: AI_RATE_LIMITS.perUserMinute.limit,
        perUserHour: AI_RATE_LIMITS.perUserHour.limit,
        perOrganizationHour: AI_RATE_LIMITS.perOrganizationHour.limit,
        maxMessageChars: AI_MAX_MESSAGE_CHARS,
      },
      usage: null,
    };

    if (!actor) return base;

    const admin = await loadAdmin();
    const since30d = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
    const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data } = await admin
      .from("ai_usage_events")
      .select("input_tokens,output_tokens,success,created_at")
      .eq("organization_id", actor.organizationId)
      .gte("created_at", since30d)
      .limit(2000);

    const rows = data ?? [];
    return {
      ...base,
      usage: {
        requestsLast24h: rows.filter((row) => row.created_at >= since24h).length,
        requestsLast30d: rows.length,
        inputTokens30d: rows.reduce((sum, row) => sum + (row.input_tokens ?? 0), 0),
        outputTokens30d: rows.reduce((sum, row) => sum + (row.output_tokens ?? 0), 0),
        failures30d: rows.filter((row) => row.success === false).length,
      },
    };
  });

const sendSchema = z.object({
  message: z
    .string()
    .min(1)
    .max(AI_MAX_MESSAGE_CHARS + 1),
  conversationId: z.string().uuid().nullable().optional(),
  propertyId: z.string().uuid().nullable().optional(),
  /** Pagina deschisă: lead-ul sau contactul din a cărui fișă s-a scris mesajul, ori Acasă. */
  leadId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
  home: z.boolean().optional(),
  /** Butonul de sugestii apăsat: „Ce am de făcut azi?” (lista de pe Acasă, fără apel la AI) sau unul cu date citite direct. */
  shortcut: z.enum(["daily", ...HABI_PRESET_KEYS]).nullable().optional(),
  /** Identificatorul ales de ecran pentru o conversație nouă: aceeași cerere retrimisă continuă aceeași conversație. */
  newConversationId: z.string().uuid().nullable().optional(),
});

/** Trimite un mesaj către Habi – un singur asistent pentru orice mesaj scris liber. */
export const sendAiMessage = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => sendSchema.parse(data))
  .handler(async ({ data, context }): Promise<AIResponse> => {
    const { userId } = context as AuthContext;
    const { chatTurnForUser } = await import("./assistant/cores.server");
    return chatTurnForUser(context.supabase, userId, data);
  });

export type AiConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
};

/** Conversațiile utilizatorului curent, din agenția lui. */
export const listAiConversations = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<AiConversationSummary[]> => {
    const { userId } = context as AuthContext;
    const { chatConversationsForUser } = await import("./assistant/cores.server");
    return chatConversationsForUser(userId);
  });

export type AiConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  sources: { type: string; id: string; label: string }[];
  /** Eroarea afișată în locul unui răspuns. */
  failed?: boolean;
  /** Răspuns oprit de utilizator. */
  stopped?: boolean;
};

/** Mesajele unei conversații proprii. Un ID din altă agenție nu returnează nimic. */
export const getAiConversation = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ conversationId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<AiConversationMessage[]> => {
    const { userId } = context as AuthContext;
    const { chatConversationForUser } = await import("./assistant/cores.server");
    return chatConversationForUser(userId, data.conversationId);
  });

/** Șterge o conversație proprie, cu mesajele ei. */
export const deleteAiConversation = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ conversationId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; message: string }> => {
    const { userId } = context as AuthContext;
    const { deleteChatConversationForUser } = await import("./assistant/cores.server");
    return deleteChatConversationForUser(userId, data.conversationId);
  });

/* ------------------------------------------------------------------ *
 * Workflow-uri (habitooDiagnosticWorkflow): start, suspend, resume.  *
 * ------------------------------------------------------------------ */

export type AiWorkflowRun = import("./workflows/runtime.server").WorkflowRunView;

export type AiWorkflowResult = { ok: true; run: AiWorkflowRun } | { ok: false; message: string };

const startWorkflowSchema = z.object({
  question: z.string().min(1).max(AI_MAX_MESSAGE_CHARS),
  propertyId: z.string().uuid().nullable().optional(),
});

/** Pornește fluxul de diagnostic; se oprește la pasul de aprobare umană. */
export const startAiWorkflow = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => startWorkflowSchema.parse(data))
  .handler(async ({ data, context }): Promise<AiWorkflowResult> => {
    const { userId } = context as AuthContext;
    const actor = await resolveActor(userId);
    if (!actor) {
      return { ok: false, message: "Habi – asistentul AI este disponibil doar utilizatorilor unei agenții." };
    }
    const blocked = await aiFeatureBlocked(actor.organizationId);
    if (blocked) return { ok: false, message: blocked };
    const { startDiagnosticWorkflow } = await import("./workflows/runtime.server");
    return startDiagnosticWorkflow(actor, {
      question: data.question,
      propertyId: data.propertyId ?? null,
    });
  });

/** Reia fluxul suspendat după decizia utilizatorului (aprobat/respins). */
export const resumeAiWorkflow = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) =>
    z.object({ runId: z.string().uuid(), approved: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }): Promise<AiWorkflowResult> => {
    const { userId } = context as AuthContext;
    const actor = await resolveActor(userId);
    if (!actor) {
      return { ok: false, message: "Habi – asistentul AI este disponibil doar utilizatorilor unei agenții." };
    }
    const blocked = await aiFeatureBlocked(actor.organizationId);
    if (blocked) return { ok: false, message: blocked };
    const { resumeDiagnosticWorkflow } = await import("./workflows/runtime.server");
    return resumeDiagnosticWorkflow(actor, data.runId, data.approved);
  });

/** Rulările proprii, cu starea persistată (supraviețuiesc restartului). */
export const listAiWorkflows = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<AiWorkflowRun[]> => {
    const { userId } = context as AuthContext;
    const actor = await resolveActor(userId);
    if (!actor) return [];
    if (await aiFeatureBlocked(actor.organizationId)) return [];
    const { listDiagnosticWorkflows } = await import("./workflows/runtime.server");
    return listDiagnosticWorkflows(actor);
  });
