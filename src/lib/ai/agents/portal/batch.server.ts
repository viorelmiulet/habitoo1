/**
 * HP4 — loturile de publicare și de retragere propuse de Habi, pe server.
 *
 * Propunerea nu scrie nimic: rezolvă selecția cu clientul utilizatorului (aceleași filtre ca `count_portal_listings`),
 * citește starea cu regulile ecranelor și pregătește un singur card. La aprobare selecția se rezolvă din nou, cu
 * drepturile celui care aprobă, și pleacă numai ce a fost aprobat și este încă valabil, printr-un singur lot al
 * mecanismului existent (`startPortalBulkJobCore`). Nu există altă coadă, iar promovările rămân cum sunt salvate.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import type { AiActor } from "../../gateway/types";
import type { AiToolExecution } from "../../tools/executors.server";
import type { CrmActionProposal } from "../crm/actions";
import { argumentsFingerprint } from "../../security/approval";
import { PORTAL_ACTION_MAX_PROPERTIES, PORTAL_NO_CLIENT, PORTAL_PROPOSAL_EXPIRED, PORTAL_PROPOSAL_STALE, PORTAL_PROPOSAL_TTL_MS, resolvePortals, type PortalName } from "./actions";
import {
  PORTAL_BATCH_MAX_PAIRS,
  batchPropertyKey,
  batchTargets,
  isPortalBatchTool,
  listingCount,
  planPortalBatch,
  portalBatchCard,
  portalBatchExecutionText,
  portalBatchOutcomeText,
  reconcileApprovedBatch,
  selectionWords,
  type BatchCell,
  type BatchOutcomeRow,
  type BatchPlan,
  type BatchPortal,
  type BatchProperty,
  type BatchSkipGroup,
  type BatchTarget,
  type PortalBatchTool,
  type PortalSelection,
} from "./batch";
import { AGENCY_PORTALS_UNREADABLE, PORTAL_COUNTS_UNREADABLE, matchesCountState } from "./reads";
import { portalStateBucket } from "@/lib/portals/portal-state";

type Db = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type Scope = { organizationId: string; superadmin: boolean; agentOnly: boolean };
type Failure = { ok: false; message: string; code: "denied" | "invalid_input" | "not_found" | "failed" };

const PAGE = 1000;
/** Pentru câte anunțuri se verifică datele cerute de portal într-o propunere; restul nu încap oricum în lot. */
const REQUIREMENT_CHECK_MAX = 1000;
const PROPERTY_COLUMNS = "id,reference,title,status,publish_status,assigned_to,price,sale_price,rent_price";
export const BATCH_NOT_VISIBLE = "Unele anunțuri nu există sau nu ai acces la ele, așa că nu am pregătit nimic.";
export const BATCH_EMPTY_SELECTION = "Selecția nu conține niciun anunț, așa că nu am nimic de propus.";

class Unreadable extends Error {}

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function readAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Unreadable();
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** O cerere de publicare sau de retragere este un lot când are o selecție sau peste 10 anunțuri numite. */
export function isPortalBatchRequest(tool: string, args: unknown): tool is PortalBatchTool {
  if (!isPortalBatchTool(tool) || typeof args !== "object" || args === null) return false;
  const data = args as Row;
  if (data["batch"] === true) return true;
  if (typeof data["selection"] === "object" && data["selection"] !== null) return true;
  return Array.isArray(data["propertyIds"]) && new Set(data["propertyIds"]).size > PORTAL_ACTION_MAX_PROPERTIES;
}

type PropertyRow = { id: string; reference: string | null; title: string | null; status: string; publish_status: string | null; assigned_to: string | null; price: unknown; sale_price: unknown; rent_price: unknown };

type BatchState = {
  ok: true;
  scope: Scope;
  properties: BatchProperty[];
  portals: BatchPortal[];
  cellOf: (propertyId: string, portalId: string) => BatchCell | undefined;
  /** Bifa „Promovat” salvată și portalul o are: trimiterea o păstrează. */
  promotionFlag: Set<string>;
  plan: BatchPlan;
  selectionText: string;
};

