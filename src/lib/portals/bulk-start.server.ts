/**
 * Pornirea unui lot de publicare sau de retragere pe portaluri (`portal_bulk_jobs` + `portal_bulk_items`).
 *
 * Un singur drum pentru lista Proprietăți (`startPortalBulkJob`) și pentru propunerile aprobate ale lui Habi (HP4):
 * aceleași verificări de portal activat, drept asupra anunțului, contact al agentului și locuri, apoi o singură
 * tranzacție (`start_portal_bulk_job`) care scrie lotul, elementele lui și pornește workerul. Nu există altă coadă.
 */
import { FACEBOOK_CATALOG_PORTAL_KEY, type FacebookListingReason } from "@/lib/facebook-catalog-status";
import { planCatalogBulk, splitBulkItems } from "@/lib/portals/bulk-catalog";
import { resolveListingContact } from "@/lib/portals/listing-contact";
import { getPortalDefinition, isPortalCovered, portalDisplayName, PORTALS } from "@/lib/portals/registry";

import { bulkPairKey, planBulkSelection, PORTAL_BULK_LOT_SIZE, splitBulkLots } from "@/lib/portals/bulk";

/** Câte perechi anunț–portal acoperă cel mult un lot. */
export const PORTAL_BULK_MAX_ITEMS = PORTAL_BULK_LOT_SIZE;
/** PB1: câte perechi primește cel mult o singură acțiune; peste limită cererea este refuzată întreagă, nu tăiată. */
export const PORTAL_BULK_MAX_PAIRS = 20_000;
export const PORTAL_BULK_MAX_PROPERTIES = 1_000;
export const PORTAL_BULK_TOO_LARGE = "Selecția este prea mare pentru o singură acțiune. Alege mai puține anunțuri sau portaluri.";
export const PORTAL_BULK_STATE_FAILED = "Starea anunțurilor pe portaluri nu a putut fi citită. Nu am schimbat nimic.";

export type PortalBulkItem = { propertyId: string; portalId: string; enabled: boolean; promoted?: boolean | null | undefined };
export type PortalBulkSkipped = { item: PortalBulkItem; message: string };
/** `jobId` este primul lot; o acțiune mare pornește mai multe (`jobIds`), fiecare de cel mult 500 de perechi. */
export type PortalBulkStart = {
  jobId: string; jobIds: string[]; queued: number; accepted: PortalBulkItem[]; skipped: PortalBulkSkipped[];
  /** PB2: perechi care aveau deja aceeași cerere în așteptare; s-au legat de ea, fără element nou. */
  linked: number;
};

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type Admin = Awaited<ReturnType<typeof loadAdmin>>;

/**
 * De ce nu poate pleca fiecare anunț pe niciun portal (contactul agentului responsabil), citit în lot: două citiri
 * la 200 de anunțuri, nu două la fiecare anunț.
 */
export async function loadListingContactBlocks(admin: Admin, propertyIds: readonly string[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(propertyIds)];
  const blocks = new Map<string, string | null>();
  for (let at = 0; at < ids.length; at += 200) {
    const part = ids.slice(at, at + 200);
    const { data: properties, error } = await admin.from("properties").select("id, assigned_to").in("id", part);
    if (error) throw new Error("Agentul responsabil nu a putut fi citit.");
    const assigned = new Map(((properties ?? []) as { id: string; assigned_to: string | null }[]).map((row) => [row.id, row.assigned_to]));
    const agentIds = [...new Set([...assigned.values()].filter((id): id is string => typeof id === "string" && id !== ""))];
    const { data: agents, error: agentError } = agentIds.length > 0
      ? await admin.from("profiles").select("id, full_name, email, phone").in("id", agentIds)
      : { data: [], error: null };
    if (agentError) throw new Error("Datele de contact ale agentului nu au putut fi citite.");
    const byId = new Map(((agents ?? []) as { id: string; full_name: string | null; email: string | null; phone: string | null }[]).map((row) => [row.id, row]));
    for (const id of part) {
      const assignedTo = assigned.get(id) ?? null;
      const result = resolveListingContact({ assignedTo, agent: assignedTo ? (byId.get(assignedTo) ?? null) : null });
      blocks.set(id, result.ok ? null : result.message);
    }
  }
  return blocks;
}

