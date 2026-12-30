/**
 * Memoria de conversație a lui Habi — separată explicit de starea workflow-urilor.
 *
 * Fiecare schimb se salvează în `ai_messages`: mesajul utilizatorului înainte de apelul la AI (ca să rămână și când
 * apelul eșuează), răspunsul după. Fiecare rând se scrie singur: o inserare cu mai multe rânduri pune NULL în coloanele
 * care lipsesc dintr-un rând, iar `tool_calls`, `context_used` și `sources` nu acceptă NULL. Nicio eroare de salvare nu
 * este ignorată și niciuna nu ascunde răspunsul.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/integrations/supabase/types";
import { AI_HISTORY_MESSAGES } from "../usage/limits";
import { truncateAiToolCall, type AiActor, type AiSource, type AiToolCallRecord } from "../gateway/types";
import { savedOrReported, reportAiWriteFailure } from "../reliability/saved";
import { AI_HISTORY_LOAD_MESSAGES, parseAiSources } from "./history";
import { HABI_CONVERSATION_TITLE } from "@/lib/habi/habi-texts";

export const AI_MEMORY_MODE = "short_term_conversation" as const;

/** Avertismentul arătat lângă răspuns când schimbul nu a putut fi salvat. */
export const AI_MEMORY_SAVE_WARNING = "Mesajul nu a putut fi salvat în istoricul conversației.";

type Admin = SupabaseClient<Database>;

async function loadAdmin(): Promise<Admin> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/**
 * Marcajul din `context_used` al unui rând care nu este un răspuns, ci eroarea afișată în locul lui: utilizatorul îl
 * vede în conversație, dar nu intră în istoricul trimis modelului și nu oprește reluarea aceleiași întrebări.
 */
export const AI_MESSAGE_FAILED = "error";

/** Marcajul unui răspuns oprit de utilizator: textul scris până la oprire. Rămâne în istoric, dar nu ține loc de răspuns întreg. */
export const AI_MESSAGE_STOPPED = "stopped";

export type StoredAiMessage = { id: string; role: "user" | "assistant"; content: string; createdAt: string; sources: AiSource[]; failed?: boolean; stopped?: boolean; /** Instrumentele chemate pentru acest răspuns (MU1: regula contractelor). */ toolCalls?: unknown };

const scopeOf = (actor: AiActor, conversationId: string | null) => ({ organizationId: actor.organizationId, userId: actor.userId, conversationId });

/** Ultimele mesaje ale conversației, în ordine cronologică. O citire eșuată este înregistrată și dă o listă goală. */
export async function loadConversationRows(
  admin: Admin,
  actor: AiActor,
  conversationId: string,
  limit: number = AI_HISTORY_LOAD_MESSAGES,
): Promise<StoredAiMessage[]> {
  const { data, error } = await admin
    .from("ai_messages")
    .select("id,role,content,created_at,sources,context_used,tool_calls")
    .eq("conversation_id", conversationId)
    .eq("organization_id", actor.organizationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    await reportAiWriteFailure("conversation.history_read", error.message, scopeOf(actor, conversationId));
    return [];
  }
  return (data ?? []).reverse().map((row) => ({
    id: row.id,
    role: row.role === "assistant" ? "assistant" : "user",
    content: row.content,
    createdAt: row.created_at,
    sources: parseAiSources(row.sources),
    ...(Array.isArray(row.tool_calls) && row.tool_calls.length ? { toolCalls: row.tool_calls } : {}),
    ...(Array.isArray(row.context_used) && row.context_used.includes(AI_MESSAGE_FAILED) ? { failed: true } : {}),
    ...(Array.isArray(row.context_used) && row.context_used.includes(AI_MESSAGE_STOPPED) ? { stopped: true } : {}),
  }));
}

/** Eroarea afișată în conversație în locul unui răspuns care nu a putut fi dat. `false` = nu s-a salvat. */
export async function saveConversationFailure(admin: Admin, actor: AiActor, conversationId: string, message: string): Promise<boolean> {
  return saveConversationMessage(admin, actor, conversationId, { role: "assistant", content: message, contextUsed: [AI_MESSAGE_FAILED] });
}

/** Conversația, numai dacă este a acestui utilizator, în agenția lui. */
export async function findOwnConversation(admin: Admin, actor: AiActor, conversationId: string): Promise<string | null> {
  const { data } = await admin
    .from("ai_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("organization_id", actor.organizationId)
    .eq("user_id", actor.userId)
    .maybeSingle();
  return data?.id ?? null;
}

/**
 * `id` = identificatorul ales de ecran pentru o conversație nouă: ecranul îl știe dinainte, deci poate cere răspunsul
 * salvat și dacă legătura cade înainte să primească ceva.
 */
export async function createConversation(admin: Admin, actor: AiActor, title: string, id?: string | null): Promise<string | null> {
  const { data, error } = await admin
    .from("ai_conversations")
    .insert({ ...(id ? { id } : {}), organization_id: actor.organizationId, user_id: actor.userId, title: title.trim().slice(0, 120) || HABI_CONVERSATION_TITLE })
    .select("id")
    .single();
  if (error || !data) {
    await reportAiWriteFailure("conversation.create", error?.message ?? "fără rând", scopeOf(actor, null));
    return null;
  }
  return data.id;
}

export type AiMessageToSave =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      provider?: string | null;
      model?: string | null;
      toolCalls?: AiToolCallRecord[];
      contextUsed?: string[];
      sources?: AiSource[];
      inputTokens?: number | null;
      outputTokens?: number | null;
      latencyMs?: number | null;
    };

