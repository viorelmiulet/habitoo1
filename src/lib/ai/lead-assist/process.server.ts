/**
 * Analiza AI a unui mesaj primit pe un lead: rulează din coada `lead_ai_insights`
 * (după primirea mesajului, niciodată în calea ei). Nu trimite nimic clientului.
 * Propune o cerere/diferențe; numai confirmarea agentului poate modifica cereri.
 */
import { AiProviderError, type AIProvider } from "@/lib/ai/providers/types";
import { savedOrReported } from "../reliability/saved";
import { classifyAiError, type AiRetryOptions } from "../reliability/retry";
import { type ExtractedRequest } from "./schema";
import { evidencedChanges } from "./evidence";
import { qualifyLead } from "./qualification";
import { fallbackLeadReply, type LeadDraftMeta, type LeadReplyMessage } from "./reply";
import { extractLeadRequest, loadLeadAlternatives, loadLeadReplyProperty, writeLeadReply, type LeadModelUsage, type LeadReplyRuntime } from "./reply.server";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;
type Credits = <T>(actor: { organizationId: string; userId: string }, run: () => Promise<T>, isSuccess: (r: T) => boolean) => Promise<T>;

export type LeadAiDeps = {
  db: Db;
  /** Modelul standard: scrie răspunsul. */
  provider: AIProvider | null;
  /** Modelul rapid: extrage cererea clientului. Fără el se folosește cel standard. */
  extractProvider?: AIProvider | null;
  isFeatureEnabled: (organizationId: string) => Promise<boolean>;
  withCredits: Credits;
  readDb?: Db;
  recordUsage?: (actor: { organizationId: string; userId: string }, usage: LeadModelUsage) => Promise<void>;
};

export type InsightRow = { id: string; organization_id: string; lead_id: string; message_id: string | null; source_kind?: string; source_text?: string | null; attempts?: number | null };
export type ProcessOutcome = "done" | "skipped" | "failed";

/** Pauzele dintre reluările automate din coadă, în minute: cel mult trei reluări după prima încercare. */
export const LEAD_AI_RETRY_MINUTES = [1, 5, 15] as const;
/** Reluarea în aceeași cerere, când agentul apasă butonul: tot trei reluări, cu pauze crescătoare. */
export const LEAD_AI_INLINE_RETRY: AiRetryOptions = { attempts: 4, baseDelayMs: 1500 };

async function finish(db: Db, id: string, patch: Record<string, unknown>) {
  await savedOrReported("lead_insight.result", () => db.from("lead_ai_insights").update({ ...patch, locked_until: null, updated_at: new Date().toISOString() }).eq("id", id), { retry: true });
}

type Analysis = { ok: true; charged: boolean; extracted: ExtractedRequest; intent: string; language: string | null; draft: string; meta: LeadDraftMeta };

