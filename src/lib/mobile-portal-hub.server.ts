// MB3 — portalurile pentru aplicația de telefon. Fiecare operație verifică agenția activă și apoi cheamă ce cheamă
// site-ul: catalogul și activarea din `portal-activation.functions.ts` și `agency-portal-setup.functions.ts`,
// programarea din `publish-schedule.server.ts`, fereastra de grup din `bulk-start.server.ts` și `bulk-read.server.ts`,
// republicarea din `republish-run.server.ts`. Nicio cheie, parolă sau token nu ajunge în răspuns.
import { apiError } from "@/lib/api-route";
import { assertMobileOrgActive, userMessage } from "@/lib/mobile-api.server";
import { phonePageUrl } from "@/lib/mobile-links";
import { mobilePortalLogos } from "@/lib/mobile-portals";
import {
  BULK_TEXT,
  bulkActivityView,
  bulkListingRows,
  bulkStartAnswer,
  bulkView,
  type BulkItemRow,
  hiddenDynamicPortals,
  HUB_TEXT,
  hubDetail,
  type HubFacts,
  hubKind,
  hubList,
  hubRow,
  REPUBLISH_TEXT,
  republishBatchView,
  republishPreviewView,
  republishStartProblem,
  SCHEDULE_TEXT,
  scheduleMoment,
  STORIA_RENEW_TEXT,
} from "@/lib/mobile-portal-hub";

type Caller = { supabase: unknown; userId: string };
const ctx = (caller: Caller) => ({ supabase: caller.supabase, userId: caller.userId }) as never;

/** Refuzul site-ului ajunge la agent cu propoziția lui; „Acces refuzat” devine 403. */
function refuse(problem: unknown, fallback: string): never {
  if (problem instanceof Error && "status" in problem && (problem as { status?: unknown }).status === 403) throw apiError(403, problem.message);
  const text = userMessage(problem, fallback);
  throw apiError(/^Acces refuzat|nu poți|Nu poți/.test(text) ? 403 : 400, text);
}

/* ------------------------------------------------ Catalogul și activarea ------------------------------------------------ */

async function catalogFor(caller: Caller) {
  await assertMobileOrgActive(caller.userId);
  const activation = await import("@/lib/portal-activation.functions");
  const setup = await import("@/lib/agency-portal-setup.functions");
  const { getPortalDefinition } = await import("@/lib/portals/registry");
  let items: Awaited<ReturnType<typeof activation.agencyPortalCatalogForSession>>;
  try {
    items = await activation.agencyPortalCatalogForSession(ctx(caller));
  } catch (problem) {
    // Agentul primește refuzul paginii de pe site, nu o listă goală.
    if (problem instanceof Error && problem.message.startsWith("Acces refuzat")) throw apiError(403, HUB_TEXT.adminOnly);
    throw problem;
  }
  const { loadDynamicFeedPortals } = await import("@/lib/dynamic-feed-portals.server");
  // Numai portalurile adăugate din SuperAdmin se pot ascunde; o definiție fixă cu același identificator are prioritate.
  const hidden = new Set([...hiddenDynamicPortals(await loadDynamicFeedPortals())].filter((id) => getPortalDefinition(id)?.dynamic_feed === true));
  const factsOf = (id: string, mode: HubFacts["activation"]): HubFacts => ({
    id,
    activation: mode,
    fields: setup.agencyEditableFields(id).length,
    oauth: getPortalDefinition(id)?.authentication.includes("oauth") === true,
  });
  return { items: hubList(items, hidden), factsOf, setup, activation };
}

export async function mobileAgencyPortals(caller: Caller, origin: string) {
  const { items, factsOf } = await catalogFor(caller);
  return { intro: HUB_TEXT.intro, portals: items.map((item) => hubRow(item, factsOf(item.id, item.activation), mobilePortalLogos(item.id, origin))) };
}

