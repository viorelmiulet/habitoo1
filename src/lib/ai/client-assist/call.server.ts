/**
 * Notița de apel: cererile fișei, analiza unei notițe scrise și confirmarea propunerilor de cerere.
 * Folosite de site și de aplicația de telefon; nimic nu se salvează fără confirmarea agentului.
 */
import { applyChanges } from "../lead-assist/schema";
import { savedOrReported } from "../reliability/saved";
import type { ClientDb } from "./context.server";
import { confirmedChanges, type AnalyzedCall, type ClientEntity } from "./schema";

type Result<T> = { ok: true; value: T } | { ok: false; message: string };

export const CALL_NOTE_MAX_CHARS = 4000;

/** Cererile pe care agentul le poate completa din notiță. */
export async function callRequestsForUser(db: ClientDb, userId: string, entity: ClientEntity) {
  const { entityRequests, clientScope } = await import("./context.server");
  const { assertClientAiEnabled } = await import("./paid.server");
  const scope = await clientScope(db, userId, entity);
  await assertClientAiEnabled(scope.organizationId);
  const rows = await entityRequests(db, userId, entity);
  return rows.map(r => ({ id: r.id, title: r.title }));
}

/** Analizează o notiță scrisă sau dictată cu tastatura. Generarea nu scrie nimic în CRM. */
export async function analyzeCallNoteForUser(db: ClientDb, userId: string, entity: ClientEntity, text: string): Promise<Result<AnalyzedCall>> {
  const note = text.trim().slice(0, CALL_NOTE_MAX_CHARS);
  if (note.length < 10) return { ok: false, message: "Scrie sau dictează notița apelului." };
  const { clientScope } = await import("./context.server");
  const { analyzeCallText } = await import("./analysis.server");
  const { paidClientAnalysis, clientAiError } = await import("./paid.server");
  try {
    const scope = await clientScope(db, userId, entity);
    const proposal = await paidClientAnalysis(scope.organizationId, userId, "dictated_call", async provider => {
      const r = await analyzeCallText(provider, note); return { value: r.proposal, usage: r.usage };
    });
    return proposal ? { ok: true, value: { ...proposal, organizationId: scope.organizationId } } : { ok: false, message: "Notița nu a putut fi validată. Nu s-a salvat nimic." };
  } catch (error) { return { ok: false, message: clientAiError(error) }; }
}

/** Only an explicit confirmation invokes this; generation has no CRM writes. */
export async function confirmCallRequestForUser(
  db: ClientDb,
  userId: string,
  data: { entity: ClientEntity; requestId: string | null; source: string; request: unknown; fields: string[] },
): Promise<Result<string>> {
  const { clientScope, entityRequests } = await import("./context.server");
  const { assertClientAiEnabled } = await import("./paid.server");
  try {
    const scope = await clientScope(db, userId, data.entity);
    await assertClientAiEnabled(scope.organizationId);
    const requests = await entityRequests(db, userId, data.entity);
    const existing = data.requestId ? requests.find(r => r.id === data.requestId) : null;
    if (data.requestId && !existing) return { ok: false, message: "Cererea nu este disponibilă." };
    if (data.entity.kind === "lead" && requests.length && !existing) return { ok: false, message: "Lead-ul are deja o cerere. Alege cererea existentă." };
    const changes = confirmedChanges(data.source, data.request, data.fields, existing ?? {});
    const patch = applyChanges(existing ?? {}, changes);
    if (!changes.length) return { ok: false, message: "Nu există modificări confirmate cu dovadă în transcript." };
    if (!existing && patch["kind"] !== "buy" && patch["kind"] !== "rent") return { ok: false, message: "Confirmă și tipul cererii din transcript (cumpărare sau închiriere)." };
    if ((patch["budget_min"] !== undefined || patch["budget_max"] !== undefined) && typeof patch["currency"] !== "string") return { ok: false, message: "Confirmă moneda bugetului menționată în transcript." };
    if (data.entity.kind === "lead") {
      // Reuse the existing locked, transactional lead confirmation and matching flow.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: insight, error } = await supabaseAdmin.from("lead_ai_insights").insert({ organization_id: scope.organizationId, lead_id: data.entity.id, message_id: null, source_kind: "note", status: "done", source_text: [...new Set(changes.map(c => c.evidence))].join("\n"), extracted: JSON.parse(JSON.stringify(patch)) as import("@/integrations/supabase/types").Json, proposed_changes: changes as unknown as NonNullable<import("@/integrations/supabase/types").Json> }).select("id").single();
      if (error || !insight) throw new Error("Cererea nu a fost salvată.");
      const r = await db.rpc("confirm_lead_ai_request", { _insight: insight.id, _fields: changes.map(c => c.field) });
      // This is a confirmed call proposal, not a new lead analysis/score or reply.
      await savedOrReported("lead_insight.call_mark", () => supabaseAdmin.from("lead_ai_insights").update({ status: "skipped", skip_reason: "dictated_call_confirmed" }).eq("id", insight.id).eq("organization_id", scope.organizationId), { organizationId: scope.organizationId, retry: true });
      if (r.error) throw new Error("Cererea nu a fost salvată.");
      return { ok: true, value: insight.id };
    }
    if (existing) {
      const { data: saved, error } = await db.from("requests").update({ ...patch, updated_by: userId }).eq("id", existing.id).eq("organization_id", scope.organizationId).eq("updated_at", existing.updated_at).select("id").maybeSingle();
      if (error || !saved) throw new Error("Cererea s-a schimbat între timp. Reîncarcă și confirmă din nou.");
      return { ok: true, value: saved.id };
    }
    const { data: saved, error } = await db.from("requests").insert({ ...patch, kind: patch["kind"] === "rent" ? "rent" : "buy", title: "Cerere din apel confirmat", contact_id: data.entity.id, organization_id: scope.organizationId, assigned_to: userId, created_by: userId, status: "active" }).select("id").single();
    if (error || !saved) throw new Error("Cererea nu a fost salvată.");
    return { ok: true, value: saved.id };
  } catch (error) { return { ok: false, message: error instanceof Error ? error.message : "Cererea nu a fost salvată." }; }
}
