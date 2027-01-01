/**
 * HP1 — acțiunile de portal propuse de Habi, pe server.
 *
 * Propunerea nu scrie nimic: citește starea ca fila Publicare și pregătește cardul. La aprobare totul se citește din
 * nou, cu drepturile celui care aprobă, iar execuția cheamă exact funcțiile publicării manuale: verificarea anunțului
 * și coada de publicare (`enqueuePublishJobsForOrg`), programarea (`schedulePortalPublishCore`) și anularea ei
 * (`cancelActiveSchedules`). Promovările, ștergerea, prețul și activarea unui portal nu se ating de aici.
 */
import type { AiActor } from "../../gateway/types";
import type { AiToolExecution } from "../../tools/executors.server";
import type { CrmActionProposal } from "../crm/actions";
import { argumentsFingerprint } from "../../security/approval";
import { propertyStatusLabels } from "@/lib/labels";
import {
  PORTAL_ACTION_MAX_PROPERTIES,
  PORTAL_ACTION_SCHEMAS,
  PORTAL_NO_CLIENT,
  PORTAL_PROPOSAL_STALE,
  PORTAL_TOO_MANY,
  isPortalActionTool,
  planPortalAction,
  portalApprovalProblem,
  portalExecutionText,
  portalOutcomeText,
  portalProposalCard,
  resolvePortals,
  romaniaScheduleMoment,
  type PortalActionTool,
  type PortalJobOutcome,
  type PortalLock,
  type PortalSnapshot,
  type PortalStepResult,
  type PortalTarget,
} from "./actions";

type Row = Record<string, unknown>;
type Scope = { organizationId: string; superadmin: boolean; agentOnly: boolean };

export const PORTAL_NOT_VISIBLE = "Anunțul nu există sau nu ai acces la el.";
export const PORTAL_NOT_RESPONSIBLE = "Nu ai drept de publicare pentru acest anunț: pe portaluri lucrează agentul responsabil sau administratorul agenției.";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type Loaded = { ok: true; scope: Scope; snapshots: PortalSnapshot[] } | { ok: false; message: string; code: "denied" | "not_found" | "failed" };

/**
 * Starea anunțurilor pe portaluri, citită cu funcțiile filei Publicare și cu drepturile utilizatorului: agenția și
 * rolul (`resolvePublishingOrg`), agentul responsabil (`assertPortalPropertyAccess`), matricea de portaluri, locurile,
 * operațiunile în curs, programările și câmpurile obligatorii.
 */