async function detailFor(caller: Caller, portalId: string, origin: string) {
  const { items, factsOf, setup, activation } = await catalogFor(caller);
  const item = items.find((row) => row.id === portalId);
  // Un portal ascuns agențiilor, dezactivat sau necunoscut nu există pentru telefon.
  if (!item) throw apiError(404, HUB_TEXT.unknown);
  const organizationId = await activation.requireOrgAdminOrg(ctx(caller));
  const kind = hubKind(factsOf(item.id, item.activation));
  const confirmation = await import("@/lib/portal-confirmation.server");
  const [portalSetup, panel] = await Promise.all([
    item.id === "facebook_catalog" ? null : setup.loadAgencyPortalSetup(organizationId, item.id).catch(() => null),
    kind === "confirmation" ? confirmation.loadPortalConfirmationPanel(organizationId, item.id) : null,
  ]);
  const stats = panel?.state === "active" ? await confirmation.loadPortalConfirmationStats(organizationId, item.id).catch(() => null) : undefined;
  return hubDetail({
    item,
    setup: portalSetup,
    panel,
    stats,
    logos: mobilePortalLogos(item.id, origin),
    siteUrl: phonePageUrl(origin, item.id === "facebook_catalog" ? "/app/settings?tab=portals" : `/app/portaluri/${encodeURIComponent(item.id)}`),
    companyUrl: phonePageUrl(origin, "/app/settings?tab=agency"),
  });
}

export const mobileAgencyPortal = detailFor;

/**
 * Butoanele paginii unui portal. Fiecare trece prin funcția site-ului, care verifică din nou rolul, agenția, modul de
 * activare și, la portalurile adăugate din SuperAdmin, că nu sunt ascunse sau dezactivate. Telefonul nu poate cere o
 * acțiune pe care pagina lui nu o arată.
 */
export async function mobileAgencyPortalAct(caller: Caller, input: { id: string; action: "activate" | "request" | "cancel_request" | "deactivate"; consent?: boolean | undefined; confirmed?: boolean | undefined }, origin: string) {
  const before = await detailFor(caller, input.id, origin);
  const offered = before.actions.find((item) => item.id === input.action);
  if (!offered) throw apiError(409, before.kind === "site" ? HUB_TEXT.siteOnly : "Acțiunea nu mai este disponibilă pentru acest portal. Reîncarcă pagina.");
  if (offered.disabled) throw apiError(400, offered.disabled);
  if (input.action === "deactivate" && input.confirmed !== true) throw apiError(400, HUB_TEXT.confirmFirst);
  const activation = await import("@/lib/portal-activation.functions");
  const setup = await import("@/lib/agency-portal-setup.functions");
  let message: string;
  try {
    if (input.action === "activate") {
      await setup.setAgencyPortalActivation(ctx(caller), { portalId: input.id, activated: true });
      message = HUB_TEXT.activated;
    } else if (input.action === "deactivate") {
      await setup.setAgencyPortalActivation(ctx(caller), { portalId: input.id, activated: false });
      message = before.kind === "confirmation" ? HUB_TEXT.deactivatedWithdrawn : HUB_TEXT.deactivated;
    } else if (input.action === "cancel_request") {
      const organizationId = await activation.requireOrgAdminOrg(ctx(caller));
      const { cancelPortalConfirmation } = await import("@/lib/portal-confirmation.server");
      await cancelPortalConfirmation({ organizationId, userId: caller.userId, portalId: input.id });
      message = HUB_TEXT.cancelled;
    } else {
      const result = await activation.requestPortalActivationForSession(ctx(caller), { portalId: input.id, consent: input.consent === true });
      const notify = "providerNotify" in result ? (result.providerNotify as { status?: string; missing?: string[] } | null) : null;
      const { activationNoticeLabel } = await import("@/lib/portals/activation-notice");
      const label = activationNoticeLabel(input.id);
      message = "activated" in result ? HUB_TEXT.activated
        : before.kind === "confirmation" ? HUB_TEXT.sent
        : notify?.status === "incomplete" ? HUB_TEXT.noticeIncomplete(notify.missing ?? [])
        : HUB_TEXT.noticeSent(label ?? before.name);
    }
  } catch (problem) {
    refuse(problem, "Portalul nu a putut fi schimbat. Încearcă din nou.");
  }
  return { message, portal: await detailFor(caller, input.id, origin) };
}

/* ------------------------------------------------ Programarea și opțiunile din fișă ------------------------------------------------ */

