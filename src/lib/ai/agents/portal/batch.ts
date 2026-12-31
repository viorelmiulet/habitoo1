/**
 * HP4 — loturile de publicare și de retragere propuse de Habi. Modul pur: selecția pe care o rezolvă serverul, ce
 * pleacă și ce se sare (grupat pe motiv), cardul unui lot și ce spune Habi după trimitere și după ce răspund
 * portalurile. Nimic de aici nu atinge baza de date sau un portal; starea vine din `batch.server.ts`.
 *
 * Un lot nu se oprește la un anunț cu o problemă: anunțul se sare, cu motiv. Cererile cu cel mult 10 anunțuri numite
 * rămân pe drumul din `actions.ts`, unde o piedică oprește tot.
 */
import { z } from "zod";

import { argumentsFingerprint } from "../../security/approval";
import { PORTAL_ACTION_LABELS, PORTAL_PROPOSAL_TTL_MS, type PortalName } from "./actions";
import { SCHEDULE_PUBLISHABLE_STATUSES } from "@/lib/portals/publish-schedule";
import type { PortalSlotState } from "@/lib/portals/slots";

/** Câte perechi anunț–portal acoperă cel mult o propunere: limita unui lot (`PORTAL_BULK_MAX_ITEMS`). */
export const PORTAL_BATCH_MAX_PAIRS = 500;

export type PortalBatchTool = "portal_publish" | "portal_withdraw";
export const isPortalBatchTool = (tool: string): tool is PortalBatchTool => tool === "portal_publish" || tool === "portal_withdraw";

export const PORTAL_SELECTION_STATES = ["published", "unpublished", "error", "in_progress"] as const;
export type PortalSelectionState = (typeof PORTAL_SELECTION_STATES)[number];

/** Selecția pe care o rezolvă serverul, cu aceleași filtre ca `count_portal_listings`. */
export const portalSelectionSchema = z.object({
  portal: z.string().min(2).max(60).nullish(),
  state: z.enum(PORTAL_SELECTION_STATES).nullish(),
  mine: z.boolean().nullish(),
  agentId: z.string().uuid().nullish(),
  includeDevelopmentUnits: z.boolean().nullish(),
});
export type PortalSelection = z.infer<typeof portalSelectionSchema>;

/** „61 de anunțuri”, „5 anunțuri”, „1 anunț”: „de” când ultimele două cifre sunt 00 sau 20–99. */
export function listingCount(count: number): string {
  if (count === 1) return "1 anunț";
  const tail = count % 100;
  return `${count} ${count > 0 && (tail === 0 || tail >= 20) ? "de " : ""}anunțuri`;
}

const SELECTION_STATE_WORDS: Record<PortalSelectionState, string> = { published: "publicate", unpublished: "nepublicate", error: "cu eroare", in_progress: "în curs de publicare" };

/** Selecția, în cuvintele cardului: „anunțurile publicate pe Storia”, „anunțurile tale”. */
export function selectionWords(selection: PortalSelection | null, source: PortalName | null, named: number): string {
  if (!selection) return `cele ${listingCount(named)} numite`;
  const whose = selection.mine ? "anunțurile tale" : selection.agentId ? "anunțurile agentului ales" : "anunțurile";
  const where = source ? ` ${SELECTION_STATE_WORDS[selection.state ?? "published"]} pe ${source.name}` : "";
  const units = selection.includeDevelopmentUnits ? ", cu unitățile din ansambluri" : "";
  return source || selection.mine || selection.agentId ? `${whose}${where}${units}` : `toate anunțurile pe care le vezi în lista Proprietăți${units}`;
}

export type BatchProperty = {
  id: string;
  reference: string;
  status: string;
  /** Anunțul este public pe site-ul agenției. */
  sitePublished: boolean;
  assignedTo: string | null;
  /** Utilizatorul are drept de publicare pe acest anunț. */
  mayAct: boolean;
  /** Motivul pentru care anunțul nu poate pleca pe niciun portal (contactul agentului), sau null. */
  contactBlock: string | null;
  /** Amprenta conținutului: se schimbă când anunțul este editat. */
  key: string;
};

export type BatchPortal = PortalName & {
  /** Portalul poate primi anunțuri acum (conectat, disponibil). */
  usable: boolean;
  /** Avertismentul de cost al portalului, cu numărul de anunțuri; `null` când nu are. */
  paid: ((count: number) => string) | null;
  /** Locurile de publicare ale agenției și ale agenților; `null` = fără limită citită. */
  slots: PortalSlotState | null;
};

