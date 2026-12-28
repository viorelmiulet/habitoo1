/**
 * Studio AI: nucleele funcțiilor de server din `media.functions.ts`. Rândurile se citesc și se scriu cu clientul
 * apelantului (RLS); clientul privilegiat doar semnează linkuri, salvează rezultatul și șterge fișiere.
 * Le cheamă site-ul și operațiile aplicației de telefon (`mobile-media.server.ts`), ca regula să fie una singură.
 */
import { isAiFeatureEnabled } from "@/lib/ai/features/features.server";
import { aiFeatureDisabledMessage, type AiFeatureKey } from "@/lib/ai/features/keys";
import type { AiCreditUsage } from "@/lib/ai/credits/credits";
import type { AiMediaItem } from "./media.functions";
import { mediaHistoryQuery } from "./rows";

const AI_MEDIA_BUCKET = "ai-media";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const AI_FEATURE: AiFeatureKey = "ai_media";

export type StudioContext = { supabase: any; userId: string };
export type StudioKind = AiMediaItem["kind"];

/** Agenția utilizatorului, doar dacă Studio AI este activat pentru ea. */
export async function resolveMediaOrganization(context: StudioContext): Promise<{ organizationId: string } | { message: string }> {
  const { data: profile } = await context.supabase
    .from("profiles")
    .select("organization_id")
    .eq("id", context.userId)
    .maybeSingle();
  const organizationId = (profile as { organization_id: string | null } | null)?.organization_id;
  if (!organizationId) return { message: "Contul tău nu este legat de o agenție." };
  if (!(await isAiFeatureEnabled(organizationId, AI_FEATURE))) {
    return { message: aiFeatureDisabledMessage(AI_FEATURE) };
  }
  return { organizationId };
}

type Row = {
  id: string;
  kind: string;
  prompt: string;
  status: string;
  model: string;
  error: string | null;
  created_at: string;
  output_url: string | null;
  source_url: string | null;
  created_by: string;
};

export const STUDIO_NOT_MINE = "Poți șterge doar rezultatele tale.";

/** Superadministratorul are, prin politica bazei de date, drept de scriere pe orice generare. */
async function isSuperadmin(context: StudioContext): Promise<boolean> {
  const { data } = await context.supabase.rpc("is_superadmin");
  return data === true;
}

/** Cine poate șterge un rând: cel care l-a creat sau superadministratorul — aceeași regulă ca politica de actualizare. */
async function mayDelete(context: StudioContext, createdBy: string, superadmin?: boolean): Promise<boolean> {
  return createdBy === context.userId || (superadmin ?? (await isSuperadmin(context)));
}