export async function loadPortalSnapshots(db: unknown, actor: AiActor, propertyIds: readonly string[]): Promise<Loaded> {
  const portals = await import("@/lib/portals.functions");
  let scope: Scope;
  try {
    scope = await portals.resolvePublishingOrg({ supabase: db, userId: actor.userId } as never, actor.organizationId);
  } catch {
    return { ok: false, message: "Nu ai drept de publicare pe portaluri.", code: "denied" };
  }
  if (scope.organizationId !== actor.organizationId) return { ok: false, message: PORTAL_NOT_VISIBLE, code: "not_found" };

  const admin = await loadAdmin();
  const ids = [...new Set(propertyIds)];
  const { data: found, error } = await admin
    .from("properties")
    .select("id,reference,title,status,publish_status,assigned_to,price,sale_price,rent_price")
    .eq("organization_id", scope.organizationId)
    .is("deleted_at", null)
    .in("id", ids);
  if (error) return { ok: false, message: "Anunțul nu a putut fi citit.", code: "failed" };
  const properties = new Map(((found ?? []) as unknown as Row[]).map((row) => [String(row["id"]), row]));
  if (ids.some((id) => !properties.has(id))) return { ok: false, message: PORTAL_NOT_VISIBLE, code: "not_found" };
  // Un anunț pe care ecranele nu i-l arată utilizatorului nu ajunge nici aici, nici măcar cu referința lui.
  const visible = await (db as typeof admin).from("properties").select("id").eq("organization_id", scope.organizationId).in("id", ids);
  const seen = new Set(((visible.data ?? []) as { id: string }[]).map((row) => row.id));
  if (visible.error || ids.some((id) => !seen.has(id))) return { ok: false, message: PORTAL_NOT_VISIBLE, code: "not_found" };
  for (const id of ids) {
    try {
      await portals.assertPortalPropertyAccess({ organizationId: scope.organizationId, propertyId: id, agentOnly: scope.agentOnly, userId: actor.userId });
    } catch {
      return { ok: false, message: `${String(properties.get(id)?.["reference"] ?? "Anunțul")}: ${PORTAL_NOT_RESPONSIBLE}`, code: "denied" };
    }
  }

  const [{ mobilePortalLock, mobilePortalLockReason, mobilePortalRows, mobilePortalRules }, { loadMobilePortalContext }, { loadPropertyCompleteness }] = await Promise.all([
    import("@/lib/mobile-portals"),
    import("@/lib/mobile-portals.server"),
    import("@/lib/property-completeness.server"),
  ]);
  try {
    const [matrix, schedules, contexts, completeness] = await Promise.all([
      portals.loadPropertiesPortalMatrix({ organizationId: scope.organizationId, superadmin: scope.superadmin, supabase: db, propertyIds: ids } as never),
      admin.from("portal_publish_schedules").select("property_id, portal_key, scheduled_at").eq("organization_id", scope.organizationId).eq("status", "scheduled").in("property_id", ids),
      Promise.all(ids.map((id) => loadMobilePortalContext({ organizationId: scope.organizationId, propertyId: id, userId: actor.userId }))),
      Promise.all(ids.map((id) => loadPropertyCompleteness(db as never, id).then((result) => result.message).catch(() => "Câmpurile obligatorii ale anunțului nu au putut fi verificate."))),
    ]);
    const scheduled = new Map(((schedules.data ?? []) as { property_id: string; portal_key: string; scheduled_at: string }[]).map((row) => [`${row.property_id}:${row.portal_key}`, row.scheduled_at]));

    const snapshots = ids.map((id, index): PortalSnapshot => {
      const property = properties.get(id) as Row;
      const cells = (matrix.properties[id] ?? []).filter((cell) => cell.availability === "available");
      const contactBlock = matrix.contactBlocks?.[id] ?? null;
      // Programarea se judecă separat: altfel ar ascunde ce lipsește din anunț sau lipsa locurilor.
      const rules = mobilePortalRules({ ...(contexts[index] as object), scheduled: new Set<string>(), contactBlock, canManage: matrix.canManage });
      const rows = new Map(mobilePortalRows(cells, rules, "").map((row) => [row.id, row]));
      return {
        propertyId: id,
        reference: String(property["reference"] ?? "Anunț"),
        title: String(property["title"] ?? "fără titlu"),
        status: String(property["status"]),
        statusLabel: propertyStatusLabels[String(property["status"])] ?? String(property["status"]),
        sitePublished: property["publish_status"] === "published",
        listingMissing: completeness[index] ?? null,
        contactBlock,
        contentKey: argumentsFingerprint(JSON.stringify([property["status"], property["publish_status"], property["assigned_to"], property["price"], property["sale_price"], property["rent_price"], property["title"]])),
        portals: cells.flatMap((cell) => {
          const row = rows.get(cell.portalId);
          if (!row) return [];
          const lock = mobilePortalLock(cell, rules);
          return [{
            id: cell.portalId,
            name: row.name,
            selected: cell.selected,
            stateLabel: row.stateLabel,
            published: row.state === "published" || row.state === "in_feed",
            failed: row.state === "error" || Boolean(row.error),
            lock: lock as PortalLock | null,
            lockReason: lock ? mobilePortalLockReason(lock, cell, rules) : null,
            missing: cell.missingRequirements,
            scheduledAt: scheduled.get(`${id}:${cell.portalId}`) ?? null,
            slots: row.slots,
            promotedSaved: cell.promotionFlag === true && cell.promoted === true,
            promotionFlag: cell.promotionFlag === true,
          }];
        }),
      };
    });
    return { ok: true, scope, snapshots };
  } catch (problem) {
    console.error("[habi-portal] state read failed", problem instanceof Error ? problem.message.slice(0, 200) : "");
    return { ok: false, message: "Starea de pe portaluri nu a putut fi citită. Încearcă din nou.", code: "failed" };
  }
}