export type BatchCell = {
  /** Bifa salvată: agentul a cerut publicarea pe acest portal. */
  selected: boolean;
  failed: boolean;
  busy: boolean;
  missing: boolean;
  /** Bifa „Promovat” salvată: publicarea o aplică. */
  promoted: boolean;
};

export const BATCH_SKIP = {
  already: (portal: string) => `Deja publicate sau trimise pe ${portal}`,
  notPublished: (portal: string) => `Nu sunt publicate pe ${portal}`,
  right: "Nu ești agentul responsabil",
  status: "Statusul nu permite publicarea (ciornă, vândut, închiriat, expirat sau arhivat)",
  site: "Nu sunt publicate încă în Habitoo (se publică din fișa anunțului)",
  missing: (portal: string) => `Lipsesc date cerute de ${portal}`,
  contact: "Lipsesc datele de contact ale agentului",
  busy: (portal: string) => `Au o operațiune în curs pe ${portal}`,
  slots: (portal: string) => `Nu mai încap în locurile de publicare de pe ${portal}`,
  portal: (portal: string) => `${portal} nu este conectat pentru agenție`,
  changed: "S-au schimbat de când am pregătit propunerea",
  gone: "Nu mai sunt în selecție sau nu mai ai acces la ele",
} as const;

export type BatchPair = { propertyId: string; portalId: string };
export type BatchSkipGroup = { reason: string; references: string[]; pairs: BatchPair[] };
export type BatchPlan = {
  send: BatchPair[];
  skipped: BatchSkipGroup[];
  /** Perechi valabile care nu au încăput în propunere (peste limită). */
  overflow: number;
  /** Câte anunțuri diferite pleacă. */
  listings: number;
  /** Pe fiecare portal: câte pleacă și câte au rămas fără loc. */
  perPortal: { id: string; name: string; send: number; noSlot: number; promoted: number }[];
};

const byReference = (a: BatchProperty, b: BatchProperty) => a.reference.localeCompare(b.reference, "ro", { numeric: true }) || a.id.localeCompare(b.id);

/**
 * Ce pleacă și ce se sare, din starea citită ACUM. Aceeași funcție rulează la propunere și din nou la aprobare.
 * Anunțurile merg în ordinea referinței: când locurile de publicare sau limita propunerii nu ajung, rămân primele.
 */
export function planPortalBatch(
  tool: PortalBatchTool,
  properties: readonly BatchProperty[],
  portals: readonly BatchPortal[],
  cellOf: (propertyId: string, portalId: string) => BatchCell | undefined,
  limit: number = PORTAL_BATCH_MAX_PAIRS,
): BatchPlan {
  const send: BatchPair[] = [];
  const groups = new Map<string, BatchSkipGroup>();
  const skip = (reason: string, property: BatchProperty, portalId: string) => {
    const group = groups.get(reason) ?? { reason, references: [], pairs: [] };
    if (!group.references.includes(property.reference)) group.references.push(property.reference);
    group.pairs.push({ propertyId: property.id, portalId });
    groups.set(reason, group);
  };
  const enabling = tool === "portal_publish";
  // Locurile se consumă pe măsură ce anunțurile intră în lot, ca la publicarea lor una câte una.
  const slots = new Map(portals.map((portal) => [portal.id, portal.slots ? { agency: portal.slots.usedByAgency, agents: new Map(portal.slots.usedByAgent) } : null]));
  const tally = new Map(portals.map((portal) => [portal.id, { send: 0, noSlot: 0, promoted: 0 }]));
  let overflow = 0;

  for (const property of [...properties].sort(byReference)) {
    for (const portal of portals) {
      const cell = cellOf(property.id, portal.id) ?? { selected: false, failed: false, busy: false, missing: false, promoted: false };
      const counts = tally.get(portal.id) as { send: number; noSlot: number; promoted: number };
      if (!property.mayAct) { skip(BATCH_SKIP.right, property, portal.id); continue; }
      if (enabling) {
        if (cell.selected && !cell.failed) { skip(BATCH_SKIP.already(portal.name), property, portal.id); continue; }
        if (!portal.usable) { skip(BATCH_SKIP.portal(portal.name), property, portal.id); continue; }
        if (!SCHEDULE_PUBLISHABLE_STATUSES.has(property.status)) { skip(BATCH_SKIP.status, property, portal.id); continue; }
        if (!property.sitePublished) { skip(BATCH_SKIP.site, property, portal.id); continue; }
        if (property.contactBlock) { skip(BATCH_SKIP.contact, property, portal.id); continue; }
        if (cell.missing) { skip(BATCH_SKIP.missing(portal.name), property, portal.id); continue; }
        if (cell.busy) { skip(BATCH_SKIP.busy(portal.name), property, portal.id); continue; }
        const state = portal.slots;
        const used = slots.get(portal.id);
        if (state && used && !state.countedPropertyIds.has(property.id)) {
          const allocation = property.assignedTo && state.allocations.has(property.assignedTo) ? (state.allocations.get(property.assignedTo) ?? null) : null;
          const agentUsed = property.assignedTo ? (used.agents.get(property.assignedTo) ?? 0) : 0;
          if ((state.agencyTotal !== null && used.agency >= state.agencyTotal) || (allocation !== null && agentUsed >= allocation)) {
            counts.noSlot += 1;
            skip(BATCH_SKIP.slots(portal.name), property, portal.id);
            continue;
          }
          if (send.length < limit) {
            used.agency += 1;
            if (property.assignedTo) used.agents.set(property.assignedTo, agentUsed + 1);
          }
        }
      } else {
        if (!cell.selected) { skip(BATCH_SKIP.notPublished(portal.name), property, portal.id); continue; }
        if (cell.busy) { skip(BATCH_SKIP.busy(portal.name), property, portal.id); continue; }
      }
      if (send.length >= limit) { overflow += 1; continue; }
      send.push({ propertyId: property.id, portalId: portal.id });
      counts.send += 1;
      if (enabling && cell.promoted) counts.promoted += 1;
    }
  }
  return {
    send,
    skipped: [...groups.values()].sort((a, b) => b.pairs.length - a.pairs.length || a.reason.localeCompare(b.reason, "ro")),
    overflow,
    listings: new Set(send.map((pair) => pair.propertyId)).size,
    perPortal: portals.map((portal) => ({ id: portal.id, name: portal.name, ...(tally.get(portal.id) as { send: number; noSlot: number; promoted: number }) })),
  };
}