async function signPath(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.storage
    .from(AI_MEDIA_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  return data?.signedUrl ?? null;
}

async function toItem(context: StudioContext, row: Row, superadmin?: boolean): Promise<AiMediaItem> {
  return {
    id: row.id,
    kind: row.kind as AiMediaItem["kind"],
    prompt: row.prompt,
    status: row.status as AiMediaItem["status"],
    model: row.model,
    error: row.error,
    createdAt: row.created_at,
    outputUrl: await signPath(row.output_url),
    sourceUrl: await signPath(row.source_url),
    canDelete: await mayDelete(context, row.created_by, superadmin),
  };
}

const ROW_COLUMNS =
  "id, kind, prompt, status, model, error, created_at, output_url, source_url, created_by" as const;

/** Starea configurării furnizorilor, fără să expună cheile. */
export async function studioStatus(context: StudioContext) {
  const resolved = await resolveMediaOrganization(context);
  if ("message" in resolved) return { configured: false, featureEnabled: false, credits: null };
  const { mediaConfigured } = await import("@/lib/ai/media/providers.server");
  const { data, error } = await context.supabase.rpc("ai_credit_usage", {});
  if (error) throw new Error("Creditele AI nu au putut fi citite.");
  return { configured: mediaConfigured(), featureEnabled: true, credits: data as unknown as AiCreditUsage };
}

/** Istoricul generărilor agenției (cele mai recente primele). */
export async function listStudio(context: StudioContext) {
  const resolved = await resolveMediaOrganization(context);
  if ("message" in resolved) return { items: [] as AiMediaItem[] };
  // Planurile 3D (Floor Planner) au lista lor; Studio AI nu le afișează.
  const { data, error } = await mediaHistoryQuery(context.supabase, ROW_COLUMNS, "studio");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  const superadmin = rows.some((row) => row.created_by !== context.userId) ? await isSuperadmin(context) : false;
  const items = await Promise.all(rows.map((row) => toItem(context, row, superadmin)));
  return { items };
}

/** O generare, cu linkuri semnate; `null` când apelantul nu o vede. */
export async function readStudioItem(context: StudioContext, id: string): Promise<AiMediaItem | null> {
  const { data } = await context.supabase.from("ai_media_generations").select(ROW_COLUMNS).eq("id", id).maybeSingle();
  return data ? toItem(context, data as Row) : null;
}

/** Pornește o generare și salvează rândul „în lucru”. `id` vine doar de la telefon: cheia cererii, ca reluarea să nu creeze al doilea rând. */
export async function startStudio(context: StudioContext, data: { kind: StudioKind; prompt: string; sourcePath: string | null; id?: string | undefined }) {
  if (data.kind === "marketing_image" && data.prompt.trim() === "") {
    return { ok: false as const, message: "Scrie ce imagine vrei să genereze." };
  }
  if (data.kind !== "marketing_image" && !data.sourcePath) {
    return { ok: false as const, message: "Încarcă o fotografie înainte de a genera." };
  }

  const resolved = await resolveMediaOrganization(context);
  if ("message" in resolved) return { ok: false as const, message: resolved.message };
  const organizationId = resolved.organizationId;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { startMediaGeneration } = await import("@/lib/ai/media/generation.server");
  const result = await startMediaGeneration(context, supabaseAdmin, organizationId, data);
  if (!result.ok) return result;
  const { data: inserted, error } = await context.supabase
    .from("ai_media_generations").select(ROW_COLUMNS).eq("id", result.id).single();
  if (error || !inserted) return { ok: false as const, message: "Rezultatul generării nu a putut fi citit." };
  return { ok: true as const, item: await toItem(context, inserted as Row) };
}

/** Verifică o generare în lucru și, la succes, copiază fișierul în stocare. */
export async function refreshStudio(context: StudioContext, id: string) {
  const resolved = await resolveMediaOrganization(context);
  if ("message" in resolved) return { ok: false as const, message: resolved.message };
  const { data: row, error: readError } = await context.supabase
    .from("ai_media_generations")
    .select("id, organization_id, created_by, kind, model, created_at, prediction_id, status")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!row) return { ok: false as const, message: "Generarea nu a fost găsită." };
  if (row.status !== "running") {
    const { data: done } = await context.supabase
      .from("ai_media_generations")
      .select(ROW_COLUMNS)
      .eq("id", id)
      .single();
    return { ok: true as const, item: await toItem(context, done as Row) };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { refreshMediaGeneration } = await import("@/lib/ai/media/generation.server");
  const result = await refreshMediaGeneration(context, supabaseAdmin, row);
  if (!result.ok) return result;

  const { data: fresh } = await context.supabase
    .from("ai_media_generations")
    .select(ROW_COLUMNS)
    .eq("id", row.id)
    .single();
  return { ok: true as const, item: await toItem(context, fresh as Row) };
}

/**
 * Șterge o generare proprie, împreună cu fișierele ei. Întâi se verifică a cui este, apoi se actualizează rândul și
 * abia la urmă dispar fișierele, numai dacă rândul a fost chiar actualizat: toată agenția vede generarea, dar numai
 * cel care a creat-o (sau superadministratorul) o poate schimba.
 */
export async function deleteStudio(context: StudioContext, id: string) {
  const resolved = await resolveMediaOrganization(context);
  if ("message" in resolved) return { ok: true as const };
  const { data: row } = await context.supabase
    .from("ai_media_generations")
    .select("id, output_url, source_url, status, created_by")
    .eq("id", id)
    .maybeSingle();
  if (!row) return { ok: true as const };
  if (!(await mayDelete(context, row.created_by))) throw new Error(STUDIO_NOT_MINE);
  if (row.status === "running") throw new Error("Așteaptă finalizarea generării înainte de ștergere.");
  const { data: updated, error } = await context.supabase
    .from("ai_media_generations")
    .update({ deleted_at: new Date().toISOString(), output_url: null, source_url: null })
    .eq("id", id)
    .select("id");
  if (error) throw new Error(error.message);
  if (!updated?.length) throw new Error(STUDIO_NOT_MINE);
  const paths = [row.output_url, row.source_url].filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.storage.from(AI_MEDIA_BUCKET).remove(paths);
  }
  return { ok: true as const };
}