/**
 * Selecția rezolvată și starea ei, citite ACUM. `only` (la aprobare) păstrează din selecție numai anunțurile aprobate:
 * un anunț nou apărut nu intră și nu împinge afară unul aprobat.
 */
async function loadBatchState(db: unknown, actor: AiActor, tool: PortalBatchTool, data: Row, only: ReadonlySet<string> | null): Promise<BatchState | Failure> {
  if (!db) return { ok: false, message: PORTAL_NO_CLIENT, code: "denied" };
  const client = db as Db;
  const portalFunctions = await import("@/lib/portals.functions");
  let scope: Scope;
  try {
    scope = await portalFunctions.resolvePublishingOrg({ supabase: db, userId: actor.userId } as never, actor.organizationId);
  } catch {
    return { ok: false, message: "Nu ai drept de publicare pe portaluri.", code: "denied" };
  }
  if (scope.organizationId !== actor.organizationId) return { ok: false, message: BATCH_NOT_VISIBLE, code: "not_found" };
  const organizationId = scope.organizationId;

  const { loadAgencyPortals } = await import("./agency-portals.server");
  const agency = await loadAgencyPortals(organizationId).catch(() => null);
  if (!agency) return { ok: false, message: AGENCY_PORTALS_UNREADABLE, code: "failed" };
  const other = { unreadable: agency.unreadable, soon: agency.soon };
  const wanted = resolvePortals((data["portals"] as string[] | undefined) ?? [], agency.active, other);
  if (!wanted.ok) return { ok: false, message: wanted.message, code: wanted.unreadable ? "failed" : "invalid_input" };
  const targets = wanted.ids.map((id) => agency.active.find((portal) => portal.id === id) as PortalName);

  const selection = (typeof data["selection"] === "object" && data["selection"] !== null ? data["selection"] : null) as PortalSelection | null;
  let source: PortalName | null = null;
  if (selection?.portal) {
    const found = resolvePortals([selection.portal], [...agency.active, ...agency.soon], { unreadable: agency.unreadable });
    if (!found.ok) return { ok: false, message: found.message, code: found.unreadable ? "failed" : "invalid_input" };
    source = [...agency.active, ...agency.soon].find((portal) => portal.id === found.ids[0]) ?? null;
  } else if (selection?.state) {
    if (targets.length !== 1) return { ok: false, message: "Nu am înțeles pe ce portal trebuie să fie anunțurile în starea cerută. Întreabă utilizatorul.", code: "invalid_input" };
    source = targets[0] as PortalName;
  }
  const sourceState = selection?.state ?? "published";
  const named = [...new Set((data["propertyIds"] as string[] | null | undefined) ?? [])];

  try {
    const admin = await loadAdmin();
    const portalIds = new Set([...targets.map((portal) => portal.id), ...(source ? [source.id] : [])]);
    const [rows, states] = await Promise.all([
      selection
        ? (async () => {
            const [{ applyPropertyFilterClauses }, { emptyPropertyListFilters }] = await Promise.all([import("@/lib/property-filter-query"), import("@/lib/property-list-filters")]);
            const filters = { ...emptyPropertyListFilters, showDevelopments: selection.includeDevelopmentUnits === true };
            const agentId = selection.mine === true ? actor.userId : (selection.agentId ?? null);
            return readAll<PropertyRow>((from, to) => {
              const base = client.from("properties").select(PROPERTY_COLUMNS).eq("organization_id", organizationId).is("deleted_at", null);
              const filtered = applyPropertyFilterClauses(base as never, filters, { agentClause: agentId ? { kind: "agent", id: agentId } : { kind: "none" }, userId: actor.userId }) as typeof base;
              return filtered.order("id").range(from, to);
            });
          })()
        : (async () => {
            // Anunțuri numite: citite cu clientul utilizatorului; unul pe care nu îl vede oprește propunerea.
            const found: PropertyRow[] = [];
            const ids = only ? named.filter((id) => only.has(id)) : named;
            for (let at = 0; at < ids.length; at += 200) {
              const { data: part, error } = await client.from("properties").select(PROPERTY_COLUMNS).eq("organization_id", organizationId).is("deleted_at", null).in("id", ids.slice(at, at + 200));
              if (error) throw new Unreadable();
              found.push(...((part ?? []) as unknown as PropertyRow[]));
            }
            return found;
          })(),
      portalFunctions.computeOrgPortalStates(organizationId, { portalIds }).catch(() => { throw new Unreadable(); }),
    ]);
    if (!selection && !only && rows.length < named.length) return { ok: false, message: BATCH_NOT_VISIBLE, code: "not_found" };
    const stateOf = (propertyId: string, portalId: string) => states.get(propertyId)?.find((cell) => cell.portalId === portalId);
    const chosen = rows
      .filter((row) => !source || matchesCountState(stateOf(row.id, source.id)?.state, sourceState))
      .filter((row) => !only || only.has(row.id));

    const enabling = tool === "portal_publish";
    const targetIds = targets.map((portal) => portal.id);
    const [{ getPortalDefinition }, busyRows, promotedRows] = await Promise.all([
      import("@/lib/portals/registry"),
      readAll<{ property_id: string; portal_key: string }>((from, to) =>
        admin.from("portal_publish_jobs").select("id,property_id,portal_key").eq("organization_id", organizationId).in("status", ["queued", "running"]).in("portal_key", targetIds).order("id").range(from, to)),
      enabling
        ? readAll<{ property_id: string; portal_key: string }>((from, to) =>
            admin.from("portal_publications").select("id,property_id,portal_key").eq("organization_id", organizationId).eq("enabled", true).eq("promoted", true).in("portal_key", targetIds).order("id").range(from, to))
        : Promise.resolve([]),
    ]);
    const busy = new Set(busyRows.map((row) => `${row.property_id}:${row.portal_key}`));
    const promotionFlag = new Set(targetIds.filter((id) => getPortalDefinition(id)?.supports_promoted_flag === true));
    const promoted = new Set(promotedRows.filter((row) => promotionFlag.has(row.portal_key)).map((row) => `${row.property_id}:${row.portal_key}`));

    // Un portal neconectat se vede în starea anunțurilor lui, cu regula ecranelor (`deriveState`).
    const unusable = new Set<string>();
    for (const cells of states.values()) for (const cell of cells) if (cell.state === "not_configured" && targetIds.includes(cell.portalId)) unusable.add(cell.portalId);

    const { loadPortalSlotState } = await import("@/lib/portals/slots.server");
    const portals: BatchPortal[] = await Promise.all(targets.map(async (portal) => ({
      ...portal,
      usable: !unusable.has(portal.id),
      paid:
        portal.id === "olx_direct" ? (count: number) => `OLX.ro (cont prepaid): publicarea a ${listingCount(count)} poate consuma tot atâtea anunțuri din pachetul plătit al contului.`
        : portal.id === "imobiliare_ro" ? (count: number) => `Imobiliare.ro decide singur dacă fiecare dintre cele ${listingCount(count)} ocupă un loc din abonamentul agenției.`
        : null,
      slots: enabling ? await loadPortalSlotState(admin as never, organizationId, portal.id).catch(() => { throw new Unreadable(); }) : null,
    })));

    const missing = new Set<string>();
    const baseCell = (propertyId: string, portalId: string): BatchCell => {
      const cell = stateOf(propertyId, portalId);
      return {
        selected: cell?.selected === true,
        failed: cell ? portalStateBucket(cell.state) === "error" : false,
        busy: busy.has(`${propertyId}:${portalId}`),
        missing: missing.has(`${propertyId}:${portalId}`),
        promoted: promoted.has(`${propertyId}:${portalId}`),
      };
    };
    const toProperty = (row: PropertyRow, contactBlock: string | null): BatchProperty => ({
      id: row.id,
      reference: row.reference ?? "Anunț",
      status: row.status,
      sitePublished: row.publish_status === "published",
      assignedTo: row.assigned_to,
      mayAct: !scope.agentOnly || row.assigned_to === actor.userId,
      contactBlock,
      key: batchPropertyKey([row.status, row.publish_status, row.assigned_to, row.price, row.sale_price, row.rent_price, row.title]),
    });

    let contactBlocks = new Map<string, string | null>();
    if (enabling) {
      // Întâi fără contact și fără datele cerute de portal: rămân candidații, pentru care se citesc apoi amândouă.
      const first = planPortalBatch(tool, chosen.map((row) => toProperty(row, null)), portals, baseCell, Number.MAX_SAFE_INTEGER);
      const candidates = [...new Set(first.send.map((pair) => pair.propertyId))].slice(0, REQUIREMENT_CHECK_MAX);
      const [{ loadListingContactBlocks }, { loadRequirementSubjects }, { validatePortalRequirements }] = await Promise.all([
        import("@/lib/portals/bulk-start.server"),
        import("@/lib/portals/requirements.server"),
        import("@/lib/portals/requirements"),
      ]);
      contactBlocks = await loadListingContactBlocks(admin, candidates);
      for (let at = 0; at < candidates.length; at += 200) {
        const subjects = await loadRequirementSubjects(admin as never, organizationId, candidates.slice(at, at + 200));
        for (const [propertyId, subject] of subjects) {
          for (const portalId of targetIds) if (validatePortalRequirements(portalId, subject).missing.length > 0) missing.add(`${propertyId}:${portalId}`);
        }
      }
    }
    const properties = chosen.map((row) => toProperty(row, contactBlocks.get(row.id) ?? null));
    const plan = planPortalBatch(tool, properties, portals, baseCell, PORTAL_BATCH_MAX_PAIRS);
    return { ok: true, scope, properties, portals, cellOf: baseCell, promotionFlag, plan, selectionText: selectionWords(selection, source, properties.length) };
  } catch (problem) {
    if (!(problem instanceof Unreadable)) console.error("[habi-portal] batch state read failed", problem instanceof Error ? problem.message.slice(0, 200) : "");
    return { ok: false, message: PORTAL_COUNTS_UNREADABLE, code: "failed" };
  }
}