/** Amprenta unui anunț din lot: conținutul lui, ca la propunerile mici. */
export const batchPropertyKey = (fields: readonly unknown[]): string => argumentsFingerprint(JSON.stringify(fields)).slice(0, 16);

export type BatchTarget = { propertyId: string; portalIds: string[]; key?: string | undefined };

/** Perechile unui plan, grupate pe anunț, cu amprenta fiecăruia: forma păstrată în propunere. */
export function batchTargets(plan: BatchPlan, properties: readonly BatchProperty[]): BatchTarget[] {
  const keys = new Map(properties.map((property) => [property.id, property.key]));
  const byProperty = new Map<string, string[]>();
  for (const pair of plan.send) byProperty.set(pair.propertyId, [...(byProperty.get(pair.propertyId) ?? []), pair.portalId]);
  return [...byProperty.entries()].map(([propertyId, portalIds]) => ({ propertyId, portalIds, key: keys.get(propertyId) ?? "" }));
}

/**
 * La aprobare: din ce pleacă ACUM rămâne numai ce a fost aprobat și nu s-a schimbat. Un anunț nou apărut în selecție
 * nu intră; unul schimbat sau dispărut se sare, cu motiv, fără să oprească restul.
 */
export function reconcileApprovedBatch(
  approved: readonly BatchTarget[],
  plan: BatchPlan,
  properties: readonly BatchProperty[],
  references: ReadonlyMap<string, string>,
): { send: BatchPair[]; skipped: BatchSkipGroup[] } {
  const current = new Set(plan.send.map((pair) => `${pair.propertyId}:${pair.portalId}`));
  const byId = new Map(properties.map((property) => [property.id, property]));
  const reasonNow = new Map<string, string>();
  for (const group of plan.skipped) for (const pair of group.pairs) reasonNow.set(`${pair.propertyId}:${pair.portalId}`, group.reason);
  const send: BatchPair[] = [];
  const groups = new Map<string, BatchSkipGroup>();
  const skip = (reason: string, pair: BatchPair) => {
    const group = groups.get(reason) ?? { reason, references: [], pairs: [] };
    const reference = byId.get(pair.propertyId)?.reference ?? references.get(pair.propertyId) ?? "Anunț";
    if (!group.references.includes(reference)) group.references.push(reference);
    group.pairs.push(pair);
    groups.set(reason, group);
  };
  for (const target of approved) {
    const property = byId.get(target.propertyId);
    for (const portalId of target.portalIds) {
      const pair = { propertyId: target.propertyId, portalId };
      const id = `${pair.propertyId}:${pair.portalId}`;
      if (!property) skip(BATCH_SKIP.gone, pair);
      else if (property.key !== target.key) skip(BATCH_SKIP.changed, pair);
      else if (current.has(id)) send.push(pair);
      else skip(reasonNow.get(id) ?? BATCH_SKIP.gone, pair);
    }
  }
  return { send, skipped: [...groups.values()].sort((a, b) => b.pairs.length - a.pairs.length) };
}