export async function startPortalBulkJobCore(input: {
  organizationId: string;
  superadmin: boolean;
  agentOnly: boolean;
  userId: string;
  items: PortalBulkItem[];
  /** Elemente sărite de apelant înainte de verificările de aici; apar în lot cu motivul lor. */
  alreadySkipped?: PortalBulkSkipped[];
}): Promise<PortalBulkStart> {
  const { organizationId, superadmin, agentOnly, userId } = input;
  // PB1: nimic tăiat în tăcere; o acțiune mare se împarte mai jos în loturi.
  if (input.items.length > PORTAL_BULK_MAX_PAIRS) throw new Error(PORTAL_BULK_TOO_LARGE);
  const items = input.items;
  const admin = await loadAdmin();
  // IP4: agenția demonstrativă nu bifează nimic în lot; un lot numai cu debifări trece.
  if (items.some((item) => item.enabled)) {
    const { assertReviewDemoAllows } = await import("@/lib/review-demo.server");
    await assertReviewDemoAllows(organizationId, "publish", admin);
  }
  const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
  const { assertPortalPropertyAccess } = await import("@/lib/portals.functions");
  const [{ data: connections }, { data: limits }, { data: current }] = await Promise.all([
    readPortalRows(() => admin.from("portal_connections").select("portal,activated").eq("organization_id", organizationId)),
    readPortalRows(() => admin.from("portal_slot_limits").select("portal_key,total_slots").eq("organization_id", organizationId)),
    readPortalRows(() => admin.from("portal_publications").select("property_id,portal_key,enabled,promoted").eq("organization_id", organizationId)),
  ]);
  const active = new Set((connections ?? []).filter((row) => row.activated === true).map((row) => row.portal));
  const accepted: PortalBulkItem[] = [];
  const skipped: PortalBulkSkipped[] = [...(input.alreadySkipped ?? [])];
  const split = splitBulkItems(items);
  const contactBlocks = await loadListingContactBlocks(admin, split.portals.filter((item) => item.enabled).map((item) => item.propertyId));
  const allowed = new Map<string, string | null>();
  for (const item of split.portals) {
    try {
      const portal = getPortalDefinition(item.portalId);
      // RG2: retragerea se primește și pe un portal dezactivat; publicarea rămâne refuzată.
      if (!portal || isPortalCovered(item.portalId) || (item.enabled && !superadmin && !active.has(item.portalId))) throw new Error("Portalul nu este activat pentru agenție.");
      if (item.promoted === true && (!item.enabled || portal.supports_promoted_flag !== true)) throw new Error("Promovarea este permisă doar pentru un anunț bifat pe un portal compatibil.");
      if (!allowed.has(item.propertyId)) {
        allowed.set(item.propertyId, await assertPortalPropertyAccess({ organizationId, propertyId: item.propertyId, agentOnly, userId }).then(() => null, (error: unknown) => (error instanceof Error ? error.message : "Element respins.")));
      }
      const denied = allowed.get(item.propertyId);
      if (denied) throw new Error(denied);
      if (item.enabled) {
        const blocked = contactBlocks.get(item.propertyId) ?? null;
        if (blocked) throw new Error(blocked);
      }
      accepted.push(item);
    } catch (error) {
      skipped.push({ item, message: error instanceof Error ? error.message : "Element respins." });
    }
  }
  // Catalog Facebook: aceleași verificări de drept și eligibilitate ca la bifa din fișă, fără locuri sau promovare.
  if (split.catalog.length > 0) {
    const server = await import("@/lib/portals/bulk-catalog.server");
    const { FACEBOOK_CATALOG_MANAGER_ONLY } = await import("@/lib/facebook-catalog-listings.functions");
    const { PORTAL_AGENT_NOT_RESPONSIBLE } = await import("@/lib/portals.functions");
    const access = await server.loadCatalogBulkAccess(admin, { organizationId, agentOnly });
    const state = access.connected && access.canEdit
      ? await server.loadCatalogBulkState(admin, {
          organizationId, agentOnly, userId,
          propertyIds: split.catalog.map((item) => item.propertyId),
          eligibilityFor: split.catalog.filter((item) => item.enabled).map((item) => item.propertyId),
        })
      : { known: new Set<string>(), owned: null, enabledIds: new Set<string>(), reasons: new Map<string, FacebookListingReason | null>() };
    const plan = planCatalogBulk({
      items: split.catalog, connected: access.connected, canEdit: access.canEdit,
      deniedMessage: FACEBOOK_CATALOG_MANAGER_ONLY, notOwnedMessage: PORTAL_AGENT_NOT_RESPONSIBLE, ...state,
    });
    accepted.push(...plan.accepted.map((item) => ({ ...item, promoted: null })));
    skipped.push(...plan.skipped);
  }
  for (const limit of limits ?? []) {
    if (limit.total_slots === null || limit.portal_key === FACEBOOK_CATALOG_PORTAL_KEY) continue;
    const used = (current ?? []).filter((row) => row.portal_key === limit.portal_key && row.enabled).length;
    let delta = 0;
    for (const item of accepted.filter((entry) => entry.portalId === limit.portal_key)) {
      const before = (current ?? []).find((row) => row.property_id === item.propertyId && row.portal_key === item.portalId)?.enabled === true;
      if (before !== item.enabled) delta += item.enabled ? 1 : -1;
    }
    if (used + delta > limit.total_slots) {
      const blocked = accepted.filter((entry) => entry.portalId === limit.portal_key && entry.enabled);
      for (const item of blocked) skipped.push({ item, message: `Depășești limita de locuri pe ${portalDisplayName(item.portalId)}.` });
      for (const item of blocked) accepted.splice(accepted.indexOf(item), 1);
    }
  }
  // PB1: fiecare lot (cel mult 500 de perechi, anunțuri întregi) se scrie într-o tranzacție: lotul, anunțurile lui și armarea workerului.
  const entries = [
    ...accepted.map((item) => ({ propertyId: item.propertyId, row: { property_id: item.propertyId, portal_key: item.portalId, enabled: item.enabled, promoted: item.promoted ?? null }, message: null as string | null })),
    ...skipped.map(({ item, message }) => ({ propertyId: item.propertyId, row: { property_id: item.propertyId, portal_key: item.portalId, enabled: item.enabled, promoted: item.promoted ?? null }, message })),
  ];
  const lots = entries.length > 0 ? splitBulkLots(entries, PORTAL_BULK_LOT_SIZE) : [[]];
  const jobIds: string[] = [];
  let linked = 0;
  for (const lot of lots) {
    const { data: started, error } = await admin.rpc("start_portal_bulk_job", {
      _org: organizationId,
      _requested_by: userId,
      _accepted: lot.filter((entry) => entry.message === null).map((entry) => entry.row),
      _skipped: lot.filter((entry) => entry.message !== null).map((entry) => ({ ...entry.row, message: entry.message })),
    });
    const job = started as { job_id?: string; linked?: number; linked_jobs?: string[] } | null;
    if (error || !job?.job_id) {
      if (jobIds.length === 0) throw new Error("Jobul de publicare nu a putut fi creat.");
      // Spus clar, nu pierdut: ce a pornit rămâne în coadă, iar o nouă apăsare trimite numai restul.
      throw new Error(`Au pornit ${jobIds.length} din ${lots.length} loturi. Apasă din nou „Aplică” pentru rest: ce a pornit deja nu se trimite a doua oară.`);
    }
    // PB2: aceeași cerere aflată deja în așteptare nu se adaugă din nou; lotul ei se urmărește mai departe.
    linked += job.linked ?? 0;
    for (const id of [job.job_id, ...(job.linked_jobs ?? [])]) if (!jobIds.includes(id)) jobIds.push(id);
  }
  // PB2: retragerile de pe portalurile care citesc singure lista se fac pe loc, în lot; restul pleacă la următoarea trecere a lucrătorului.
  if (accepted.some((item) => !item.enabled)) {
    try {
      const { realPortalBulkDeps, runAgencyFeedNow } = await import("@/lib/portals/bulk.server");
      await runAgencyFeedNow(admin as never, await realPortalBulkDeps(), organizationId);
    } catch { /* rămân în coadă */ }
  }
  return { jobId: jobIds[0] as string, jobIds, queued: accepted.length, accepted, skipped, linked };
}

