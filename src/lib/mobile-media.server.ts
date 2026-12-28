// Studio AI, Floor Planner și „Clipurile mele” pentru aplicația de telefon. Fiecare operație verifică agenția activă,
// apoi cheamă nucleele pe care le cheamă și funcțiile de server ale site-ului (`ai/media/studio.server.ts`,
// `ai/media/floor-plan.server.ts`, `generated-video-clips.server.ts`): aceleași comutatoare, modele, instrucțiuni,
// rezervări și restituiri de credite. Doar telefonul adaugă cheia cererii (rândul se inserează sub ea, deci o
// reîncercare primește prima generare) și închide ca eșuată o generare de imagine rămasă „în lucru” după întrerupere.
// Adresele semnate trec doar în răspuns; aici nu se scrie nimic în jurnal.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { keepAliveUntilSettled } from "@/lib/after-response";
import { DEFAULT_AI_CREDIT_COSTS, type AiCreditUsage } from "@/lib/ai/credits/credits";
import { aiFeatureDisabledMessage } from "@/lib/ai/features/keys";
import { FLOOR_PLAN_FEATURE, FLOOR_PLAN_KIND } from "@/lib/ai/media/floor-plan";
import { deleteFloorPlan, listFloorPlans, readFloorPlan, resolveFloorPlanOrganization, startFloorPlan, type FloorPlanDeps } from "@/lib/ai/media/floor-plan.server";
import { AI_MEDIA_HISTORY_LIMIT } from "@/lib/ai/media/rows";
import { STUDIO_DELETED, STUDIO_STARTED, type StudioKindKey } from "@/lib/ai/media/studio";
import { deleteStudio, listStudio, readStudioItem, refreshStudio, resolveMediaOrganization, startStudio, studioStatus } from "@/lib/ai/media/studio.server";
import { apiError } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import {
  MOBILE_CLIPS_EMPTY,
  MOBILE_CLIPS_NOTE,
  MOBILE_FLOOR_PLAN_DELETED,
  MOBILE_FLOOR_PLAN_STARTED,
  MOBILE_MEDIA_ALREADY_DONE,
  MOBILE_MEDIA_ALREADY_RUNNING,
  MOBILE_MEDIA_FAILED,
  MOBILE_MEDIA_INTERRUPTED_MS,
  MOBILE_MEDIA_STALE_REQUEST,
  MOBILE_MEDIA_UPLOAD_REFUSED,
  MOBILE_STUDIO_GONE,
  MOBILE_STUDIO_KINDS,
  MOBILE_STUDIO_NOT_MINE,
  clipsNextPage,
  clipsTotal,
  mobileFloorPlanShell,
  mobileMediaCredits,
  mobileStudioKinds,
  mobileStudioShell,
  toMobileClip,
  toMobileFloorPlan,
  toMobileStudioItem,
  type ClipRow,
} from "@/lib/mobile-media";

type Db = SupabaseClient<Database>;
const BUCKET = "ai-media";
const caller = (db: Db, userId: string) => ({ userId, supabase: db });

async function floorDeps(db: Db, userId: string): Promise<FloorPlanDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
  return { supabase: db, userId, admin: supabaseAdmin, featureEnabled: (organizationId: string) => isAiFeatureEnabled(organizationId, FLOOR_PLAN_FEATURE) };
}

/** Creditele lunii și costurile, din aceleași locuri din care le citește site-ul; costul lipsă cade pe cel implicit. */
async function creditsAndCosts(db: Db) {
  const [usage, costs] = await Promise.all([
    db.rpc("ai_credit_usage", {}),
    db.from("ai_credit_costs").select("action,credits").in("action", [...MOBILE_STUDIO_KINDS, FLOOR_PLAN_KIND]),
  ]);
  const cost = (action: StudioKindKey | typeof FLOOR_PLAN_KIND): number => {
    const found = (costs.data ?? []).find((row) => row.action === action)?.credits;
    return typeof found === "number" ? found : DEFAULT_AI_CREDIT_COSTS[action];
  };
  return { credits: mobileMediaCredits(usage.error ? null : (usage.data as unknown as AiCreditUsage | null)), cost };
}