async function propertyScope(caller: Caller, propertyId: string) {
  await assertMobileOrgActive(caller.userId);
  const portals = await import("@/lib/portals.functions");
  try {
    const scope = await portals.resolvePublishingOrg(ctx(caller));
    await portals.assertPortalPropertyAccess({ organizationId: scope.organizationId, propertyId, agentOnly: scope.agentOnly, userId: caller.userId });
    return { portals, ...scope };
  } catch (problem) {
    throw apiError(403, userMessage(problem, "Nu poți publica această proprietate."));
  }
}

async function cellOf(caller: Caller, scope: Awaited<ReturnType<typeof propertyScope>>, propertyId: string, portalId: string) {
  const matrix = await scope.portals.loadPropertiesPortalMatrix({ organizationId: scope.organizationId, superadmin: scope.superadmin, supabase: caller.supabase as never, propertyIds: [propertyId] });
  const cell = (matrix.properties[propertyId] ?? []).find((row) => row.portalId === portalId && row.availability === "available");
  if (!cell) throw apiError(404, HUB_TEXT.unknown);
  if (!matrix.canManage) throw apiError(403, "Nu poți schimba portalurile acestui anunț.");
  return { cell, cells: matrix.properties[propertyId] ?? [], blocked: matrix.contactBlocks?.[propertyId] ?? null };
}

const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;

/** Creare sau, cu o programare deja făcută, mutare la altă oră: anularea celei vechi și programarea celei noi, ca din fila Publicare. */
export async function mobileSchedulePortal(caller: Caller, input: { id: string; portalId: string; date: string; time: string }) {
  const scope = await propertyScope(caller, input.id);
  const { cell } = await cellOf(caller, scope, input.id, input.portalId);
  const moment = scheduleMoment(input.date, input.time, Date.now());
  if ("problem" in moment) throw apiError(400, moment.problem);
  const db = await admin();
  const schedules = await import("@/lib/portals/publish-schedule.server");
  try {
    await schedules.cancelActiveSchedules(db, { organizationId: scope.organizationId, propertyId: input.id, portalKeys: [cell.portalId], actorId: caller.userId, reason: "Mutată de utilizator la altă oră." });
    await schedules.schedulePortalPublishCore(db, {
      organizationId: scope.organizationId,
      propertyId: input.id,
      portalId: cell.portalId,
      scheduledAt: moment.iso,
      ...(cell.promotionFlag ? { promoted: cell.promoted } : {}),
      actorId: caller.userId,
      superadmin: scope.superadmin,
      activated: scope.portals.activatedPortalIds,
    });
  } catch (problem) {
    refuse(problem, SCHEDULE_TEXT.failed);
  }
  return { done: true, message: SCHEDULE_TEXT.saved(cell.portalName, moment.iso) };
}

export async function mobileCancelSchedule(caller: Caller, input: { id: string; portalId: string }) {
  const scope = await propertyScope(caller, input.id);
  const { cell } = await cellOf(caller, scope, input.id, input.portalId);
  const { cancelActiveSchedules } = await import("@/lib/portals/publish-schedule.server");
  const cancelled = await cancelActiveSchedules(await admin(), { organizationId: scope.organizationId, propertyId: input.id, portalKeys: [cell.portalId], actorId: caller.userId, reason: "Anulată de utilizator." });
  return cancelled > 0 ? { done: true, message: SCHEDULE_TEXT.cancelled(cell.portalName) } : { done: false, message: SCHEDULE_TEXT.nothing };
}

/** „Publică acum” pe o programare și „Retrimite” pe un anunț refuzat: aceeași trimitere în coadă ca butoanele de pe site. */
export async function mobilePortalSend(caller: Caller, input: { id: string; portalId: string; action: "publish_now" | "resend" }) {
  const scope = await propertyScope(caller, input.id);
  const { cell, cells, blocked } = await cellOf(caller, scope, input.id, input.portalId);
  if (blocked) throw apiError(400, blocked);
  const { selectedPortalsMissingMessage } = await import("@/lib/property-publish-flow");
  const missing = selectedPortalsMissingMessage([cell.portalId], cells.map((row) => ({ portalId: row.portalId, portalName: row.portalName, missing: row.missingRequirements.map((label) => ({ label })) })));
  if (missing) throw apiError(400, missing);
  const { enqueuePublishJobsForOrg } = await import("@/lib/portals/publish-enqueue.server");
  const db = await admin();
  const out = await enqueuePublishJobsForOrg({
    organizationId: scope.organizationId,
    superadmin: scope.superadmin,
    actorId: caller.userId,
    data: { propertyId: input.id, selections: [{ portalId: cell.portalId, enabled: true, ...(cell.promotionFlag ? { promoted: cell.promoted } : {}) }], syncExisting: true },
    loadAdmin: async () => db,
    activatedPortalIds: scope.portals.activatedPortalIds,
  });
  const row = out.results.find((result) => result.portalId === cell.portalId);
  if (!row?.queued) return { done: false, message: row?.message ?? "Anunțul nu a putut fi trimis." };
  return { done: true, message: row.message ?? (input.action === "resend" ? SCHEDULE_TEXT.resent(cell.portalName) : SCHEDULE_TEXT.sentNow(cell.portalName)) };
}

