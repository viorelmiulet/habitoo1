import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { resolvePublishingOrg } from "@/lib/portals.functions";
import { portalDisplayName, getPortalDefinition, type PortalId } from "@/lib/portals/registry";
import { republishIsStalled } from "@/lib/portals/publication-resilience";
import {
  REPUBLISH_BUSY_MESSAGE,
  republishBatchPairs,
  planRepublishWithDevelopments,
  countByPortal,
  effectiveRepublishScope,
  republishStartArgs,
  staggerRepublishPairs,
} from "@/lib/portals/republish";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const inputSchema = z.object({
  organizationId: z.string().uuid().optional(),
  scope: z.enum(["mine", "all"]).default("mine"),
  portalKeys: z.array(z.string().min(1).max(40)).max(40).nullable().default(null),
});

const label = (id: string) => (getPortalDefinition(id) ? portalDisplayName(id as PortalId) : id);

async function prepare(context: unknown, data: z.infer<typeof inputSchema>) {
  const ctx = context as { userId: string };
  const org = await resolvePublishingOrg(context as never, data.organizationId);
  const scope = effectiveRepublishScope(data.scope, org.agentOnly);
  const admin = await loadAdmin();
  const { loadRepublishCandidates, loadRepublishDevelopments } = await import("@/lib/portals/republish.server");
  const portalFilter = data.portalKeys && data.portalKeys.length ? data.portalKeys : null;
  const [found, dev] = await Promise.all([
    loadRepublishCandidates(admin, { organizationId: org.organizationId, userId: ctx.userId, scope, portalFilter, superadmin: org.superadmin }),
    loadRepublishDevelopments(admin, { organizationId: org.organizationId, userId: ctx.userId, scope, portalFilter }),
  ]);
  // Each listing once; development units never travel as separate adverts on a development platform.
  const keep = (list: typeof found.queued) => planRepublishWithDevelopments({ pairs: list, developments: dev.developments, unitDevelopment: dev.unitDevelopment }).pairs;
  const pairs = { ...found, queued: keep(found.queued), retry: keep(found.retry) };
  const plan = planRepublishWithDevelopments({ pairs: republishBatchPairs(pairs), developments: dev.developments, unitDevelopment: dev.unitDevelopment });
  return { admin, org, scope, pairs, plan, developments: dev.developments, userId: ctx.userId };
}

async function activeBatch(admin: Awaited<ReturnType<typeof loadAdmin>>, organizationId: string) {
  await admin.rpc("close_stale_republish_batches", { _org: organizationId });
  const { data } = await admin.from("portal_republish_batches").select("id").eq("organization_id", organizationId).eq("status", "running").maybeSingle();
  return data?.id ?? null;
}

export const getRepublishPreview = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { admin, org, scope, pairs, plan, developments } = await prepare(context, data);
    const queued = countByPortal(pairs.queued);
    const retry = countByPortal(pairs.retry);
    const devs = countByPortal(developments.map((d) => ({ propertyId: d.developmentId, portalId: d.portalId })));
    const portalIds = [...new Set([...Object.keys(queued), ...Object.keys(retry), ...Object.keys(devs)])];
    return {
      canChooseScope: !org.agentOnly,
      scope,
      activeBatchId: await activeBatch(admin, org.organizationId),
      listings: new Set([...pairs.queued, ...pairs.retry].map((p) => p.propertyId)).size,
      portals: new Set([...Object.keys(queued), ...Object.keys(retry)]).size,
      developments: plan.developmentIds.length,
      perPortal: portalIds.map((portalId) => ({ portalId, name: label(portalId), queued: queued[portalId] ?? 0, retry: retry[portalId] ?? 0, autoPull: 0, developments: devs[portalId] ?? 0 })),
    };
  });