const skippedText = (groups: readonly BatchSkipGroup[]) =>
  groups.map((group) => `${group.reason}: ${listingCount(new Set(group.pairs.map((pair) => pair.propertyId)).size)}`).join("; ");

/** Propunerea unui lot, arătată pe un singur card. Nimic nu se scrie și niciun portal nu este chemat. */
export async function proposePortalBatch(
  db: unknown,
  actor: AiActor,
  tool: PortalBatchTool,
  data: Row,
  now: number = Date.now(),
): Promise<{ ok: true; proposal: CrmActionProposal } | Failure> {
  const state = await loadBatchState(db, actor, tool, data, null);
  if (!state.ok) return state;
  if (state.properties.length === 0) return { ok: false, message: BATCH_EMPTY_SELECTION, code: "invalid_input" };
  if (state.plan.send.length === 0) {
    return { ok: false, message: `Din ${state.selectionText} nu este nimic de ${tool === "portal_publish" ? "publicat" : "retras"}. ${skippedText(state.plan.skipped)}.`, code: "invalid_input" };
  }
  const card = portalBatchCard({ tool, plan: state.plan, properties: state.properties, portals: state.portals, selection: state.selectionText, now });
  const selection = typeof data["selection"] === "object" && data["selection"] !== null ? data["selection"] : null;
  const targets = batchTargets(state.plan, state.properties);
  const argumentsJson = JSON.stringify({
    ...(selection ? { selection } : { propertyIds: targets.map((target) => target.propertyId) }),
    portals: state.portals.map((portal) => portal.id),
    // Scrise de server: ce a fost arătat pe card, cu amprenta fiecărui anunț, și momentul propunerii.
    batch: true,
    selectionText: state.selectionText.slice(0, 300),
    batchTargets: targets,
    proposedAt: new Date(now).toISOString(),
  });
  return {
    ok: true,
    proposal: {
      tool,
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
      details: card.details,
    },
  };
}