export async function mobileStoriaRenew(caller: Caller, input: { id: string; override: boolean | null }) {
  const scope = await propertyScope(caller, input.id);
  await cellOf(caller, scope, input.id, "storia");
  const { writePropertyStoriaAutoRenew, readPropertyStoriaAutoRenew } = await import("@/lib/portals/storia/auto-renew-property.server");
  try {
    const saved = await writePropertyStoriaAutoRenew({ organizationId: scope.organizationId, propertyId: input.id, override: input.override, actorId: caller.userId, superadmin: scope.superadmin });
    const { storiaRenewView } = await import("@/lib/mobile-portal-hub");
    return { message: saved.queued ? STORIA_RENEW_TEXT.saved : STORIA_RENEW_TEXT.later, storiaRenew: storiaRenewView(await readPropertyStoriaAutoRenew({ organizationId: scope.organizationId, propertyId: input.id })) };
  } catch (problem) {
    refuse(problem, "Prelungirea automată nu a putut fi salvată.");
  }
}

/* ------------------------------------------------ Publicare și retragere în grup ------------------------------------------------ */

async function publishingOrg(caller: Caller) {
  await assertMobileOrgActive(caller.userId);
  const portals = await import("@/lib/portals.functions");
  try {
    return await portals.resolvePublishingOrg(ctx(caller));
  } catch (problem) {
    throw apiError(403, userMessage(problem, "Nu poți publica pe portaluri."));
  }
}

export async function mobileBulkState(caller: Caller, input: { propertyIds: string[]; enabled: boolean }, origin: string) {
  const org = await publishingOrg(caller);
  const ids = [...new Set(input.propertyIds)].sort();
  const { loadPortalBulkOverview } = await import("@/lib/portals/bulk-read.server");
  const { loadBulkSelectionState } = await import("@/lib/portals/bulk-start.server");
  try {
    // O citire eșuată rămâne eroare: fără stare nu se afirmă nimic și nu se poate aplica nimic.
    const [overview, state] = await Promise.all([
      loadPortalBulkOverview({ organizationId: org.organizationId, agentOnly: org.agentOnly }),
      loadBulkSelectionState({ organizationId: org.organizationId, agentOnly: org.agentOnly, userId: caller.userId, propertyIds: ids, enabled: input.enabled }),
    ]);
    return bulkView(overview, state, input.enabled, (portalId) => mobilePortalLogos(portalId, origin));
  } catch (problem) {
    if (problem instanceof Error && "status" in problem) throw problem;
    throw apiError(503, BULK_TEXT.stateFailed);
  }
}

export async function mobileBulkStart(caller: Caller, input: { propertyIds: string[]; portals: { portalId: string; promoted?: boolean | undefined }[]; enabled: boolean; confirmed?: boolean | undefined }) {
  if (input.confirmed !== true) throw apiError(400, BULK_TEXT.confirmFirst);
  const org = await publishingOrg(caller);
  const { startPortalBulkSelectionCore } = await import("@/lib/portals/bulk-start.server");
  try {
    const result = await startPortalBulkSelectionCore({
      organizationId: org.organizationId,
      superadmin: org.superadmin,
      agentOnly: org.agentOnly,
      userId: caller.userId,
      propertyIds: [...new Set(input.propertyIds)].sort(),
      portals: input.portals.map((portal) => ({ portalId: portal.portalId, promoted: input.enabled ? portal.promoted === true : false })),
      enabled: input.enabled,
    });
    return bulkStartAnswer(result, input.enabled);
  } catch (problem) {
    refuse(problem, "Acțiunea în grup nu a putut fi pornită.");
  }
}

