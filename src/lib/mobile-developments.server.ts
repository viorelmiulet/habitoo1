// Operațiile „Ansambluri” ale aplicației de telefon. Fiecare verifică agenția activă, apoi cheamă aceleași funcții ca
// pagina web (`developments/portal-cores.server.ts`, `developments/resync.server.ts`, `storia/development-publishing.server.ts`
// și aceleași RPC-uri); aici nu există o a doua regulă de portal, de alocare sau de resincronizare.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { CLONE_MAX } from "@/lib/developments/clone";
import { assertMobileOrgActive, coverPhotos, signPhotoPaths } from "@/lib/mobile-api.server";
import {
  DEVELOPMENT_COLUMNS,
  DevelopmentFormProblem,
  MOBILE_ALLOCATION_STARTED,
  MOBILE_DEVELOPMENT_ALLOCATE_FAILED,
  MOBILE_DEVELOPMENT_CANDIDATES,
  MOBILE_DEVELOPMENT_GONE,
  MOBILE_DEVELOPMENT_NO_EDIT,
  MOBILE_DEVELOPMENT_NOTHING_TO_SAVE,
  MOBILE_DEVELOPMENT_PORTALS_FAILED,
  MOBILE_DEVELOPMENT_PORTALS_SAVED,
  MOBILE_DEVELOPMENT_RESUME_FAILED,
  MOBILE_DEVELOPMENT_SAVE_FAILED,
  MOBILE_DEVELOPMENT_STATUSES,
  MOBILE_DEVELOPMENT_STORIA_DONE,
  MOBILE_DEVELOPMENT_STORIA_FAILED,
  MOBILE_DEVELOPMENT_UNCONFIRMED,
  MOBILE_DEVELOPMENT_UNITS_PAGE,
  MOBILE_DEVELOPMENT_WEB_NOTE,
  MOBILE_DEVELOPMENTS_PAGE,
  MOBILE_PORTAL_OPERATION_STARTED,
  UNIT_COLUMNS,
  allocationQuestion,
  developmentChoices,
  developmentFormOf,
  developmentMainPatch,
  developmentPortalPlan,
  developmentRows,
  developmentSentence,
  toMobileAllocation,
  toMobileDevelopment,
  toMobileDevelopmentPortals,
  toMobileResync,
  toMobileUnit,
  toMobileUnitOperation,
  type DevelopmentCounts,
  type DevelopmentRow,
  type DevelopmentSelections,
  type DevelopmentStoria,
  type JobRow,
  type MobileDevelopmentForm,
  type UnitRow,
} from "@/lib/mobile-developments";
import { mobilePortalLogos } from "@/lib/mobile-portals";

type Db = SupabaseClient<Database>;
const INACCESSIBLE = "Ansamblu inaccesibil.";

/** Refuzul scris de regulile ansamblurilor ajunge la agent cu propoziția lui; un text tehnic, niciodată. */
function refuse(problem: unknown, fallback: string): never {
  if (problem instanceof Error && "status" in problem) throw problem;
  const sentence = developmentSentence(problem, fallback);
  if (sentence === INACCESSIBLE) throw apiError(404, MOBILE_DEVELOPMENT_GONE);
  throw apiError(sentence === MOBILE_DEVELOPMENT_NO_EDIT ? 403 : 409, sentence);
}

/** Ansamblul citit cu drepturile agentului și dreptul lui de editare, după aceeași regulă ca pe site. */
async function open(db: Db, id: string) {
  const { data, error } = await db.from("developments").select(DEVELOPMENT_COLUMNS).eq("id", id).is("deleted_at", null).maybeSingle();
  if (error || !data) throw apiError(404, MOBILE_DEVELOPMENT_GONE);
  const { data: allowed } = await db.rpc("can_access_development", { _id: id, _edit: true });
  return { row: data as DevelopmentRow, editable: allowed === true };
}

async function agentNames(db: Db, ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map();
  const { data } = await db.from("profiles").select("id,full_name").in("id", wanted);
  return new Map((data ?? []).flatMap((p) => (p.full_name ? [[p.id, p.full_name] as const] : [])));
}