type BulkSnapshot = {
  /** Perechile bifate acum, din `portal_publications` (Catalog Facebook inclus). */
  enabledPairs: Set<string>;
  /** Perechile cu o cerere de lot încă în coadă, pe sensul ei: `true` = publicare, `false` = retragere. */
  pendingPairs: Map<string, boolean>;
};

/**
 * PB1: starea reală a bifelor pentru anunțurile cerute, citită complet (pagini de 1.000, ordine stabilă).
 * O eroare la oricare pagină oprește totul: starea necunoscută nu devine niciodată „nebifat”.
 */
export async function loadBulkSelectionSnapshot(admin: Admin, input: { organizationId: string; propertyIds: readonly string[] }): Promise<BulkSnapshot> {
  const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
  const ids = [...new Set(input.propertyIds)];
  const enabledPairs = new Set<string>();
  const pendingPairs = new Map<string, boolean>();
  try {
    for (let at = 0; at < ids.length; at += 100) {
      const part = ids.slice(at, at + 100);
      const [{ data: ticks }, { data: queued }] = await Promise.all([
        readPortalRows<{ property_id: string; portal_key: string }>(() => admin.from("portal_publications").select("property_id,portal_key")
          .eq("organization_id", input.organizationId).eq("enabled", true).in("property_id", part) as never),
        readPortalRows<{ property_id: string; portal_key: string; enabled: boolean; created_at: string }>(() => admin.from("portal_bulk_items")
          .select("property_id,portal_key,enabled,created_at,portal_bulk_jobs!inner(organization_id)")
          .eq("portal_bulk_jobs.organization_id", input.organizationId).in("status", ["queued", "running"]).in("property_id", part) as never),
      ]);
      for (const row of ticks) enabledPairs.add(bulkPairKey(row.property_id, row.portal_key));
      // PB2: la mai multe cereri în coadă pentru aceeași pereche contează cea mai nouă, ca în `start_portal_bulk_job`.
      for (const row of [...queued].sort((x, y) => String(x.created_at ?? "").localeCompare(String(y.created_at ?? "")))) pendingPairs.set(bulkPairKey(row.property_id, row.portal_key), row.enabled === true);
    }
  } catch {
    throw new Error(PORTAL_BULK_STATE_FAILED);
  }
  return { enabledPairs, pendingPairs };
}