/** Încarcă contextul (doar acest lead), rulează AI-ul cu credite și salvează rezultatul. */
export async function processLeadInsight(deps: LeadAiDeps, row: InsightRow, options: { regenerate?: boolean; actorUserId?: string; retry?: AiRetryOptions } = {}): Promise<ProcessOutcome> {
  const db = deps.readDb ?? deps.db;
  const { data: lead } = await db.from("leads")
    .select("id,organization_id,name,assigned_to,contact_id,request_id,property_id,deleted_at,notes")
    .eq("id", row.lead_id).maybeSingle();
  if (!lead || lead.deleted_at || lead.organization_id !== row.organization_id) {
    await finish(deps.db, row.id, { status: "skipped", skip_reason: "lead_missing" });
    return "skipped";
  }
  if (!(await deps.isFeatureEnabled(row.organization_id))) {
    await finish(deps.db, row.id, { status: "skipped", skip_reason: "feature_disabled" });
    return "skipped";
  }
  if (!deps.provider) {
    await finish(deps.db, row.id, { status: "skipped", skip_reason: "not_configured" });
    return "skipped";
  }
  const message = row.message_id
    ? (await db.from("portal_messages").select("id,body,direction,property_id,lead_id,sent_at").eq("id", row.message_id).eq("organization_id", row.organization_id).maybeSingle()).data
    : { body: lead.notes ?? "", direction: "in", property_id: lead.property_id, lead_id: lead.id };
  if (!message?.body || message.direction !== "in" || message.lead_id !== row.lead_id) {
    // A lead without a message can still prepare a property-grounded reply.
    if (row.message_id) {
      await finish(deps.db, row.id, { status: "skipped", skip_reason: "message_missing" });
      return "skipped";
    }
  }
  const source = String(message?.body ?? "");
  const propertyId = message?.property_id ?? lead.property_id;
  // Numai coloanele publice ale anunțului ajung mai departe (LEAD_REPLY_COLUMNS).
  const property = propertyId ? await loadLeadReplyProperty(db, row.organization_id, propertyId) : null;
  const prior: { id?: string; direction: string; body: string | null; sent_at: string | null }[] = [];
  for (let offset = 0; ; offset += 500) {
    const r = await db.from("portal_messages").select("id,direction,body,sent_at").eq("lead_id", row.lead_id)
      .eq("organization_id", row.organization_id).order("sent_at", { ascending: true }).range(offset, offset + 499);
    if (r.error) throw new Error("Conversația nu a putut fi încărcată.");
    prior.push(...r.data ?? []); if ((r.data?.length ?? 0) < 500) break;
  }
  // Conversația de dinaintea mesajului la care se răspunde, fără mesajul însuși.
  const cut = row.message_id ? prior.findIndex((m) => m.id === row.message_id) : -1;
  const history: LeadReplyMessage[] = (cut >= 0 ? prior.slice(0, cut) : row.message_id ? prior.filter((m) => m.id !== row.message_id) : prior)
    .slice(-8).flatMap((m) => (m.body ? [{ direction: m.direction, body: m.body }] : []));

  const actorUserId = options.actorUserId ?? lead.assigned_to;
  if (!actorUserId) { await finish(deps.db, row.id, { status: "skipped", skip_reason: "agent_missing" }); return "skipped"; }
  const actor = { organizationId: row.organization_id, userId: actorUserId };
  const runtime: LeadReplyRuntime = {
    provider: deps.provider, extractProvider: deps.extractProvider ?? null,
    ...(deps.recordUsage ? { usage: (u: LeadModelUsage) => deps.recordUsage?.(actor, u) ?? Promise.resolve() } : {}),
    ...(options.retry ? { retry: options.retry } : {}),
  };
  const analyze = async (): Promise<Analysis> => {
    const extraction = await extractLeadRequest(runtime, source);
    if (!source.trim()) {
      // Fără mesaj nu are ce citi modelul: textul general, fără apel și fără credit.
      return { ok: true, charged: false, ...extraction, draft: fallbackLeadReply(property, history), meta: { v: 1, source: "fallback", attempts: 0, fixes: [], reason: "no_message" } };
    }
    // Alternativele se citesc cu clientul de serviciu, numai din ofertele publicate ale aceleiași agenții.
    const alternatives = property ? await loadLeadAlternatives(deps.db, row.organization_id, property, extraction.extracted) : [];
    const reply = await writeLeadReply(runtime, { message: source, property, history, alternatives, language: extraction.language });
    return { ok: true, charged: true, ...extraction, ...reply, meta: { ...reply.meta, ...(extraction.valid ? {} : { fixes: [...reply.meta.fixes, "extraction_invalid"] }) } };
  };
  let analysis: Analysis;
  try {
    analysis = await deps.withCredits(actor, analyze, (r) => r.ok && r.charged);
  } catch (error) {
    if (error instanceof Error && error.name === "AiCreditsExhaustedError") {
      await finish(deps.db, row.id, { status: "skipped", skip_reason: "no_credits" });
      return "skipped";
    }
    throw error;
  }

  const existing = lead.request_id ? (await db.from("requests").select("*").eq("id", lead.request_id).eq("organization_id", row.organization_id).maybeSingle()).data : null;
  const qualification = qualifyLead(source, analysis.extracted, property, prior);
  const patch: Record<string, unknown> = {
    status: "done", skip_reason: null, intent: analysis.intent, extracted: analysis.extracted,
    draft: analysis.draft.slice(0, 1500), draft_language: analysis.language, draft_meta: analysis.meta,
    source_text: source, source_kind: row.message_id ? "message" : row.source_kind ?? "lead",
    score: qualification.score, score_reason: qualification.reason,
    request_id: lead.request_id, request_created: false, changes_applied_at: null,
    proposed_changes: evidencedChanges(existing ?? {}, analysis.extracted, source),
  };
  await finish(deps.db, row.id, patch);
  return "done";
}

/** Un eșec al furnizorului care nu se va repara singur (cerere refuzată, cheie greșită). */
const isTerminal = (error: unknown) => error instanceof AiProviderError && !classifyAiError(error).retryable;

/**
 * După un eșec în coadă: rândul așteaptă 1, 5, apoi 15 minute și se reia, cel mult de trei ori. După aceea
 * (sau la un refuz definitiv) rămâne „failed”, iar agentul vede „Nu am putut pregăti răspunsul” și „Încearcă din nou”.
 */
export async function rescheduleLeadInsight(db: Db, row: InsightRow, error: unknown, now = Date.now()): Promise<"retry" | "failed"> {
  const attempt = Math.max(1, Number(row.attempts ?? 1));
  const pause = isTerminal(error) ? undefined : LEAD_AI_RETRY_MINUTES[attempt - 1];
  const patch = pause === undefined
    ? { status: "failed", locked_until: null, skip_reason: isTerminal(error) ? "provider_rejected" : "provider_unavailable" }
    : { status: "pending", locked_until: new Date(now + pause * 60_000).toISOString(), skip_reason: "provider_retry" };
  await savedOrReported("lead_insight.retry_mark", () => db.from("lead_ai_insights").update({ ...patch, updated_at: new Date(now).toISOString() }).eq("id", row.id), { retry: true });
  return pause === undefined ? "failed" : "retry";
}

/** Procesează un lot mărginit din coadă. */
export async function processLeadAiBatch(deps: LeadAiDeps, limit = 10): Promise<Record<ProcessOutcome, number>> {
  const counts: Record<ProcessOutcome, number> = { done: 0, skipped: 0, failed: 0 };
  const { data, error } = await deps.db.rpc("lead_ai_claim", { _limit: limit });
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as InsightRow[]) {
    try {
      counts[await processLeadInsight(deps, row)] += 1;
    } catch (e) {
      console.error("[lead_ai] item failed", e instanceof Error ? e.name : "error");
      await rescheduleLeadInsight(deps.db, row, e);
      counts.failed += 1;
    }
  }
  return counts;
}