const pairCount = (group: BatchSkipGroup) => new Set(group.pairs.map((pair) => pair.propertyId)).size;
const romaniaClock = (at: number) => new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));

export type BatchCardDetail = { label: string; items: string[] };

/**
 * Cardul unui lot: acțiunea, portalul, ce a înțeles Habi, câte anunțuri pleacă și câte se sar pe fiecare motiv.
 * Referințele stau într-o listă care se deschide (`details`), nu pe rândurile cardului.
 */
export function portalBatchCard(input: {
  tool: PortalBatchTool;
  plan: BatchPlan;
  properties: readonly BatchProperty[];
  portals: readonly BatchPortal[];
  /** Selecția în cuvinte, din `selectionWords`. */
  selection: string;
  now: number;
}) {
  const { tool, plan, properties, portals } = input;
  const references = new Map(properties.map((property) => [property.id, property.reference]));
  const sending = plan.perPortal.filter((row) => row.send > 0);
  const names = sending.map((row) => row.name);
  const verb = tool === "portal_publish" ? "le public pe" : "le retrag de pe";
  const warnings: string[] = [];
  for (const row of plan.perPortal) {
    const portal = portals.find((item) => item.id === row.id);
    if (row.noSlot > 0) warnings.push(`${row.name}: locurile de publicare ajung pentru ${listingCount(row.send)} din ${row.send + row.noSlot}. Se trimit primele, în ordinea referinței; restul rămân nepublicate până se eliberează sau se alocă locuri din Setări → Portaluri.`);
    else if (tool === "portal_publish" && row.send > 0 && portal?.slots && (portal.slots.agencyTotal !== null || portal.slots.allocations.size > 0)) warnings.push(`${row.name}: fiecare anunț publicat ocupă un loc de publicare.`);
    if (tool === "portal_publish" && row.send > 0 && portal?.paid) warnings.push(portal.paid(row.send));
    if (tool === "portal_publish" && row.promoted > 0) warnings.push(`${row.name}: ${listingCount(row.promoted)} ${row.promoted === 1 ? "are" : "au"} bifa „Promovat” salvată; publicarea aplică și promovarea, care poate fi plătită. Nu bifez și nu debifez promovări.`);
  }
  if (plan.overflow > 0) warnings.push(`Sunt ${plan.send.length + plan.overflow} de trimis, dar o propunere acoperă cel mult ${PORTAL_BATCH_MAX_PAIRS}. Propun primele ${plan.send.length}, în ordinea referinței; pe restul mi le poți cere după aceea.`);
  const skippedListings = plan.skipped.reduce((sum, group) => sum + pairCount(group), 0);
  const sentReferences = [...new Set(plan.send.map((pair) => references.get(pair.propertyId) ?? "Anunț"))];
  const details: BatchCardDetail[] = [
    { label: `Anunțurile care se ${tool === "portal_publish" ? "trimit" : "retrag"} (${sentReferences.length})`, items: sentReferences },
    ...plan.skipped.map((group) => ({ label: `Sărite – ${group.reason} (${group.references.length})`, items: group.references })),
  ];
  return {
    entityLabel: listingCount(plan.listings),
    entityId: plan.send[0]?.propertyId ?? "",
    changes: [
      { field: "action", label: "Acțiune", from: null, to: PORTAL_ACTION_LABELS[tool] },
      { field: "portals", label: names.length === 1 ? "Portal" : "Portaluri", from: null, to: names.join(", ") },
      { field: "understood", label: "Ce am înțeles", from: null, to: `Iau ${input.selection} și ${verb} ${names.join(", ")}.` },
      { field: "send", label: tool === "portal_publish" ? "Se trimit" : "Se retrag", from: null, to: sending.length === 1 ? listingCount(plan.listings) : sending.map((row) => `${listingCount(row.send)} pe ${row.name}`).join("; ") },
      ...(plan.skipped.length > 0 ? [{ field: "skipped", label: "Se sar", from: null, to: `${skippedListings === 1 ? "1 pereche anunț–portal" : `${plan.skipped.reduce((sum, group) => sum + group.pairs.length, 0)} perechi anunț–portal`}, pe motivele de mai jos` }] : []),
      ...plan.skipped.map((group, index) => ({ field: `skipped:${index}`, label: `Sărite – ${group.reason}`, from: null, to: listingCount(pairCount(group)) })),
    ],
    reason: tool === "portal_publish"
      ? "După aprobare, anunțurile sunt trimise la publicare într-un singur lot. Rezultatul apare după ce răspunde fiecare portal."
      : "După aprobare, anunțurile sunt retrase într-un singur lot de pe portalurile de mai sus. Rămân în Habitoo și pe celelalte portaluri.",
    warnings: [...warnings, `Propunerea se poate aproba până la ora ${romaniaClock(input.now + PORTAL_PROPOSAL_TTL_MS)} (30 de minute).`],
    details,
  };
}

