// Operațiile ACP ale aplicației de telefon. Fiecare verifică agenția activă, apoi cheamă nucleele pe care le cheamă și
// funcțiile de server ale site-ului (`acp/analyses.functions.ts`, `acp/reports.functions.ts`, `acp/ai.functions.ts`);
// aici nu există un al doilea calcul, o a doua regulă de comparabile sau un al doilea consum de credite.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { propertyToSubject } from "@/lib/acp/adapters";
import { acpSourcesSchema } from "@/lib/acp/guards";
import { DEFAULT_AI_CREDIT_COSTS } from "@/lib/ai/credits/credits";
import { apiError } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import {
  ACP_LIST_COLUMNS,
  MOBILE_ACP_CREATED,
  MOBILE_ACP_FAILED,
  MOBILE_ACP_FORM_NOTE,
  MOBILE_ACP_GONE,
  MOBILE_ACP_OVERRIDE,
  MOBILE_ACP_PAGE,
  MOBILE_ACP_PROPERTIES,
  MOBILE_ACP_REPORT_DONE,
  MOBILE_ACP_REPORT_FAILED,
  MOBILE_ACP_REPORT_NO_FILE,
  MOBILE_ACP_RERUN,
  MOBILE_ACP_REVIEW_BUSY,
  MOBILE_ACP_REVIEW_LOCK_SECONDS,
  MOBILE_ACP_SOURCES,
  acpPropertyLabel,
  acpSentence,
  acpSubjectRows,
  newVersionMessage,
  reusableAcpReview,
  reviewDoneMessage,
  toMobileAcp,
  toMobileAcpReports,
  toMobileAcpSummary,
  toMobileAcpVersions,
  type AcpListRow,
  type AcpReviewOffer,
} from "@/lib/mobile-acp";

type Db = SupabaseClient<Database>;

/** Contextul pe care îl primesc nucleele și pe site: cine cere și clientul lui, pentru drepturile de rol. */
const caller = (db: Db, userId: string) => ({ userId, supabase: db });

/** Refuzul scris de regulile ACP ajunge la agent cu propoziția lui; un text tehnic, niciodată. */
function refuse(problem: unknown, fallback: string = MOBILE_ACP_FAILED): never {
  if (problem instanceof Error && "status" in problem) throw problem;
  const sentence = acpSentence(problem, fallback);
  if (/nu a fost găsit|nu aparține|Raport invalid/i.test(sentence)) throw apiError(404, /^Analiza/.test(sentence) ? MOBILE_ACP_GONE : sentence);
  if (sentence === fallback && sentence === MOBILE_ACP_FAILED) throw apiError(500, sentence);
  throw apiError(409, sentence);
}

const PROPERTY_COLUMNS =
  "id,title,reference,property_type,transaction_kind,city,county,district,lat,lng,rooms,usable_surface,surface,floor,building_floors,build_year,finish_state,parking,parking_spaces,balcony,furnishing,price,currency" as const;

export async function mobileAcpList(db: Db, userId: string, input: { q?: string | undefined; offset?: number | undefined; propertyId?: string | undefined }) {
  await assertMobileOrgActive(userId);
  const offset = input.offset ?? 0;
  let query = db.from("acp_analyses").select(ACP_LIST_COLUMNS, { count: "exact" });
  const term = (input.q ?? "").replace(/[%,()\\_]/g, " ").trim();
  if (term) query = query.ilike("title", `%${term}%`);
  if (input.propertyId) query = query.eq("property_id", input.propertyId);
  const { data, error, count } = await query.order("created_at", { ascending: false }).order("id").range(offset, offset + MOBILE_ACP_PAGE - 1);
  if (error) throw error;
  const rows = (data ?? []) as AcpListRow[];
  const total = count ?? rows.length;
  return { analyses: rows.map(toMobileAcpSummary), total, nextOffset: offset + rows.length < total && rows.length > 0 ? offset + rows.length : null };
}