export async function mobileDevelopments(db: Db, userId: string, input: { q?: string | undefined; status?: string | undefined; offset?: number | undefined }) {
  await assertMobileOrgActive(userId);
  const offset = input.offset ?? 0;
  let query = db.from("developments").select(DEVELOPMENT_COLUMNS, { count: "exact" }).is("deleted_at", null);
  const term = (input.q ?? "").replace(/[%,()\\]/g, " ").trim();
  if (term) query = query.or(`name.ilike.%${term}%,developer_name.ilike.%${term}%,city.ilike.%${term}%`);
  if (input.status && input.status in MOBILE_DEVELOPMENT_STATUSES) query = query.eq("status", input.status);
  const { data, error, count } = await query.order("name").order("id").range(offset, offset + MOBILE_DEVELOPMENTS_PAGE - 1);
  if (error) throw error;
  const rows = (data ?? []) as DevelopmentRow[];
  const ids = rows.map((row) => row.id);
  const [summaries, covers, agents, canResync] = await Promise.all([
    ids.length ? db.rpc("development_summaries", { _ids: ids }).then((r) => (r.error ? {} : ((r.data ?? {}) as Record<string, DevelopmentCounts>))) : {},
    developmentCovers(db, ids),
    agentNames(db, rows.map((row) => row.assigned_to)),
    mayResync(db, userId),
  ]);
  const total = count ?? rows.length;
  return {
    developments: rows.map((row) => toMobileDevelopment(row, (summaries as Record<string, DevelopmentCounts>)[row.id], covers.get(row.id) ?? null, row.assigned_to ? (agents.get(row.assigned_to) ?? null) : null)),
    total,
    nextOffset: offset + rows.length < total && rows.length > 0 ? offset + rows.length : null,
    statuses: developmentChoices().statuses,
    canResync,
    webNote: MOBILE_DEVELOPMENT_WEB_NOTE,
  };
}

async function developmentCovers(db: Db, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data } = await db.from("development_images").select("development_id,storage_path").in("development_id", ids).eq("is_primary", true);
  const signed = await signPhotoPaths(db, (data ?? []).map((image) => image.storage_path));
  return new Map((data ?? []).flatMap((image) => { const url = signed.get(image.storage_path); return url ? [[image.development_id, url] as const] : []; }));
}

/** Regula butonului „Resincronizează toate” de pe site: administratorul sau agentul a cel puțin unui ansamblu. */
async function mayResync(db: Db, userId: string): Promise<boolean> {
  const { data: org } = await db.rpc("current_org");
  if (!org) return false;
  const { readActorDevelopmentPermissions } = await import("@/lib/developments/development-permissions.server");
  type Reader = Parameters<typeof readActorDevelopmentPermissions>[0];
  const actor = await readActorDevelopmentPermissions(db as unknown as Reader, userId, org).catch(() => null);
  if (!actor) return false;
  const { data } = await db.from("developments").select("id,assigned_to").is("deleted_at", null).limit(1000);
  const { canEditAnyDevelopment } = await import("@/lib/developments/resync-view");
  return canEditAnyDevelopment({ userId, isAdmin: actor.unrestricted }, data ?? []);
}

const JOB_COLUMNS = "id,operation,status,total,processed,result,last_error" as const;