export type PortalBulkSelectionStart = {
  jobIds: string[];
  /** Perechi trimise în coadă. */
  queued: number;
  /** Perechi sărite cu motiv (drept, contact, locuri, eligibilitate); apar în raportul lotului. */
  skipped: number;
  /** Perechi aflate deja în starea cerută. */
  already: number;
  /** Perechi care au deja aceeași cerere în coadă. */
  pending: number;
};

/**
 * PB1: publicarea sau retragerea în grup hotărâtă de server. Clientul trimite doar anunțurile și portalurile;
 * starea se recitește aici, iar perechile de schimbat pleacă toate, împărțite în loturi.
 */
export async function startPortalBulkSelectionCore(input: {
  organizationId: string;
  superadmin: boolean;
  agentOnly: boolean;
  userId: string;
  propertyIds: string[];
  portals: { portalId: string; promoted?: boolean | null | undefined }[];
  enabled: boolean;
}): Promise<PortalBulkSelectionStart> {
  const propertyIds = [...new Set(input.propertyIds)];
  if (propertyIds.length > PORTAL_BULK_MAX_PROPERTIES || propertyIds.length * input.portals.length > PORTAL_BULK_MAX_PAIRS) throw new Error(PORTAL_BULK_TOO_LARGE);
  const admin = await loadAdmin();
  const snapshot = await loadBulkSelectionSnapshot(admin, { organizationId: input.organizationId, propertyIds });
  const plan = planBulkSelection({
    propertyIds, portals: input.portals, enabled: input.enabled,
    enabledPairs: snapshot.enabledPairs,
    pendingPairs: new Set([...snapshot.pendingPairs].filter(([, enabled]) => enabled === input.enabled).map(([key]) => key)),
    opposingPairs: new Set([...snapshot.pendingPairs].filter(([, enabled]) => enabled !== input.enabled).map(([key]) => key)),
  });
  if (plan.items.length === 0) return { jobIds: [], queued: 0, skipped: 0, already: plan.already, pending: plan.pending };
  const started = await startPortalBulkJobCore({
    organizationId: input.organizationId, superadmin: input.superadmin, agentOnly: input.agentOnly, userId: input.userId, items: plan.items,
  });
  return { jobIds: started.jobIds, queued: started.queued - started.linked, skipped: started.skipped.length, already: plan.already, pending: plan.pending + started.linked };
}