/** Refuzul scris de regulile site-ului ajunge la agent cu propoziția lui. */
function refuse(message: string, disabled: string): never {
  throw apiError(message === disabled || /nu este legat de o agenție/.test(message) ? 403 : 409, message);
}

type RequestRow = { id: string; kind: string; status: string; created_by: string; deleted_at: string | null };
/** Rândul creat deja sub cheia acestei cereri; al altcuiva, de alt fel sau șters nu se reia. */
async function ownRequest(db: Db, userId: string, id: string, kinds: readonly string[]): Promise<RequestRow | null> {
  const { data, error } = await db.from("ai_media_generations").select("id,kind,status,created_by,deleted_at").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as RequestRow;
  if (row.created_by !== userId || !kinds.includes(row.kind) || row.deleted_at) throw apiError(409, MOBILE_MEDIA_STALE_REQUEST);
  return row;
}
/** Ce spune o cerere repetată: generarea încă rulează, e gata sau a eșuat deja (cu motivul ei), fără alt consum. */
const repeatMessage = (row: RequestRow, error?: string | null) => (row.status === "running" ? MOBILE_MEDIA_ALREADY_RUNNING : row.status === "failed" ? (error ?? MOBILE_MEDIA_FAILED) : MOBILE_MEDIA_ALREADY_DONE);