type Prepared =
  | { ok: true; tool: PortalActionTool; scope: Scope; snapshots: PortalSnapshot[]; portalIds: string[]; scheduledAt: string | null; plan: Extract<ReturnType<typeof planPortalAction>, { ok: true }>; data: Row }
  | { ok: false; message: string; code: "denied" | "invalid_input" | "not_found" | "failed" };

/** Validarea, citirea stării și planul: aceiași pași la propunere și la aprobare. */
async function prepare(db: unknown, actor: AiActor, tool: string, args: unknown, now: number): Promise<Prepared> {
  if (!isPortalActionTool(tool)) return { ok: false, message: "Acțiunea cerută nu există.", code: "invalid_input" };
  if (!db) return { ok: false, message: PORTAL_NO_CLIENT, code: "denied" };
  const parsed = PORTAL_ACTION_SCHEMAS[tool].safeParse(args ?? {});
  if (!parsed.success) return { ok: false, message: "Datele acțiunii propuse sunt incomplete sau invalide: precizează anunțul, portalul și, la programare, data și ora.", code: "invalid_input" };
  const data = parsed.data as Row;
  const propertyIds = [...new Set((data["propertyIds"] as string[] | null | undefined) ?? [])];
  if (propertyIds.length === 0) return { ok: false, message: "Precizează anunțul.", code: "invalid_input" };
  if (propertyIds.length > PORTAL_ACTION_MAX_PROPERTIES) return { ok: false, message: PORTAL_TOO_MANY, code: "invalid_input" };

  const loaded = await loadPortalSnapshots(db, actor, propertyIds);
  if (!loaded.ok) return loaded;
  const available = new Map(loaded.snapshots.flatMap((snapshot) => snapshot.portals.map((portal) => [portal.id, { id: portal.id, name: portal.name }] as const)));
  let resolved = resolvePortals(data["portals"] as string[], [...available.values()]);
  if (!resolved.ok) {
    // HP3: un portal activat care lipsește din starea citită nu este „neactivat”: starea lui nu a putut fi citită.
    const { loadAgencyPortals } = await import("./agency-portals.server");
    const agency = await loadAgencyPortals(loaded.scope.organizationId).catch(() => null);
    if (agency) {
      resolved = resolvePortals(data["portals"] as string[], [...available.values()], {
        unreadable: [...agency.unreadable, ...agency.active.filter((portal) => !available.has(portal.id))],
        soon: agency.soon,
      });
    }
    if (!resolved.ok) return { ok: false, message: resolved.message, code: resolved.unreadable ? "failed" : "invalid_input" };
  }

  const scheduledAt = tool === "portal_schedule" ? romaniaScheduleMoment(String(data["date"]), String(data["time"])) : null;
  const plan = planPortalAction(tool, loaded.snapshots, resolved.ids, { scheduledAt, now });
  if (!plan.ok) return { ok: false, message: plan.message, code: "invalid_input" };
  return { ok: true, tool, scope: loaded.scope, snapshots: loaded.snapshots, portalIds: resolved.ids, scheduledAt, plan, data };
}