/** „Analiză nouă”: proprietățile pe care agentul le vede și pe site, cu rândurile lor, și sursele de bifat. */
export async function mobileAcpForm(db: Db, userId: string, input: { q?: string | undefined; propertyId?: string | undefined }) {
  await assertMobileOrgActive(userId);
  let query = db.from("properties").select(PROPERTY_COLUMNS).is("archived_at", null);
  const term = (input.q ?? "").replace(/[%,()\\_]/g, " ").trim();
  if (term) query = query.or(`title.ilike.%${term}%,reference.ilike.%${term}%`);
  const [list, chosen] = await Promise.all([
    query.order("created_at", { ascending: false }).order("id").limit(MOBILE_ACP_PROPERTIES),
    input.propertyId ? db.from("properties").select(PROPERTY_COLUMNS).is("archived_at", null).eq("id", input.propertyId).maybeSingle() : null,
  ]);
  if (list.error) throw list.error;
  const rows = [...(chosen?.data ? [chosen.data] : []), ...(list.data ?? []).filter((row) => row.id !== chosen?.data?.id)];
  return {
    properties: rows.map((row) => ({ id: row.id, label: acpPropertyLabel(row), title: row.title, rows: acpSubjectRows(propertyToSubject(row)) })),
    sources: MOBILE_ACP_SOURCES.map((source) => ({ ...source, enabled: true })),
    note: MOBILE_ACP_FORM_NOTE,
  };
}

export async function mobileAcpCreate(db: Db, userId: string, input: { propertyId: string; title?: string | undefined; sources?: Record<string, boolean> | undefined }) {
  await assertMobileOrgActive(userId);
  const sources = acpSourcesSchema.safeParse(input.sources);
  if (!sources.success) throw apiError(422, "Sursele alese nu sunt valide.");
  const { createAcpAnalysisCore } = await import("@/lib/acp/analyses.functions");
  const title = input.title?.trim();
  try {
    const created = await createAcpAnalysisCore({ context: caller(db, userId), data: { propertyId: input.propertyId, sources: sources.data, ...(title ? { title } : {}) } });
    return { id: created.analysisId, message: MOBILE_ACP_CREATED };
  } catch (problem) {
    refuse(problem, "Analiza nu a putut fi finalizată.");
  }
}

/** Dacă „Verificare AI” e pornită pentru agenție și câte credite consumă, din aceleași tabele ca pe site. */
async function reviewOffer(db: Db): Promise<AcpReviewOffer> {
  const { data: org } = await db.rpc("current_org");
  const [{ isAiFeatureEnabled }, costs] = await Promise.all([
    import("@/lib/ai/features/features.server"),
    db.from("ai_credit_costs").select("action,credits").eq("action", "text_standard"),
  ]);
  const enabled = org ? await isAiFeatureEnabled(org, "acp_ai").catch(() => false) : false;
  return { enabled, cost: costs.data?.[0]?.credits ?? DEFAULT_AI_CREDIT_COSTS.text_standard };
}

export async function mobileAcp(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { getAcpAnalysisCore } = await import("@/lib/acp/analyses.functions");
  try {
    const [view, offer] = await Promise.all([getAcpAnalysisCore({ context: caller(db, userId), data: { analysisId: id } }), reviewOffer(db)]);
    return toMobileAcp(view, offer);
  } catch (problem) {
    refuse(problem);
  }
}

export async function mobileAcpRerun(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { rerunAcpAnalysisCore } = await import("@/lib/acp/analyses.functions");
  try {
    await rerunAcpAnalysisCore({ context: caller(db, userId), data: { analysisId: id } });
    return { ok: true, message: MOBILE_ACP_RERUN };
  } catch (problem) {
    refuse(problem, "Recalcularea nu a putut fi finalizată.");
  }
}

export async function mobileAcpOverride(db: Db, userId: string, input: { id: string; key: string; override: "include" | "exclude" | "auto" }) {
  await assertMobileOrgActive(userId);
  const { setAcpComparableOverrideCore } = await import("@/lib/acp/analyses.functions");
  try {
    await setAcpComparableOverrideCore({ context: caller(db, userId), data: { analysisId: input.id, comparableKey: input.key, override: input.override } });
    return { ok: true, message: MOBILE_ACP_OVERRIDE };
  } catch (problem) {
    refuse(problem, "Recalcularea nu a putut fi finalizată.");
  }
}

/**
 * „Verificare AI”: regula și costul sunt ale site-ului (`reviewAcpComparablesCore`). Telefonul adaugă doar paza la
 * repetare: o verificare abia salvată pe aceeași versiune se întoarce ca atare, iar o a doua cerere sosită cât prima
 * încă lucrează este refuzată, fără apel la AI și fără credite.
 */