export type PortalBulkSelectionState = {
  /** Anunțurile selectate. */
  total: number;
  /** Doar la publicare: anunțurile fără contactul agentului responsabil, care nu pleacă pe niciun portal. */
  blocked: { count: number; messages: string[] };
  /** Pe fiecare portal: câte perechi se schimbă, câte sunt deja în starea cerută și câte au deja cererea în coadă. */
  portals: Record<string, { change: number; already: number; pending: number; ineligible: { total: number; text: string } }>;
};

/** PB1: numerele din fereastra de grup, din aceeași citire completă pe care o folosește pornirea lotului. */
export async function loadBulkSelectionState(input: {
  organizationId: string;
  agentOnly: boolean;
  userId: string;
  propertyIds: string[];
  enabled: boolean;
}): Promise<PortalBulkSelectionState> {
  const propertyIds = [...new Set(input.propertyIds)];
  if (propertyIds.length > PORTAL_BULK_MAX_PROPERTIES) throw new Error(PORTAL_BULK_TOO_LARGE);
  const admin = await loadAdmin();
  const snapshot = await loadBulkSelectionSnapshot(admin, { organizationId: input.organizationId, propertyIds });
  const blocks = input.enabled ? await loadListingContactBlocks(admin, propertyIds).catch(() => { throw new Error(PORTAL_BULK_STATE_FAILED); }) : new Map<string, string | null>();
  const blockedIds = propertyIds.filter((id) => blocks.get(id));
  const open = propertyIds.filter((id) => !blocks.get(id));
  const pendingPairs = new Set([...snapshot.pendingPairs].filter(([, enabled]) => enabled === input.enabled).map(([key]) => key));
  const opposingPairs = new Set([...snapshot.pendingPairs].filter(([, enabled]) => enabled !== input.enabled).map(([key]) => key));
  const portals: PortalBulkSelectionState["portals"] = {};
  for (const portal of PORTALS) {
    if (isPortalCovered(portal.id)) continue;
    const plan = planBulkSelection({ propertyIds: open, portals: [{ portalId: portal.id }], enabled: input.enabled, enabledPairs: snapshot.enabledPairs, pendingPairs, opposingPairs });
    portals[portal.id] = { change: plan.items.length, already: plan.already, pending: plan.pending, ineligible: { total: 0, text: "" } };
  }
  // Catalog Facebook: fără regula telefonului; numai anunțurile pe care apelantul le poate schimba, cu motivul celor neeligibile.
  try {
    const server = await import("@/lib/portals/bulk-catalog.server");
    const access = await server.loadCatalogBulkAccess(admin, { organizationId: input.organizationId, agentOnly: input.agentOnly });
    if (access.connected && access.canEdit) {
      const { catalogBulkCell, catalogIneligibleSummary } = await import("@/lib/portals/bulk-catalog");
      const state = await server.loadCatalogBulkState(admin, {
        organizationId: input.organizationId, agentOnly: input.agentOnly, userId: input.userId, propertyIds,
        eligibilityFor: input.enabled ? propertyIds.filter((id) => !snapshot.enabledPairs.has(bulkPairKey(id, FACEBOOK_CATALOG_PORTAL_KEY))) : [],
      });
      const cells = propertyIds.filter((id) => state.known.has(id) && (!state.owned || state.owned.has(id)))
        .map((id) => ({ id, cell: catalogBulkCell({ enabled: state.enabledIds.has(id), reason: state.reasons.get(id) ?? null }) }));
      const queued = (id: string) => pendingPairs.has(bulkPairKey(id, FACEBOOK_CATALOG_PORTAL_KEY));
      const changing = cells.filter(({ cell }) => (input.enabled ? !cell.selected && !cell.blockReason : cell.selected));
      portals[FACEBOOK_CATALOG_PORTAL_KEY] = {
        change: changing.filter(({ id }) => !queued(id)).length,
        already: cells.filter(({ cell }) => cell.selected === input.enabled).length,
        pending: changing.filter(({ id }) => queued(id)).length,
        ineligible: input.enabled ? catalogIneligibleSummary(cells.map(({ cell }) => cell)) : { total: 0, text: "" },
      };
    }
  } catch {
    throw new Error(PORTAL_BULK_STATE_FAILED);
  }
  return { total: propertyIds.length, blocked: { count: blockedIds.length, messages: [...new Set(blockedIds.map((id) => blocks.get(id) as string))] }, portals };
}