/** Salvează un singur mesaj. `false` = nu s-a salvat, iar eroarea a fost înregistrată. */
export async function saveConversationMessage(admin: Admin, actor: AiActor, conversationId: string, message: AiMessageToSave): Promise<boolean> {
  const base = {
    conversation_id: conversationId,
    organization_id: actor.organizationId,
    user_id: actor.userId,
    role: message.role,
    content: message.content,
  };
  const row =
    message.role === "user"
      ? { ...base, tool_calls: [] as NonNullable<Json>, context_used: [] as NonNullable<Json>, sources: [] as NonNullable<Json> }
      : {
          ...base,
          provider: message.provider ?? null,
          model: message.model ?? null,
          tool_calls: (message.toolCalls ?? []).map(truncateAiToolCall) as unknown as NonNullable<Json>,
          context_used: (message.contextUsed ?? []) as NonNullable<Json>,
          sources: (message.sources ?? []) as unknown as NonNullable<Json>,
          input_tokens: message.inputTokens ?? null,
          output_tokens: message.outputTokens ?? null,
          latency_ms: message.latencyMs ?? null,
        };
  return savedOrReported(`conversation.${message.role}_message`, () => admin.from("ai_messages").insert(row), scopeOf(actor, conversationId));
}

/** Conversația urcă în capul listei. */
export async function touchConversation(admin: Admin, actor: AiActor, conversationId: string): Promise<void> {
  await savedOrReported(
    "conversation.touch",
    () => admin.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId).eq("organization_id", actor.organizationId),
    { ...scopeOf(actor, conversationId), retry: true },
  );
}

/** Șterge o conversație proprie, cu mesajele ei. `false` când nu este a utilizatorului sau ștergerea a eșuat. */
export async function deleteOwnConversation(admin: Admin, actor: AiActor, conversationId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("ai_conversations")
    .delete()
    .eq("id", conversationId)
    .eq("organization_id", actor.organizationId)
    .eq("user_id", actor.userId)
    .select("id");
  if (error) {
    await reportAiWriteFailure("conversation.delete", error.message, scopeOf(actor, conversationId));
    return false;
  }
  return (data ?? []).length > 0;
}

/**
 * Începutul unui schimb pe o rută fără gateway (agent CRM, plan, text de marketing, răspunsuri fără AI): conversația
 * (cea dată, dacă este a utilizatorului, altfel una nouă) și mesajul utilizatorului. Nu aruncă: `null` = nesalvat.
 */
export async function beginConversationExchange(actor: AiActor, conversationId: string | null | undefined, text: string): Promise<string | null> {
  const content = text.trim();
  if (content === "") return null;
  try {
    const admin = await loadAdmin();
    const id = (conversationId ? await findOwnConversation(admin, actor, conversationId) : null) ?? (await createConversation(admin, actor, content));
    if (!id) return null;
    await saveConversationMessage(admin, actor, id, { role: "user", content });
    return id;
  } catch (error) {
    await reportAiWriteFailure("conversation.begin", error instanceof Error ? error.message : "eroare necunoscută", scopeOf(actor, conversationId ?? null));
    return null;
  }
}

/** Răspunsurile schimbului început cu `beginConversationExchange`. Nu aruncă. */
export async function finishConversationExchange(
  actor: AiActor,
  conversationId: string | null,
  answers: { content: string; sources?: AiSource[]; contextUsed?: string[] }[],
): Promise<void> {
  if (!conversationId) return;
  try {
    const admin = await loadAdmin();
    for (const answer of answers) {
      if (answer.content.trim() === "") continue;
      await saveConversationMessage(admin, actor, conversationId, {
        role: "assistant",
        content: answer.content,
        sources: answer.sources ?? [],
        contextUsed: answer.contextUsed ?? [],
      });
    }
    await touchConversation(admin, actor, conversationId);
  } catch (error) {
    await reportAiWriteFailure("conversation.finish", error instanceof Error ? error.message : "eroare necunoscută", scopeOf(actor, conversationId));
  }
}

/** Starea memoriei, expusă în setări. */
export function aiMemoryStatus(): {
  mode: typeof AI_MEMORY_MODE;
  messages: number;
  persistent: false;
} {
  return { mode: AI_MEMORY_MODE, messages: AI_HISTORY_MESSAGES, persistent: false };
}