export const startRepublish = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { admin, org, scope, plan, userId } = await prepare(context, data);
    if (await activeBatch(admin, org.organizationId)) throw new Error("O republicare rulează deja pentru agenție. Așteaptă să se termine.");
    const batchPairs = plan.pairs;
    if (batchPairs.length === 0 && plan.developmentIds.length === 0) throw new Error("Nu există anunțuri publicate de republicat.");
    // One RPC = one transaction: batch, all jobs, audit and worker arm. Nothing is left half-done.
    const { data: started, error } = await admin.rpc("start_portal_republish_batch", republishStartArgs({
      organizationId: org.organizationId, userId, scope, portalKeys: data.portalKeys ?? [], kind: "republish",
      operation: "republish", superadmin: org.superadmin, syncExisting: true, skippedItems: [],
      pairs: staggerRepublishPairs(batchPairs, Date.now()), busyMessage: REPUBLISH_BUSY_MESSAGE,
      developments: plan.developmentIds,
    }));
    if (error || !started) {
      if ((error as { code?: string } | null)?.code === "23505") throw new Error("O republicare rulează deja pentru agenție. Așteaptă să se termine.");
      throw new Error("Republicarea nu a putut fi pornită.");
    }
    const out = started as { batch_id: string; queued?: number; developments?: number };
    return { batchId: out.batch_id, listings: out.queued ?? batchPairs.length, developments: out.developments ?? 0 };
  });

export const getRepublishBatch = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ batchId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    // RLS: doar membrii agenției (sau superadmin) văd lotul.
    const { data: batch } = await context.supabase.from("portal_republish_batches").select("*").eq("id", data.batchId).maybeSingle();
    if (!batch) throw new Error("Republicarea nu a fost găsită.");
    const admin = await loadAdmin();
    const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
    const { data: jobs, error: jobsError } = await readPortalRows(() => admin.from("portal_publish_jobs").select("property_id,portal_key,status,result_action,result_message,finished_at").eq("republish_batch_id", batch.id));
    if (jobsError) throw new Error("Progresul republicării nu a putut fi citit.");
    const queued = (jobs ?? []).filter((j) => j.status === "queued" || j.status === "running").length;
    const errors = (jobs ?? []).filter((j) => j.status === "error");
    const skippedItems = [
      ...((batch.skipped_items ?? []) as { propertyId: string; portalId: string; message: string }[]),
      ...(jobs ?? []).filter((j) => j.status === "done" && (j.result_action === "skipped" || j.result_action === "cancelled")).map((j) => ({ propertyId: j.property_id, portalId: j.portal_key, message: j.result_message ?? "Sărit." })),
    ];
    const ids = [...new Set([...errors.map((e) => e.property_id), ...skippedItems.map((s) => s.propertyId)])];
    const { data: props } = ids.length ? await readPortalRows(() => admin.from("properties").select("id,reference,title").in("id", ids)) : { data: [] };
    const developmentsTotal = (batch.developments_total as number | null) ?? 0;
    const { data: devJobs } = developmentsTotal > 0
      ? await readPortalRows(() => admin.from("storia_development_jobs").select("development_id,status,last_error").eq("republish_batch_id", batch.id))
      : { data: [] };
    const devErrors = (devJobs ?? []).filter((j) => j.status === "error");
    const { data: devNames } = devErrors.length ? await readPortalRows(() => admin.from("developments").select("id,name").in("id", devErrors.map((e) => e.development_id))) : { data: [] };
    const ref = (id: string) => { const p = (props ?? []).find((x) => x.id === id); return p?.reference ?? p?.title ?? id.slice(0, 8); };
    return {
      id: batch.id,
      stalled: batch.status === "running" && republishIsStalled(batch.created_at, (jobs ?? []).reduce<string | null>((last, j) => j.finished_at && (!last || j.finished_at > last) ? j.finished_at : last, null)),
      status: batch.status as string, total: batch.total as number, succeeded: batch.succeeded as number,
      failed: batch.failed as number, skipped: skippedItems.length, pending: queued,
      listingsQueued: (jobs ?? []).length,
      developments: {
        total: developmentsTotal,
        succeeded: (devJobs ?? []).filter((j) => j.status === "done").length,
        failed: devErrors.length,
        pending: (devJobs ?? []).filter((j) => j.status === "queued" || j.status === "running").length,
        errors: devErrors.map((e) => ({ development: (devNames ?? []).find((d) => d.id === e.development_id)?.name ?? e.development_id.slice(0, 8), portal: label("storia"), message: e.last_error ?? "Eroare." })),
      },
      errors: errors.map((e) => ({ listing: ref(e.property_id), portal: label(e.portal_key), message: e.result_message ?? "Eroare." })),
      skippedItems: skippedItems.map((s) => ({ listing: ref(s.propertyId), portal: label(s.portalId), message: s.message })),
    };
  });

export const stopRepublishBatch = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ batchId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: cancelled, error } = await context.supabase.rpc("cancel_portal_republish_batch", { _batch: data.batchId });
    if (error) throw new Error("Republicarea nu a putut fi oprită; verifică accesul și progresul lotului.");
    return { cancelled };
  });