/**
 * RG2: „Reîncearcă cele eșuate”. Retragerile utilizatorului care au eșuat numai pentru că portalul era dezactivat
 * se pun din nou în coadă, pe aceleași elemente: fără lot nou și fără dubluri. Alt fel de eșec nu se atinge.
 */
export async function retryDeactivatedBulkFailuresCore(input: { organizationId: string; userId: string; since?: string | undefined }): Promise<{ retried: number }> {
  const { isDeactivatedWithdrawFailure } = await import("@/lib/portals/deactivated-withdraw");
  const { BULK_PROGRESS_WINDOW_MS } = await import("@/lib/portals/bulk-progress");
  const { readPortalRows } = await import("@/lib/portals/paginated-read.server");
  const admin = await loadAdmin();
  const floor = Date.now() - BULK_PROGRESS_WINDOW_MS;
  const closed = input.since ? Date.parse(input.since) : Number.NaN;
  const since = new Date(Number.isFinite(closed) ? Math.max(closed + 1, floor) : floor).toISOString();
  type Row = { id: string; job_id: string; property_id: string; portal_key: string; message: string | null };
  const { data: failed } = await readPortalRows<Row>(() => admin.from("portal_bulk_items")
    .select("id,job_id,property_id,portal_key,message,portal_bulk_jobs!inner(organization_id,requested_by,created_at)")
    .eq("portal_bulk_jobs.organization_id", input.organizationId).eq("portal_bulk_jobs.requested_by", input.userId)
    .gt("portal_bulk_jobs.created_at", since).eq("status", "failed").eq("enabled", false) as never);
  const candidates = (failed ?? []).filter((row) => isDeactivatedWithdrawFailure(row.message));
  if (candidates.length === 0) return { retried: 0 };
  // O pereche care are deja o cerere în coadă nu se pune a doua oară.
  const snapshot = await loadBulkSelectionSnapshot(admin, { organizationId: input.organizationId, propertyIds: candidates.map((row) => row.property_id) });
  const seen = new Set<string>();
  const rows = candidates.filter((row) => {
    const key = bulkPairKey(row.property_id, row.portal_key);
    if (snapshot.pendingPairs.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  let retried = 0;
  for (let at = 0; at < rows.length; at += 200) {
    const { data: updated, error } = await admin.from("portal_bulk_items")
      .update({ status: "queued", attempts: 0, message: null, locked_until: null, next_attempt_at: null, finished_at: null } as never)
      .in("id", rows.slice(at, at + 200).map((row) => row.id)).eq("status", "failed").select("id");
    if (error) throw new Error("Reîncercarea nu a putut fi pornită. Încearcă din nou.");
    retried += (updated ?? []).length;
  }
  if (retried === 0) return { retried: 0 };
  for (const jobId of new Set(rows.map((row) => row.job_id))) await admin.rpc("portal_bulk_refresh_job", { _job: jobId, _started: true });
  await admin.rpc("portal_bulk_arm");
  try {
    const { realPortalBulkDeps, runAgencyFeedNow } = await import("@/lib/portals/bulk.server");
    await runAgencyFeedNow(admin as never, await realPortalBulkDeps(), input.organizationId);
  } catch { /* rămân în coadă */ }
  return { retried };
}