const mergeGroups = (groups: readonly BatchSkipGroup[]): BatchSkipGroup[] => {
  const merged = new Map<string, BatchSkipGroup>();
  for (const group of groups) {
    const into = merged.get(group.reason) ?? { reason: group.reason, references: [], pairs: [] };
    for (const reference of group.references) if (!into.references.includes(reference)) into.references.push(reference);
    into.pairs.push(...group.pairs);
    merged.set(group.reason, into);
  }
  return [...merged.values()].sort((a, b) => b.pairs.length - a.pairs.length);
};

/**
 * Execuția unui lot aprobat. Selecția se rezolvă din nou cu drepturile celui care aprobă; pleacă numai perechile
 * aprobate care sunt încă valabile, într-un singur lot. Un anunț schimbat sau dispărut se sare, cu motiv.
 */
export async function runPortalBatch(
  actor: AiActor,
  tool: PortalBatchTool,
  args: Row,
  capability: string,
  options: { approvalGranted: boolean; db?: unknown; now?: number },
): Promise<AiToolExecution> {
  if (!options.approvalGranted) return { ok: false, error: "Această acțiune are nevoie de aprobarea ta explicită înainte de execuție.", code: "denied" };
  const now = options.now ?? Date.now();
  const proposed = typeof args["proposedAt"] === "string" ? Date.parse(args["proposedAt"]) : Number.NaN;
  const approved = (Array.isArray(args["batchTargets"]) ? args["batchTargets"] : []) as BatchTarget[];
  if (!Number.isFinite(proposed) || approved.length === 0) return { ok: false, error: PORTAL_PROPOSAL_STALE, code: "denied" };
  if (now - proposed > PORTAL_PROPOSAL_TTL_MS) return { ok: false, error: PORTAL_PROPOSAL_EXPIRED, code: "denied" };

  const state = await loadBatchState(options.db, actor, tool, args, new Set(approved.map((target) => target.propertyId)));
  if (!state.ok) return { ok: false, error: state.message, code: state.code === "invalid_input" ? "denied" : state.code };
  const references = new Map(approved.map((target) => [target.propertyId, target.reference ?? "Anunț"]));
  const reconciled = reconcileApprovedBatch(approved, state.plan, state.properties, references);
  if (reconciled.send.length === 0) return { ok: false, error: portalBatchExecutionText(tool, [], reconciled.skipped), code: "failed" };

  const enabled = tool === "portal_publish";
  const { startPortalBulkJobCore } = await import("@/lib/portals/bulk-start.server");
  const toItem = (pair: { propertyId: string; portalId: string }) => ({
    propertyId: pair.propertyId,
    portalId: pair.portalId,
    enabled,
    // Promovarea salvată rămâne cum este: Habi nu bifează și nu debifează promovări.
    promoted: state.promotionFlag.has(pair.portalId) ? enabled && state.cellOf(pair.propertyId, pair.portalId)?.promoted === true : null,
  });
  let started: Awaited<ReturnType<typeof startPortalBulkJobCore>>;
  try {
    started = await startPortalBulkJobCore({
      organizationId: state.scope.organizationId,
      superadmin: state.scope.superadmin,
      agentOnly: state.scope.agentOnly,
      userId: actor.userId,
      items: reconciled.send.map(toItem),
      alreadySkipped: reconciled.skipped.flatMap((group) => group.pairs.map((pair) => ({ item: { ...toItem(pair), promoted: null }, message: group.reason }))),
    });
  } catch (problem) {
    const text = problem instanceof Error ? problem.message : "";
    return { ok: false, error: /[ăâîșț]|\b(nu|lipse)/i.test(text) ? text.slice(0, 300) : "Lotul nu a putut fi pornit, așa că nu am trimis nimic.", code: "failed" };
  }

  const referenceOf = (propertyId: string) => state.properties.find((property) => property.id === propertyId)?.reference ?? references.get(propertyId) ?? "Anunț";
  const sent = state.portals
    .map((portal) => ({ portal: portal.name, count: started.accepted.filter((item) => item.portalId === portal.id).length }))
    .filter((row) => row.count > 0);
  // Ce a mai sărit pornirea lotului (drept, contact, locuri), cu motivul ei.
  const known = new Set(reconciled.skipped.flatMap((group) => group.pairs.map((pair) => `${pair.propertyId}:${pair.portalId}`)));
  const late = started.skipped
    .filter((entry) => !known.has(`${entry.item.propertyId}:${entry.item.portalId}`))
    .map((entry): BatchSkipGroup => ({ reason: entry.message.replace(/\.$/, ""), references: [referenceOf(entry.item.propertyId)], pairs: [{ propertyId: entry.item.propertyId, portalId: entry.item.portalId }] }));
  const skipped = mergeGroups([...reconciled.skipped, ...late]);
  const summary = portalBatchExecutionText(tool, sent, skipped);
  if (started.queued === 0) return { ok: false, error: summary, code: "failed" };
  return {
    ok: true,
    capability,
    data: { executed: true, id: started.accepted[0]?.propertyId ?? null, batchJobId: started.jobId, queued: started.queued, skipped: skipped.reduce((sum, group) => sum + group.pairs.length, 0) },
    summary,
    sources: [],
  };
}