/** Progresul acțiunilor pornite de utilizator și, pentru loturile date, rezultatul pe fiecare anunț (citit cu drepturile lui). */
export async function mobileBulkActivity(caller: Caller, input: { since?: string | undefined; jobIds?: string[] | undefined }) {
  const org = await publishingOrg(caller);
  const { loadPortalBulkActivity } = await import("@/lib/portals/bulk-read.server");
  const activity = bulkActivityView(await loadPortalBulkActivity({ organizationId: org.organizationId, userId: caller.userId, since: input.since }).catch(() => {
    throw apiError(503, "Progresul nu a putut fi citit.");
  }));
  const jobIds = [...new Set(input.jobIds ?? [])];
  if (jobIds.length === 0) return { ...activity, listings: [] };
  const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
  const db = caller.supabase as Awaited<ReturnType<typeof admin>>;
  const { data: items, error } = await readPortalRows(() => db.from("portal_bulk_items").select("id,property_id,portal_key,enabled,status,message").in("job_id", jobIds).order("id"));
  if (error) throw apiError(503, "Progresul nu a putut fi citit.");
  const rows = (items ?? []) as BulkItemRow[];
  const propertyIds = [...new Set(rows.map((row) => row.property_id))];
  const { data: properties } = propertyIds.length ? await readPortalRows(() => db.from("properties").select("id,reference,title").in("id", propertyIds).order("id")) : { data: [] };
  const titles = new Map(((properties ?? []) as { id: string; reference: string | null; title: string | null }[]).map((row) => [row.id, [row.reference, row.title].filter(Boolean).join(" · ") || "Anunț"]));
  const { portalDisplayName } = await import("@/lib/portals/registry");
  const { FACEBOOK_CATALOG_PORTAL_KEY } = await import("@/lib/facebook-catalog-status");
  const { BULK_CATALOG_NAME } = await import("@/lib/portals/bulk-catalog");
  return { ...activity, listings: bulkListingRows(rows, (id) => titles.get(id) ?? "Anunț", (portalId) => (portalId === FACEBOOK_CATALOG_PORTAL_KEY ? BULK_CATALOG_NAME : portalDisplayName(portalId as never))) };
}

/* ------------------------------------------------ Republicarea ------------------------------------------------ */

export async function mobileRepublish(caller: Caller, input: { scope?: "mine" | "all" | undefined; batchId?: string | undefined }) {
  const org = await publishingOrg(caller);
  const run = await import("@/lib/portals/republish-run.server");
  const preview = republishPreviewView(await run.republishPreviewCore(org, caller.userId, { scope: input.scope ?? "mine", portalKeys: null }));
  const batchId = input.batchId ?? preview.activeBatchId;
  // Lotul se citește cu drepturile celui care cere; unul care nu se mai vede lasă doar previzualizarea.
  const batch = batchId ? await run.republishBatchCore(caller.supabase, batchId).then(republishBatchView).catch(() => null) : null;
  return { ...preview, batch };
}

export async function mobileRepublishStart(caller: Caller, input: { scope?: "mine" | "all" | undefined; confirmed?: boolean | undefined }) {
  if (input.confirmed !== true) throw apiError(400, REPUBLISH_TEXT.confirmFirst);
  const org = await publishingOrg(caller);
  const run = await import("@/lib/portals/republish-run.server");
  try {
    const started = await run.startRepublishCore(org, caller.userId, { scope: input.scope ?? "mine", portalKeys: null });
    return { batchId: started.batchId as string, message: REPUBLISH_TEXT.started };
  } catch (problem) {
    if (problem instanceof Error && "status" in problem) throw problem;
    throw apiError(409, republishStartProblem(problem instanceof Error ? problem.message : ""));
  }
}

export async function mobileRepublishStop(caller: Caller, input: { batchId: string }) {
  await publishingOrg(caller);
  const run = await import("@/lib/portals/republish-run.server");
  try {
    await run.stopRepublishCore(caller.supabase, input.batchId);
  } catch (problem) {
    refuse(problem, "Republicarea nu a putut fi oprită.");
  }
  return { message: "Restul republicării a fost oprit." };
}