/** Propunerea arătată pe card. Nimic nu se scrie și niciun portal nu este chemat. */
export async function proposePortalAction(
  db: unknown,
  actor: AiActor,
  tool: string,
  args: unknown,
  now: number = Date.now(),
): Promise<{ ok: true; proposal: CrmActionProposal } | { ok: false; message: string; code: "denied" | "invalid_input" | "not_found" | "failed" }> {
  // HP4: o selecție sau peste 10 anunțuri numite devin un lot, cu un singur card.
  const { isPortalBatchRequest, proposePortalBatch } = await import("./batch.server");
  if (isPortalBatchRequest(tool, args)) {
    if (!db) return { ok: false, message: PORTAL_NO_CLIENT, code: "denied" };
    const parsed = PORTAL_ACTION_SCHEMAS[tool].safeParse(args ?? {});
    if (!parsed.success) return { ok: false, message: "Datele acțiunii propuse sunt incomplete sau invalide: precizează anunțurile sau selecția și portalul.", code: "invalid_input" };
    return proposePortalBatch(db, actor, tool, parsed.data as Row, now);
  }
  const prepared = await prepare(db, actor, tool, args, now);
  if (!prepared.ok) return prepared;
  const card = portalProposalCard(prepared.tool, prepared.plan, prepared.snapshots, { scheduledAt: prepared.scheduledAt, now });
  const argumentsJson = JSON.stringify({
    propertyIds: prepared.plan.targets.map((target) => target.propertyId),
    portals: prepared.portalIds,
    ...(prepared.tool === "portal_schedule" ? { date: prepared.data["date"], time: prepared.data["time"], scheduledAt: prepared.scheduledAt } : {}),
    // Scrise de server: momentul propunerii și amprenta stării pe care a fost pregătită.
    proposedAt: new Date(now).toISOString(),
    stateKey: prepared.plan.stateKey,
    targets: prepared.plan.targets,
  });
  return {
    ok: true,
    proposal: {
      tool: prepared.tool,
      argumentsJson,
      argumentsHash: argumentsFingerprint(argumentsJson),
      entity: { type: "property", id: card.entityId, label: card.entityLabel },
      changes: card.changes,
      reason: card.reason,
      assigneeLabel: null,
      dueAt: null,
      precondition: null,
      risk: "write",
      warnings: card.warnings,
    },
  };
}

const sameTargets = (a: readonly PortalTarget[], b: unknown): boolean =>
  JSON.stringify([...a].map((t) => [t.propertyId, [...t.portalIds].sort()]).sort()) ===
  JSON.stringify((Array.isArray(b) ? (b as PortalTarget[]) : []).map((t) => [t.propertyId, [...(t.portalIds ?? [])].sort()]).sort());

/**
 * Execuția unei propuneri aprobate. Starea se citește din nou cu drepturile celui care aprobă; o propunere expirată,
 * un anunț schimbat între timp sau o piedică apărută opresc tot, fără nicio scriere.
 */