async function uploadAddress(db: Db, path: string) {
  const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data?.signedUrl) throw apiError(403, MOBILE_MEDIA_UPLOAD_REFUSED);
  return { path, uploadUrl: data.signedUrl };
}
const unique = () => `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

// ---------------------------------------------------------------------------------------------------- Studio AI

export async function mobileStudio(db: Db, userId: string) {
  await assertMobileOrgActive(userId);
  const ctx = caller(db, userId);
  const resolved = await resolveMediaOrganization(ctx);
  const { credits, cost } = await creditsAndCosts(db);
  if ("message" in resolved) return { ...mobileStudioShell({ enabled: false, message: resolved.message, configured: false }), credits, kinds: mobileStudioKinds(cost), items: [] };
  const [status, list, owners] = await Promise.all([
    studioStatus(ctx),
    listStudio(ctx),
    db.from("ai_media_generations").select("id,created_by").is("deleted_at", null).neq("kind", FLOOR_PLAN_KIND).order("created_at", { ascending: false }).limit(AI_MEDIA_HISTORY_LIMIT),
  ]);
  const mine = new Set((owners.data ?? []).filter((row) => row.created_by === userId).map((row) => row.id));
  return {
    ...mobileStudioShell({ enabled: true, message: null, configured: status.configured }),
    credits,
    kinds: mobileStudioKinds(cost),
    items: list.items.map((item) => toMobileStudioItem(item, mine.has(item.id))),
  };
}

async function studioOrganization(db: Db, userId: string): Promise<string> {
  const resolved = await resolveMediaOrganization(caller(db, userId));
  if ("message" in resolved) throw apiError(403, resolved.message);
  return resolved.organizationId;
}

/** Adresa la care telefonul trimite fotografia; aceeași cale ca la încărcarea de pe site. */
export async function mobileStudioUpload(db: Db, userId: string) {
  await assertMobileOrgActive(userId);
  const organizationId = await studioOrganization(db, userId);
  return uploadAddress(db, `${organizationId}/${userId}/source-${unique()}`);
}

async function studioItem(db: Db, userId: string, id: string) {
  const item = await readStudioItem(caller(db, userId), id);
  if (!item) throw apiError(404, MOBILE_STUDIO_GONE);
  return toMobileStudioItem(item, true);
}

export async function mobileStudioStart(db: Db, userId: string, input: { requestId: string; kind: StudioKindKey; prompt?: string | undefined; sourcePath?: string | undefined }) {
  await assertMobileOrgActive(userId);
  await studioOrganization(db, userId);
  const before = await ownRequest(db, userId, input.requestId, MOBILE_STUDIO_KINDS);
  if (before) {
    const item = await studioItem(db, userId, before.id);
    return { item, message: repeatMessage(before, item.error) };
  }
  // Lucrul continuă și dacă aplicația se închide înainte de răspuns.
  const work = startStudio(caller(db, userId), { kind: input.kind, prompt: input.prompt ?? "", sourcePath: input.sourcePath ?? null, id: input.requestId });
  keepAliveUntilSettled(work);
  const result = await work;
  if (result.ok) return { item: toMobileStudioItem(result.item, true), message: STUDIO_STARTED };
  // Două cereri cu aceeași cheie sosite deodată: a doua primește rândul primei, fără alt consum.
  const after = await ownRequest(db, userId, input.requestId, MOBILE_STUDIO_KINDS).catch(() => null);
  if (after && after.status !== "failed") return { item: await studioItem(db, userId, after.id), message: repeatMessage(after) };
  return refuse(result.message, aiFeatureDisabledMessage("ai_media"));
}

/** Starea unei generări; la video întreabă furnizorul, ca pe site. */
export async function mobileStudioRefresh(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  await studioOrganization(db, userId);
  const ctx = caller(db, userId);
  const { data: row, error } = await db.from("ai_media_generations").select("id, organization_id, created_by, kind, model, created_at, prediction_id, status, deleted_at").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row || row.deleted_at || row.kind === FLOOR_PLAN_KIND) throw apiError(404, MOBILE_STUDIO_GONE);
  if (row.status === "running" && row.created_by === userId && row.kind !== "photo_video" && Date.now() - Date.parse(row.created_at) > MOBILE_MEDIA_INTERRUPTED_MS) {
    // O imagine se generează în aceeași cerere; rămasă „în lucru”, cererea a fost întreruptă: se închide ca eșuată, deci creditele se restituie.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { failInterruptedGeneration } = await import("@/lib/ai/media/generation.server");
    await failInterruptedGeneration(ctx, supabaseAdmin, row).catch(() => undefined);
  } else {
    await refreshStudio(ctx, id);
  }
  const item = await readStudioItem(ctx, id);
  if (!item) throw apiError(404, MOBILE_STUDIO_GONE);
  return { item: toMobileStudioItem(item, row.created_by === userId) };
}

export async function mobileStudioDelete(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  await studioOrganization(db, userId);
  const { data: row, error } = await db.from("ai_media_generations").select("id,kind,created_by,deleted_at").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row || row.deleted_at) return { ok: true, message: STUDIO_DELETED };
  if (row.kind === FLOOR_PLAN_KIND) throw apiError(404, MOBILE_STUDIO_GONE);
  if (row.created_by !== userId) throw apiError(403, MOBILE_STUDIO_NOT_MINE);
  try {
    await deleteStudio(caller(db, userId), id);
  } catch (problem) {
    throw apiError(409, problem instanceof Error && /^Așteaptă/.test(problem.message) ? problem.message : "Rezultatul nu a putut fi șters. Încearcă din nou.");
  }
  return { ok: true, message: STUDIO_DELETED };
}

// ------------------------------------------------------------------------------------------------- Floor Planner

export async function mobileFloorPlans(db: Db, userId: string) {
  await assertMobileOrgActive(userId);
  const deps = await floorDeps(db, userId);
  const resolved = await resolveFloorPlanOrganization(deps);
  const { credits, cost } = await creditsAndCosts(db);
  if ("message" in resolved) return { ...mobileFloorPlanShell({ enabled: false, message: resolved.message, cost: cost(FLOOR_PLAN_KIND), busy: false }), credits, items: [] };
  const { items } = await listFloorPlans(deps).catch(() => { throw apiError(500, "Planurile nu au putut fi citite."); });
  return {
    ...mobileFloorPlanShell({ enabled: true, message: null, cost: cost(FLOOR_PLAN_KIND), busy: items.some((item) => item.status === "running" && item.createdByMe) }),
    credits,
    items: items.map(toMobileFloorPlan),
  };
}

async function floorOrganization(deps: FloorPlanDeps): Promise<string> {
  const resolved = await resolveFloorPlanOrganization(deps);
  if ("message" in resolved) throw apiError(403, resolved.message);
  return resolved.organizationId;
}

/** Adresa la care telefonul trimite schița; aceeași cale ca la încărcarea de pe site. */
export async function mobileFloorPlanUpload(db: Db, userId: string) {
  await assertMobileOrgActive(userId);
  const organizationId = await floorOrganization(await floorDeps(db, userId));
  return uploadAddress(db, `${organizationId}/${userId}/schita-${unique()}.jpg`);
}

async function floorItem(deps: FloorPlanDeps, id: string) {
  const read = await readFloorPlan(deps, id);
  if (!read.ok) throw apiError(/nu a fost găsit/.test(read.message) ? 404 : 409, read.message);
  return toMobileFloorPlan(read.item);
}

export async function mobileFloorPlanStart(db: Db, userId: string, input: { requestId: string; sourcePath: string }) {
  await assertMobileOrgActive(userId);
  const deps = await floorDeps(db, userId);
  await floorOrganization(deps);
  const before = await ownRequest(db, userId, input.requestId, [FLOOR_PLAN_KIND]);
  if (before) {
    const item = await floorItem(deps, before.id);
    return { item, message: repeatMessage(before, item.error) };
  }
  const work = startFloorPlan(deps, { sourcePath: input.sourcePath, id: input.requestId });
  keepAliveUntilSettled(work);
  const result = await work;
  if (result.ok) return { item: toMobileFloorPlan(result.item), message: result.item.status === "running" ? MOBILE_MEDIA_ALREADY_RUNNING : MOBILE_FLOOR_PLAN_STARTED };
  const after = await ownRequest(db, userId, input.requestId, [FLOOR_PLAN_KIND]).catch(() => null);
  if (after && after.status !== "failed") return { item: await floorItem(deps, after.id), message: repeatMessage(after) };
  return refuse(result.message, aiFeatureDisabledMessage(FLOOR_PLAN_FEATURE));
}

/** Starea unui plan; unul rămas „în lucru” după întrerupere se închide ca eșuat, cu regula site-ului. */
export async function mobileFloorPlan(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const deps = await floorDeps(db, userId);
  await floorOrganization(deps);
  return { item: await floorItem(deps, id) };
}

export async function mobileFloorPlanDelete(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const deps = await floorDeps(db, userId);
  await floorOrganization(deps);
  const result = await deleteFloorPlan(deps, id);
  if (!result.ok) throw apiError(/doar planurile generate de tine/.test(result.message) ? 403 : 409, result.message);
  return { ok: true, message: MOBILE_FLOOR_PLAN_DELETED };
}

// ------------------------------------------------------------------------------------------------ Clipurile mele

export async function mobileClips(db: Db, userId: string, input: { page?: number | undefined }) {
  await assertMobileOrgActive(userId);
  const page = input.page ?? 1;
  const { listGeneratedClips } = await import("@/lib/generated-video-clips.server");
  const { items, total } = await listGeneratedClips(db, userId, page).catch(() => { throw apiError(500, "Clipurile nu au putut fi încărcate."); });
  return { clips: (items as ClipRow[]).map(toMobileClip), total, totalLabel: clipsTotal(total), nextPage: items.length > 0 ? clipsNextPage(page, total) : null, note: MOBILE_CLIPS_NOTE, empty: MOBILE_CLIPS_EMPTY };
}