/**
 * Rezultatul unui lot aprobat, citit din `portal_bulk_items` după ce toate elementele s-au încheiat. „Publicat” este
 * cel al ecranelor (publicat sau preluat în feed); un element primit de portal fără confirmare se spune separat.
 */
export async function readPortalBatchOutcome(organizationId: string, input: { tool: PortalBatchTool; jobId: string }): Promise<{ pending: boolean; text: string | null }> {
  const admin = await loadAdmin();
  const { data: job } = await admin.from("portal_bulk_jobs").select("id,status").eq("id", input.jobId).eq("organization_id", organizationId).maybeSingle();
  if (!job) return { pending: false, text: null };
  if (job.status === "queued" || job.status === "running") return { pending: true, text: null };
  let items: { property_id: string; portal_key: string; status: string; message: string | null }[];
  try {
    items = await readAll((from, to) => admin.from("portal_bulk_items").select("id,property_id,portal_key,status,message").eq("job_id", input.jobId).order("id").range(from, to));
  } catch {
    return { pending: true, text: null };
  }
  if (items.some((item) => item.status === "queued" || item.status === "running")) return { pending: true, text: null };
  const portalIds = [...new Set(items.map((item) => item.portal_key))];
  const [{ portalDisplayName }, portalFunctions] = await Promise.all([import("@/lib/portals/registry"), import("@/lib/portals.functions")]);
  const states = input.tool === "portal_publish" ? await portalFunctions.computeOrgPortalStates(organizationId, { portalIds: new Set(portalIds) }).catch(() => null) : null;
  const rows = portalIds.map((portalId): BatchOutcomeRow => {
    const mine = items.filter((item) => item.portal_key === portalId);
    const done = mine.filter((item) => item.status === "ok");
    const reasons = new Map<string, number>();
    for (const item of mine.filter((entry) => entry.status === "failed")) {
      const message = (item.message ?? "Portalul a refuzat.").slice(0, 200);
      reasons.set(message, (reasons.get(message) ?? 0) + 1);
    }
    return {
      portalId,
      portal: portalDisplayName(portalId),
      done: done.length,
      confirmed: states ? done.filter((item) => { const cell = states.get(item.property_id)?.find((entry) => entry.portalId === portalId); return cell ? portalStateBucket(cell.state) === "published" : false; }).length : done.length,
      failed: [...reasons.entries()].map(([message, count]) => ({ message, count })).sort((a, b) => b.count - a.count),
      skipped: mine.filter((item) => item.status === "skipped").length,
    };
  });
  return { pending: false, text: rows.length > 0 ? portalBatchOutcomeText(input.tool, rows) : null };
}