export async function runPortalActionTool(
  actor: AiActor,
  tool: string,
  args: Row,
  capability: string,
  options: { approvalGranted: boolean; db?: unknown; now?: number },
): Promise<AiToolExecution> {
  if (!options.approvalGranted) return { ok: false, error: "Această acțiune are nevoie de aprobarea ta explicită înainte de execuție.", code: "denied" };
  const now = options.now ?? Date.now();
  // HP4: un lot aprobat pleacă prin mecanismul de loturi, nu anunț cu anunț.
  if (args["batch"] === true) {
    const { isPortalBatchRequest, runPortalBatch } = await import("./batch.server");
    if (!isPortalBatchRequest(tool, args)) return { ok: false, error: PORTAL_PROPOSAL_STALE, code: "denied" };
    return runPortalBatch(actor, tool, args, capability, options);
  }
  const prepared = await prepare(options.db, actor, tool, args, now);
  if (!prepared.ok) return { ok: false, error: prepared.message, code: prepared.code === "invalid_input" ? "denied" : prepared.code };
  const stale = portalApprovalProblem(args, prepared.plan.stateKey, now) ?? (sameTargets(prepared.plan.targets, args["targets"]) ? null : PORTAL_PROPOSAL_STALE);
  if (stale) return { ok: false, error: stale, code: "denied" };

  const { scope, snapshots, plan, scheduledAt } = prepared;
  const admin = await loadAdmin();
  const portals = await import("@/lib/portals.functions");
  const steps: PortalStepResult[] = [];
  const rowOf = (snapshot: PortalSnapshot, portalId: string) => snapshot.portals.find((portal) => portal.id === portalId);

  for (const target of plan.targets) {
    const snapshot = snapshots.find((item) => item.propertyId === target.propertyId) as PortalSnapshot;
    const fail = (message: string) => { for (const id of target.portalIds) steps.push({ reference: snapshot.reference, portalName: rowOf(snapshot, id)?.name ?? id, ok: false, message }); };
    try {
      if (prepared.tool === "portal_publish" || prepared.tool === "portal_withdraw") {
        const enabled = prepared.tool === "portal_publish";
        if (enabled) {
          // Ca butonul „Publică”: anunțul trece întâi verificarea câmpurilor obligatorii și devine public pe site.
          const { publishPropertyCheckedCore } = await import("@/lib/property-completeness.server");
          await publishPropertyCheckedCore(options.db as never, snapshot.propertyId);
          await admin.from("audit_logs").insert({ organization_id: scope.organizationId, actor_id: actor.userId, action: "property_published", entity: "property", entity_id: snapshot.propertyId } as never);
        }
        const { enqueuePublishJobsForOrg } = await import("@/lib/portals/publish-enqueue.server");
        const out = await enqueuePublishJobsForOrg({
          organizationId: scope.organizationId,
          superadmin: scope.superadmin,
          actorId: actor.userId,
          data: {
            propertyId: snapshot.propertyId,
            // Promovarea salvată rămâne cum este: Habi nu bifează și nu debifează promovări.
            selections: target.portalIds.map((portalId) => ({ portalId, enabled, ...(rowOf(snapshot, portalId)?.promotionFlag ? { promoted: enabled && rowOf(snapshot, portalId)?.promotedSaved === true } : {}) })),
            syncExisting: true,
          },
          loadAdmin: async () => admin,
          activatedPortalIds: portals.activatedPortalIds,
        });
        for (const id of target.portalIds) {
          const result = out.results.find((row) => row.portalId === id);
          steps.push({ reference: snapshot.reference, portalName: rowOf(snapshot, id)?.name ?? id, ok: result?.queued === true, message: result?.message ?? (result ? null : "nu a intrat în coada de publicare.") });
        }
      } else if (prepared.tool === "portal_schedule") {
        const { schedulePortalPublishCore } = await import("@/lib/portals/publish-schedule.server");
        for (const id of target.portalIds) {
          const row = rowOf(snapshot, id);
          let replaced = false;
          try {
            // HP2: mutarea unei programări = anularea celei vechi și programarea celei noi, ca din fila Publicare.
            if (row?.scheduledAt) {
              const { cancelActiveSchedules } = await import("@/lib/portals/publish-schedule.server");
              replaced = (await cancelActiveSchedules(admin, { organizationId: scope.organizationId, propertyId: snapshot.propertyId, portalKeys: [id], actorId: actor.userId, reason: "Mutată la altă oră de utilizator." })) > 0;
            }
            await schedulePortalPublishCore(admin, {
              organizationId: scope.organizationId,
              propertyId: snapshot.propertyId,
              portalId: id,
              scheduledAt: scheduledAt as string,
              ...(row?.promotionFlag ? { promoted: row.promotedSaved } : {}),
              actorId: actor.userId,
              superadmin: scope.superadmin,
              activated: portals.activatedPortalIds,
              now,
            });
            steps.push({ reference: snapshot.reference, portalName: row?.name ?? id, ok: true, message: null });
          } catch (problem) {
            steps.push({ reference: snapshot.reference, portalName: row?.name ?? id, ok: false, message: `${problem instanceof Error ? problem.message : "Programarea nu a putut fi salvată."}${replaced ? " Programarea veche a fost anulată, deci anunțul nu mai are nicio programare pe acest portal." : ""}` });
          }
        }
      } else {
        const { cancelActiveSchedules } = await import("@/lib/portals/publish-schedule.server");
        for (const id of target.portalIds) {
          const cancelled = await cancelActiveSchedules(admin, { organizationId: scope.organizationId, propertyId: snapshot.propertyId, portalKeys: [id], actorId: actor.userId, reason: "Anulată de utilizator." });
          steps.push({ reference: snapshot.reference, portalName: rowOf(snapshot, id)?.name ?? id, ok: cancelled > 0, message: cancelled > 0 ? null : "nu mai avea nicio programare activă." });
        }
      }
    } catch (problem) {
      const text = problem instanceof Error ? problem.message : "";
      fail(/[ăâîșț]|\b(nu|lipse)/i.test(text) ? text.slice(0, 300) : "acțiunea nu a putut fi executată.");
    }
  }

  const result = portalExecutionText(prepared.tool, steps, scheduledAt);
  if (!result.ok) return { ok: false, error: result.message, code: "failed" };
  return {
    ok: true,
    capability,
    data: { executed: true, id: plan.targets[0]?.propertyId ?? null, steps },
    summary: result.message,
    sources: snapshots.map((snapshot) => ({ type: "property" as const, id: snapshot.propertyId, label: snapshot.reference })),
  };
}

