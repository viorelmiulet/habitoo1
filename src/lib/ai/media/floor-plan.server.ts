/**
 * Floor Planner: pornire, stare, listă și ștergere pentru planurile 3D (`floor_plan_3d`).
 * Rândurile se citesc și se scriu cu clientul apelantului (RLS, ca în Studio AI);
 * clientul privilegiat doar semnează linkuri, salvează rezultatul și șterge fișiere.
 */
import { aiFeatureDisabledMessage } from "@/lib/ai/features/keys";
import { FLOOR_PLAN_FEATURE, FLOOR_PLAN_KIND, type FloorPlanItem } from "./floor-plan";
import { inspectFloorPlanSource } from "./floor-plan-source.server";
import { failInterruptedGeneration, startMediaGeneration } from "./generation.server";
import { mediaHistoryQuery } from "./rows";

const BUCKET = "ai-media";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
/** Apelul către model se oprește singur după 110 s; peste acest prag cererea a fost întreruptă. */
const INTERRUPTED_AFTER_MS = 5 * 60 * 1000;
const COLUMNS = "id, kind, status, model, error, created_at, created_by, output_url, source_url";
const SETTLE_COLUMNS = `${COLUMNS}, organization_id`;

export type FloorPlanDeps = {
  /** Clientul utilizatorului conectat (RLS). */
  supabase: any;
  userId: string;
  /** Client privilegiat: doar storage și evenimentul de consum. */
  admin: any;
  featureEnabled: (organizationId: string) => Promise<boolean>;
  now?: () => number;
};
type Row = { id: string; created_by: string; status: string; model: string; error: string | null; created_at: string; output_url: string | null; source_url: string | null };

async function sign(admin: any, path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await admin.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  return data?.signedUrl ?? null;
}
async function toItem(deps: FloorPlanDeps, row: Row): Promise<FloorPlanItem> {
  const admin = deps.admin;
  return {
    id: row.id, status: row.status as FloorPlanItem["status"], model: row.model, error: row.error, createdAt: row.created_at, createdByMe: row.created_by === deps.userId,
    outputUrl: await sign(admin, row.output_url), sourceUrl: await sign(admin, row.source_url),
  };
}

/** Agenția utilizatorului, doar dacă Floor Planner nu a fost oprit pentru ea. */
export async function resolveFloorPlanOrganization(deps: FloorPlanDeps): Promise<{ organizationId: string } | { message: string }> {
  const { data: profile } = await deps.supabase.from("profiles").select("organization_id").eq("id", deps.userId).maybeSingle();
  const organizationId = (profile as { organization_id: string | null } | null)?.organization_id;
  if (!organizationId) return { message: "Contul tău nu este legat de o agenție." };
  if (!(await deps.featureEnabled(organizationId))) return { message: aiFeatureDisabledMessage(FLOOR_PLAN_FEATURE) };
  return { organizationId };
}

/** Pornește planul 3D din schița încărcată. Refuzurile de mai jos vin înaintea rezervării creditelor. */
export async function startFloorPlan(deps: FloorPlanDeps, input: { sourcePath: string | null; id?: string | undefined }): Promise<{ ok: true; item: FloorPlanItem } | { ok: false; message: string }> {
  const resolved = await resolveFloorPlanOrganization(deps);
  if ("message" in resolved) return { ok: false, message: resolved.message };
  const source = await inspectFloorPlanSource(deps.supabase, resolved.organizationId, input.sourcePath);
  if (!source.ok) return { ok: false, message: source.message };
  // Inserarea rândului rezervă creditele (trigger); eșecul îl închide și le restituie.
  const result = await startMediaGeneration({ supabase: deps.supabase, userId: deps.userId }, deps.admin, resolved.organizationId, {
    kind: FLOOR_PLAN_KIND, prompt: "", sourcePath: input.sourcePath, sourceBytes: source.bytes, ...(input.id ? { id: input.id } : {}),
  });
  if (!result.ok) return result;
  const { data: row, error } = await deps.supabase.from("ai_media_generations").select(COLUMNS).eq("id", result.id).single();
  if (error || !row) return { ok: false, message: "Rezultatul generării nu a putut fi citit." };
  return { ok: true, item: await toItem(deps, row as Row) };
}

/** Starea unui plan. O generare rămasă „în lucru” după întreruperea cererii se închide ca eșuată. */
export async function readFloorPlan(deps: FloorPlanDeps, id: string): Promise<{ ok: true; item: FloorPlanItem } | { ok: false; message: string }> {
  const resolved = await resolveFloorPlanOrganization(deps);
  if ("message" in resolved) return { ok: false, message: resolved.message };
  const read = () => deps.supabase.from("ai_media_generations").select(SETTLE_COLUMNS).eq("id", id).eq("kind", FLOOR_PLAN_KIND).is("deleted_at", null).maybeSingle();
  let { data: row, error } = await read();
  if (error) return { ok: false, message: "Planul nu a putut fi citit." };
  if (!row) return { ok: false, message: "Planul nu a fost găsit." };
  const now = (deps.now ?? Date.now)();
  if (row.status === "running" && row.created_by === deps.userId && now - Date.parse(row.created_at) > INTERRUPTED_AFTER_MS) {
    await failInterruptedGeneration({ supabase: deps.supabase, userId: deps.userId }, deps.admin, row).catch(() => undefined);
    row = (await read()).data ?? row;
  }
  return { ok: true, item: await toItem(deps, row as Row) };
}

/** Planurile agenției, cele mai recente primele; doar tipul `floor_plan_3d`. */
export async function listFloorPlans(deps: FloorPlanDeps): Promise<{ items: FloorPlanItem[] }> {
  const resolved = await resolveFloorPlanOrganization(deps);
  if ("message" in resolved) return { items: [] };
  const { data, error } = await mediaHistoryQuery(deps.supabase, COLUMNS, "floor_plan");
  if (error) throw new Error("Planurile nu au putut fi citite.");
  return { items: await Promise.all(((data ?? []) as Row[]).map((row) => toItem(deps, row))) };
}

/** Șterge un plan propriu și fișierele lui. Fișierele dispar doar dacă rândul a fost chiar al apelantului. */
export async function deleteFloorPlan(deps: FloorPlanDeps, id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const resolved = await resolveFloorPlanOrganization(deps);
  if ("message" in resolved) return { ok: false, message: resolved.message };
  const { data: row } = await deps.supabase.from("ai_media_generations").select("id, status, created_by, output_url, source_url").eq("id", id).eq("kind", FLOOR_PLAN_KIND).is("deleted_at", null).maybeSingle();
  if (!row) return { ok: true };
  if (row.created_by !== deps.userId) return { ok: false, message: "Poți șterge doar planurile generate de tine." };
  if (row.status === "running") return { ok: false, message: "Așteaptă finalizarea generării înainte de ștergere." };
  const { data: updated, error } = await deps.supabase.from("ai_media_generations")
    .update({ deleted_at: new Date().toISOString(), output_url: null, source_url: null })
    .eq("id", id).eq("kind", FLOOR_PLAN_KIND).select("id");
  if (error) return { ok: false, message: "Planul nu a putut fi șters." };
  const paths = [row.output_url, row.source_url].filter((p: unknown): p is string => typeof p === "string" && p !== "");
  if (updated?.length && paths.length) await deps.admin.storage.from(BUCKET).remove(paths);
  return { ok: true };
}