const groupsText = (groups: readonly BatchSkipGroup[]) => groups.map((group) => `${group.reason.charAt(0).toLowerCase()}${group.reason.slice(1)} (${pairCount(group)})`).join("; ");

/** Ce spune Habi imediat după aprobare: câte au plecat și câte au fost sărite, pe motive. Fără rânduri pe anunț. */
export function portalBatchExecutionText(tool: PortalBatchTool, sent: { portal: string; count: number }[], skipped: readonly BatchSkipGroup[]): string {
  const total = sent.reduce((sum, row) => sum + row.count, 0);
  const where = sent.length === 1 ? `pe ${sent[0]?.portal}` : sent.map((row) => `${row.count} pe ${row.portal}`).join(", ");
  const lines: string[] = [];
  if (total > 0) {
    lines.push(tool === "portal_publish"
      ? `Am trimis la publicare ${sent.length === 1 ? listingCount(total) : `${total} perechi anunț–portal:`} ${where}, într-un singur lot. Nu sunt încă publicate: îți spun rezultatul după ce răspund portalurile.`
      : `Am trimis la retragere ${sent.length === 1 ? listingCount(total) : `${total} perechi anunț–portal:`} ${where}, într-un singur lot. Dispar de acolo după ce portalurile confirmă.`);
  } else lines.push("Nu am trimis nimic: niciun anunț din propunere nu mai era valabil.");
  if (skipped.length > 0) lines.push(`Sărite: ${groupsText(skipped)}.`);
  return lines.join("\n");
}

export type BatchOutcomeRow = { portalId: string; portal: string; done: number; confirmed: number; failed: { message: string; count: number }[]; skipped: number };

/** Rezultatul lotului, după ce toate elementele s-au încheiat: numere pe portal, motive grupate și linkul listei. */
export function portalBatchOutcomeText(tool: PortalBatchTool, rows: readonly BatchOutcomeRow[]): string {
  const lines = ["Rezultatul lotului de la portaluri:"];
  for (const row of rows) {
    const refused = row.failed.reduce((sum, item) => sum + item.count, 0);
    const parts: string[] = [];
    if (tool === "portal_publish") {
      if (row.confirmed > 0) parts.push(`${row.confirmed} publicate`);
      if (row.done - row.confirmed > 0) parts.push(`${row.done - row.confirmed} primite de portal, fără confirmarea publicării încă`);
    } else if (row.done > 0) parts.push(`${row.done} retrase`);
    if (refused > 0) parts.push(`${refused} ${tool === "portal_publish" ? "refuzate" : "neretrase"}`);
    if (row.skipped > 0) parts.push(`${row.skipped} sărite la trimitere`);
    lines.push(`${row.portal}: ${parts.join(", ") || "nimic trimis"}.`);
    for (const item of row.failed.slice(0, 5)) lines.push(`– ${item.count} × ${item.message}`);
    if (row.failed.length > 5) lines.push(`– alte ${row.failed.length - 5} motive, în lista filtrată.`);
    const links = [
      tool === "portal_publish" ? `[publicate pe ${row.portal}](/app/properties?portal=${row.portalId}:published)` : `[nepublicate pe ${row.portal}](/app/properties?portal=${row.portalId}:unpublished)`,
      ...(refused > 0 ? [`[cu eroare pe ${row.portal}](/app/properties?portal=${row.portalId}:error)`] : []),
    ];
    lines.push(`Lista: ${links.join(" · ")}`);
  }
  return lines.join("\n");
}