export async function mobileDevelopment(db: Db, userId: string, id: string) {
  await assertMobileOrgActive(userId);
  const { row, editable } = await open(db, id);
  const [summary, images, agents, clone, operation] = await Promise.all([
    db.rpc("development_unit_summary", { _id: id }),
    db.from("development_images").select("id,storage_path,position").eq("development_id", id).order("position").order("id").limit(100),
    agentNames(db, [row.assigned_to]),
    db.from("development_clone_jobs").select(JOB_COLUMNS).eq("development_id", id).eq("operation", "clone").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("development_clone_jobs").select(JOB_COLUMNS).eq("development_id", id).neq("operation", "clone").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const counts = summary.error ? null : (summary.data as DevelopmentCounts | null);
  const signed = await signPhotoPaths(db, (images.data ?? []).map((image) => image.storage_path));
  const photos = (images.data ?? []).flatMap((image) => { const url = signed.get(image.storage_path); return url ? [{ id: image.id, url }] : []; });
  const agent = row.assigned_to ? (agents.get(row.assigned_to) ?? null) : null;
  return {
    ...toMobileDevelopment(row, counts, photos[0]?.url ?? null, agent),
    description: row.description?.trim() || null,
    rows: developmentRows(row, counts, agent),
    photos,
    canEdit: editable,
    form: editable ? developmentFormOf(row) : null,
    choices: developmentChoices(),
    webNote: MOBILE_DEVELOPMENT_WEB_NOTE,
    allocation: toMobileAllocation(clone.data as JobRow | null),
    unitOperation: toMobileUnitOperation(operation.data as JobRow | null),
  };
}

/** Datele principale: aceleași verificări ca „Salvează” de pe site, scrise cu drepturile agentului. */
export async function mobileDevelopmentSave(db: Db, userId: string, id: string, form: Partial<MobileDevelopmentForm>) {
  await assertMobileOrgActive(userId);
  const { editable } = await open(db, id);
  if (!editable) throw apiError(403, MOBILE_DEVELOPMENT_NO_EDIT);
  let patch: ReturnType<typeof developmentMainPatch>;
  try {
    patch = developmentMainPatch(form);
  } catch (problem) {
    if (problem instanceof DevelopmentFormProblem) throw apiError(422, problem.message);
    throw problem;
  }
  if (Object.keys(patch).length > 0) {
    const { data, error } = await db.from("developments").update(patch as never).eq("id", id).select("id").maybeSingle();
    if (error) refuse(error, MOBILE_DEVELOPMENT_SAVE_FAILED);
    if (!data) throw apiError(403, MOBILE_DEVELOPMENT_NO_EDIT);
  }
  return mobileDevelopment(db, userId, id);
}

export async function mobileDevelopmentUnits(db: Db, userId: string, id: string, offset = 0) {
  await assertMobileOrgActive(userId);
  const { row: development } = await open(db, id);
  const { data, error, count } = await db
    .from("properties")
    .select(UNIT_COLUMNS, { count: "exact" })
    .eq("development_id", id)
    .is("deleted_at", null)
    .order("created_at")
    .order("id")
    .range(offset, offset + MOBILE_DEVELOPMENT_UNITS_PAGE - 1);
  if (error) throw error;
  const rows = (data ?? []) as unknown as UnitRow[];
  const ids = rows.map((row) => row.id);
  // MP2: aceeași funcție ca tabelul de unități de pe site; la o citire eșuată textul este „–”, nu „Nepublicat”.
  const { loadUnitPublishedPortals } = await import("@/lib/developments/unit-portals.server");
  const [published, covers] = await Promise.all([
    loadUnitPublishedPortals(db, development.organization_id, ids).catch(() => null),
    coverPhotos(db, ids),
  ]);
  const total = count ?? rows.length;
  return {
    units: rows.map((row) => toMobileUnit(row, published ? (published.get(row.id)?.length ?? 0) : null, covers.get(row.id) ?? null)),
    total,
    nextOffset: offset + rows.length < total && rows.length > 0 ? offset + rows.length : null,
  };
}

const portalCores = () => import("@/lib/developments/portal-cores.server");

async function readPortals(db: Db, userId: string, id: string, origin: string) {
  const { editable } = await open(db, id);
  const cores = await portalCores();
  const context = { supabase: db, userId };
  let selections: DevelopmentSelections;
  try {
    selections = (await cores.getDevelopmentPortalSelectionsCore(context, { id })) as DevelopmentSelections;
  } catch (problem) {
    return refuse(problem, MOBILE_DEVELOPMENT_GONE);
  }
  // Numerele și starea Storia doar completează cardurile: fără ele, bifele rămân de citit și de schimbat.
  const [states, storia] = await Promise.all([
    cores.getDevelopmentPortalStatesCore(context, { id }).catch(() => null),
    import("@/lib/portals/storia/development-publishing.server").then((m) => m.getDevelopmentPublishingCore(db, id)).catch(() => null),
  ]);
  return { selections, view: toMobileDevelopmentPortals({ selections, states, storia: storia as DevelopmentStoria | null, editable, logos: (portalId) => mobilePortalLogos(portalId, origin) }) };
}

export async function mobileDevelopmentPortals(db: Db, userId: string, id: string, origin: string) {
  await assertMobileOrgActive(userId);
  return (await readPortals(db, userId, id, origin)).view;
}

/** Bifele ansamblului: pleacă doar ce diferă și doar pe portalurile libere; o retragere cere întâi confirmarea agentului. */
export async function mobileDevelopmentPortalsSave(db: Db, userId: string, id: string, changes: { portalKey: string; enabled: boolean }[], confirmed: boolean) {
  await assertMobileOrgActive(userId);
  const { editable } = await open(db, id);
  if (!editable) throw apiError(403, MOBILE_DEVELOPMENT_NO_EDIT);
  const cores = await portalCores();
  const context = { supabase: db, userId };
  let selections: DevelopmentSelections;
  try {
    selections = (await cores.getDevelopmentPortalSelectionsCore(context, { id })) as DevelopmentSelections;
  } catch (problem) {
    return refuse(problem, MOBILE_DEVELOPMENT_GONE);
  }
  const plan = developmentPortalPlan(selections, changes);
  if (plan.sent.length === 0) return { saved: false, message: plan.held ?? MOBILE_DEVELOPMENT_NOTHING_TO_SAVE, question: null };
  if (plan.question && !confirmed) return { saved: false, message: null, question: plan.question };
  let result: Awaited<ReturnType<typeof cores.setDevelopmentPortalSelectionsCore>>;
  try {
    result = await cores.setDevelopmentPortalSelectionsCore(context, { id, changes: plan.sent });
  } catch (problem) {
    return refuse(problem, MOBILE_DEVELOPMENT_PORTALS_FAILED);
  }
  const message = result.jobId ? MOBILE_PORTAL_OPERATION_STARTED : result.changes.length ? MOBILE_DEVELOPMENT_PORTALS_SAVED : MOBILE_DEVELOPMENT_NOTHING_TO_SAVE;
  return { saved: true, message: plan.held ? `${message} ${plan.held}` : message, question: null };
}

export async function mobileDevelopmentResume(db: Db, userId: string, id: string, portalKey: string, confirm: boolean) {
  if (confirm !== true) throw apiError(400, MOBILE_DEVELOPMENT_UNCONFIRMED);
  await assertMobileOrgActive(userId);
  await open(db, id);
  try {
    const result = await (await portalCores()).resumeDevelopmentPortalUnitsCore({ supabase: db, userId }, { id, portalKey });
    return { started: Boolean(result.jobId), message: result.message ?? MOBILE_PORTAL_OPERATION_STARTED };
  } catch (problem) {
    return refuse(problem, MOBILE_DEVELOPMENT_RESUME_FAILED);
  }
}

/** Publicarea sau retragerea ansamblului pe contul de dezvoltator Storia: aceeași cerere ca butoanele de pe site. */
export async function mobileDevelopmentStoria(db: Db, userId: string, id: string, withdraw: boolean, confirm: boolean) {
  if (withdraw && confirm !== true) throw apiError(400, MOBILE_DEVELOPMENT_UNCONFIRMED);
  await assertMobileOrgActive(userId);
  const { editable } = await open(db, id);
  if (!editable) throw apiError(403, MOBILE_DEVELOPMENT_NO_EDIT);
  const { error } = await db.rpc("request_storia_development", { _id: id, _withdraw: withdraw });
  if (error) refuse(error, MOBILE_DEVELOPMENT_STORIA_FAILED);
  return { started: true, message: MOBILE_DEVELOPMENT_STORIA_DONE };
}

/** Anunțurile agenției care nu sunt în niciun ansamblu, ca în fereastra „Atașează proprietăți existente”. */
export async function mobileDevelopmentCandidates(db: Db, userId: string, id: string, q: string | undefined) {
  await assertMobileOrgActive(userId);
  const { row, editable } = await open(db, id);
  if (!editable) throw apiError(403, MOBILE_DEVELOPMENT_NO_EDIT);
  let query = db.from("properties").select("id,title,reference").eq("organization_id", row.organization_id).is("deleted_at", null).is("development_id", null);
  const term = (q ?? "").replace(/[%,()\\]/g, " ").trim();
  if (term) query = query.or(`title.ilike.%${term}%,reference.ilike.%${term}%`);
  const { data, error } = await query.order("title").order("id").limit(MOBILE_DEVELOPMENT_CANDIDATES);
  if (error) throw error;
  return { candidates: (data ?? []).map((p) => ({ id: p.id, title: p.title?.trim() || "Anunț fără titlu", reference: p.reference?.trim() || null })), max: CLONE_MAX };
}

/** Alocarea pornește lucrul din fundal al site-ului; drepturile și dublurile le decide baza de date. */
export async function mobileDevelopmentAllocate(db: Db, userId: string, id: string, propertyIds: string[], confirm: boolean) {
  await assertMobileOrgActive(userId);
  const { editable } = await open(db, id);
  if (!editable) throw apiError(403, MOBILE_DEVELOPMENT_NO_EDIT);
  const ids = [...new Set(propertyIds)];
  // Prima cerere întoarce doar întrebarea de pe site; lucrul pornește abia după „da”.
  if (confirm !== true) return { started: false, message: allocationQuestion(ids.length) };
  const { error } = await db.rpc("start_development_clone_job", { _development_id: id, _property_ids: ids });
  if (error) refuse(error, MOBILE_DEVELOPMENT_ALLOCATE_FAILED);
  return { started: true, message: MOBILE_ALLOCATION_STARTED };
}

/** „Resincronizează toate”: verificarea doar numără; pornirea cere confirmarea agentului. */
export async function mobileDevelopmentsResync(db: Db, userId: string, mode: "check" | "start", confirm: boolean) {
  if (mode === "start" && confirm !== true) throw apiError(400, MOBILE_DEVELOPMENT_UNCONFIRMED);
  await assertMobileOrgActive(userId);
  try {
    const { resyncDevelopmentsCore } = await import("@/lib/developments/resync.server");
    return toMobileResync(await resyncDevelopmentsCore({ supabase: db, userId }, mode));
  } catch (problem) {
    return refuse(problem, mode === "start" ? "Resincronizarea ansamblurilor nu a putut fi pornită." : "Resincronizarea ansamblurilor nu a putut fi verificată.");
  }
}