export async function mobileAcpReview(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { data: row, error } = await db.from("acp_analyses").select("id,version,analysis_data").eq("id", id).maybeSingle();
  if (error || !row) throw apiError(404, MOBILE_ACP_GONE);
  const stored = ((row.analysis_data ?? {}) as { aiReview?: { reviewedAt: string; analysisVersion: number; items?: Record<string, { verdict?: string }> } | null }).aiReview ?? null;
  if (reusableAcpReview(stored, row.version ?? 1)) {
    return { ok: true, message: reviewDoneMessage(Object.values(stored?.items ?? {}).filter((item) => item.verdict === "suspect").length) };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: free } = await supabaseAdmin.rpc("rate_limit_hit", { _bucket: `acp_ai_review:once:${id}`, _limit: 1, _window_seconds: MOBILE_ACP_REVIEW_LOCK_SECONDS });
  if (free === false) throw apiError(409, MOBILE_ACP_REVIEW_BUSY);
  const { reviewAcpComparablesCore } = await import("@/lib/acp/ai.functions");
  try {
    const result = await reviewAcpComparablesCore({ context: caller(db, userId), data: { analysisId: id } });
    return result.status === "ok" ? { ok: true, message: reviewDoneMessage(result.suspectCount) } : { ok: false, message: acpSentence(result, "Verificarea AI nu a putut fi făcută.") };
  } catch (problem) {
    refuse(problem, "Verificarea AI nu a putut fi făcută.");
  }
}

export async function mobileAcpVersions(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { listAcpVersionsCore } = await import("@/lib/acp/analyses.functions");
  try {
    return toMobileAcpVersions(await listAcpVersionsCore({ context: caller(db, userId), data: { analysisId: id } }));
  } catch (problem) {
    refuse(problem);
  }
}

export async function mobileAcpNewVersion(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { recalculateAcpAsNewVersionCore } = await import("@/lib/acp/analyses.functions");
  try {
    const result = await recalculateAcpAsNewVersionCore({ context: caller(db, userId), data: { analysisId: id } });
    return { id: result.analysisId, ok: result.ok, message: newVersionMessage(result) };
  } catch (problem) {
    refuse(problem, "Recalcularea nu a putut fi finalizată.");
  }
}

export async function mobileAcpReports(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const [{ listAcpVersionsCore }, { listAcpReportsCore }] = await Promise.all([import("@/lib/acp/analyses.functions"), import("@/lib/acp/reports.functions")]);
  try {
    const context = caller(db, userId);
    const [versions, reports] = await Promise.all([listAcpVersionsCore({ context, data: { analysisId: id } }), listAcpReportsCore({ context, data: { analysisId: id } })]);
    return toMobileAcpReports(id, versions.versions, reports.reports);
  } catch (problem) {
    refuse(problem);
  }
}

export async function mobileAcpReport(db: Db, userId: string, input: { id: string; includeAppendix?: boolean | undefined }) {
  await assertMobileOrgActive(userId);
  const { generateAcpReportCore } = await import("@/lib/acp/reports.functions");
  try {
    const result = await generateAcpReportCore({ context: caller(db, userId), data: { analysisId: input.id, includeAppendix: input.includeAppendix === true } });
    return result.ok ? { ok: true, message: MOBILE_ACP_REPORT_DONE } : { ok: false, message: acpSentence({ message: result.errorMessage }, MOBILE_ACP_REPORT_FAILED) };
  } catch (problem) {
    refuse(problem, MOBILE_ACP_REPORT_FAILED);
  }
}

/** Adresa temporară a PDF-ului, aceeași ca pe site (10 minute); telefonul o deschide sau o distribuie și nu o păstrează. */
export async function mobileAcpReportUrl(db: Db, userId: string, reportId: string) {
  await assertMobileOrgActive(userId);
  const { acpReportUrlCore } = await import("@/lib/acp/reports.functions");
  try {
    const { url } = await acpReportUrlCore({ context: caller(db, userId), data: { reportId } });
    if (!url) throw apiError(409, MOBILE_ACP_REPORT_NO_FILE);
    return { url };
  } catch (problem) {
    refuse(problem, "Raportul nu a putut fi pregătit.");
  }
}