/** Ce au răspuns portalurile pentru trimiterile unei propuneri aprobate, citit din coada de publicare. */
export async function readPortalOutcomes(
  organizationId: string,
  input: { tool: "portal_publish" | "portal_withdraw"; targets: readonly PortalTarget[]; since: string },
): Promise<PortalJobOutcome[]> {
  const admin = await loadAdmin();
  const propertyIds = input.targets.map((target) => target.propertyId);
  if (propertyIds.length === 0) return [];
  const since = new Date(Date.parse(input.since) - 60_000).toISOString();
  const [jobs, listings, properties] = await Promise.all([
    admin.from("portal_publish_jobs").select("property_id, portal_key, status, result_ok, result_message, enabled, created_at").eq("organization_id", organizationId).in("property_id", propertyIds).gte("created_at", since).order("created_at", { ascending: false }).limit(200),
    // PB1: toate rândurile anunțurilor din propunere, nu primele 1.000.
    import("@/lib/portals/paginated-read.server").then(({ readPortalRows }) => readPortalRows(() => admin.from("portal_listings").select("property_id, portal, status").eq("organization_id", organizationId).in("property_id", propertyIds), Infinity, ["property_id", "portal"])),
    admin.from("properties").select("id, reference").eq("organization_id", organizationId).in("id", propertyIds),
  ]);
  const { portalDisplayName } = await import("@/lib/portals/registry");
  const references = new Map(((properties.data ?? []) as { id: string; reference: string | null }[]).map((row) => [row.id, row.reference ?? "Anunț"]));
  const confirmed = new Set(((listings.data ?? []) as { property_id: string; portal: string; status: string }[]).filter((row) => row.status === "published").map((row) => `${row.property_id}:${row.portal}`));
  const wantEnabled = input.tool === "portal_publish";
  const outcomes: PortalJobOutcome[] = [];
  for (const target of input.targets) {
    for (const portalId of target.portalIds) {
      // Cea mai nouă trimitere a perechii, din sensul cerut (publicare sau retragere).
      const job = ((jobs.data ?? []) as Row[]).find((row) => row["property_id"] === target.propertyId && row["portal_key"] === portalId && (row["enabled"] === true) === wantEnabled);
      if (!job) continue;
      const status = job["status"] === "done" ? (job["result_ok"] === false ? "error" : "done") : job["status"] === "error" ? "error" : "pending";
      outcomes.push({
        reference: references.get(target.propertyId) ?? "Anunț",
        portalName: portalDisplayName(portalId),
        status,
        confirmed: confirmed.has(`${target.propertyId}:${portalId}`),
        message: typeof job["result_message"] === "string" && job["result_message"] !== "" ? String(job["result_message"]).slice(0, 300) : null,
      });
    }
  }
  return outcomes;
}

export { portalOutcomeText };
