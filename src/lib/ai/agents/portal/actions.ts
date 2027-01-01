/**
 * HP1 — acțiunile de portal pe care Habi le poate PROPUNE: publicare, retragere, programarea publicării și anularea
 * unei programări. Modul pur: ce se poate propune, cum arată cardul și ce spune Habi după aprobare. Nimic de aici nu
 * atinge baza de date sau un portal; starea vine din `portal.server.ts`, citită cu funcțiile filei Publicare.
 */
import { z } from "zod";

import { argumentsFingerprint } from "../../security/approval";
import { bucharestLocalToUtc, formatScheduleLabel, scheduleWindowError, SCHEDULE_PUBLISHABLE_STATUSES } from "@/lib/portals/publish-schedule";

export const PORTAL_ACTION_TOOLS = ["portal_publish", "portal_withdraw", "portal_schedule", "portal_schedule_cancel"] as const;
export type PortalActionTool = (typeof PORTAL_ACTION_TOOLS)[number];

export function isPortalActionTool(name: string): name is PortalActionTool {
  return (PORTAL_ACTION_TOOLS as readonly string[]).includes(name);
}

/** Câte anunțuri numite acoperă o propunere obișnuită. Peste atât, publicarea și retragerea devin un lot (HP4, `batch.ts`). */
export const PORTAL_ACTION_MAX_PROPERTIES = 10;
/** După atât timp fără decizie, propunerea nu se mai poate aproba. */
export const PORTAL_PROPOSAL_TTL_MS = 30 * 60_000;

export const PORTAL_ACTION_LABELS: Record<PortalActionTool, string> = {
  portal_publish: "Publicare pe portaluri",
  portal_withdraw: "Retragere de pe portaluri",
  portal_schedule: "Programarea publicării",
  portal_schedule_cancel: "Anularea programării",
};

/** HP2: programarea unei publicări deja programate, la altă oră. */
export const PORTAL_MOVE_LABEL = "Mutarea programării";

export const PORTAL_TOO_MANY =
  `O programare sau anularea ei acoperă cel mult ${PORTAL_ACTION_MAX_PROPERTIES} anunțuri într-o propunere. Cere-mi-le pe rând, câte ${PORTAL_ACTION_MAX_PROPERTIES}.`;
export const PORTAL_PROPOSAL_EXPIRED = "Propunerea a expirat după 30 de minute, așa că nu am făcut nimic. Cere-mi din nou.";
export const PORTAL_PROPOSAL_STALE = "Anunțul s-a schimbat de când am pregătit propunerea, așa că nu am făcut nimic. Cere-mi din nou.";
export const PORTAL_NO_CLIENT = "Acțiunea nu poate fi executată de aici. Deschide anunțul și folosește fila Publicare.";

const uuid = z.string().uuid();
const shared = {
  // Peste limită, cererea primește mesajul cu acțiunile în masă, nu o eroare de formă.
  propertyIds: z.array(uuid).min(1).max(200),
  portals: z.array(z.string().min(2).max(60)).min(1).max(60),
  // Scrise numai de server când pregătește propunerea; modelul nu le poate alege.
  proposedAt: z.string().max(40).optional(),
  stateKey: z.string().max(40).optional(),
  targets: z.array(z.object({ propertyId: uuid, portalIds: z.array(z.string().min(1).max(60)).min(1).max(60) })).max(PORTAL_ACTION_MAX_PROPERTIES).optional(),
};
const scheduleFields = {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  scheduledAt: z.string().max(40).optional(),
};

/** HP4: câte perechi anunț–portal acoperă cel mult o propunere de lot (limita unui lot de publicare). */
export const PORTAL_BATCH_MAX_PAIRS = 500;

export const PORTAL_SELECTION_STATES = ["published", "unpublished", "error", "in_progress"] as const;
export type PortalSelectionState = (typeof PORTAL_SELECTION_STATES)[number];

/** HP4: selecția pe care o rezolvă serverul, cu aceleași filtre ca `count_portal_listings`. */
export const portalSelectionSchema = z.object({
  portal: z.string().min(2).max(60).nullish(),
  state: z.enum(PORTAL_SELECTION_STATES).nullish(),
  mine: z.boolean().nullish(),
  agentId: z.string().uuid().nullish(),
  includeDevelopmentUnits: z.boolean().nullish(),
});
export type PortalSelection = z.infer<typeof portalSelectionSchema>;

/** Publicarea și retragerea primesc anunțuri numite sau o selecție; peste 10 anunțuri numite, cererea devine un lot. */
const batchable = z
  .object({
    propertyIds: z.array(uuid).max(PORTAL_BATCH_MAX_PAIRS).nullish(),
    selection: portalSelectionSchema.nullish(),
    portals: shared.portals,
    proposedAt: shared.proposedAt,
    stateKey: shared.stateKey,
    targets: shared.targets,
    // Scrise numai de server pentru un lot: ce a fost aprobat, cu amprenta fiecărui anunț.
    batch: z.boolean().optional(),
    selectionText: z.string().max(300).optional(),
    batchTargets: z
      .array(z.object({ propertyId: uuid, portalIds: z.array(z.string().min(1).max(60)).min(1).max(60), key: z.string().max(40).optional(), reference: z.string().max(80).optional() }))
      .max(PORTAL_BATCH_MAX_PAIRS)
      .optional(),
  })
  .refine((data) => (data.propertyIds?.length ?? 0) > 0 || data.selection != null || data.batch === true);

export const PORTAL_ACTION_SCHEMAS: Record<PortalActionTool, z.ZodTypeAny> = {
  portal_publish: batchable,
  portal_withdraw: batchable,
  portal_schedule: z.object({ ...shared, ...scheduleFields }),
  portal_schedule_cancel: z.object(shared),
};

/** De ce nu se poate schimba bifa unui portal; aceleași valori ca `PortalTickLock`. */
export type PortalLock = "soon" | "read_only" | "no_right" | "unavailable" | "not_configured" | "busy" | "no_slots" | "missing" | "contact";

/** Un portal al agenției, cu starea anunțului pe el, citită ca în fila Publicare. */
export type PortalRow = {
  id: string;
  name: string;
  /** Bifa salvată: agentul a cerut publicarea pe acest portal. */
  selected: boolean;
  /** Starea afișată pe card („Publicat”, „Refuzat”, „Nepublicat”…). */
  stateLabel: string;
  published: boolean;
  failed: boolean;
  lock: PortalLock | null;
  /** Motivul blocării, în cuvintele filei Publicare. */
  lockReason: string | null;
  missing: string[];
  /** Publicarea programată, dacă există (ISO UTC). */
  scheduledAt: string | null;
  /** „2 din 5 sloturi”, când agentul are locuri alocate pe portal. */
  slots: string | null;
  /** Bifa „Promovat” este salvată pe anunț: publicarea o aplică. */
  promotedSaved: boolean;
  /** Portalul are bifa „Promovat”: trimiterea păstrează valoarea salvată, ca fila Publicare. */
  promotionFlag: boolean;
};

/** Un anunț, cu tot ce verifică fila Publicare înainte de o trimitere. */
export type PortalSnapshot = {
  propertyId: string;
  reference: string;
  title: string;
  status: string;
  statusLabel: string;
  /** Anunțul este deja public pe site. */
  sitePublished: boolean;
  /** Ce lipsește ca anunțul să poată fi publicat deloc (câmpuri obligatorii), sau null. */
  listingMissing: string | null;
  /** Motivul pentru care anunțul nu poate pleca pe niciun portal (contactul agentului), sau null. */
  contactBlock: string | null;
  /** Amprenta conținutului: status, preț, titlu, agent. Se schimbă când anunțul este editat. */
  contentKey: string;
  portals: PortalRow[];
};

const fold = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Numele scurt al unui portal: „Storia.ro” → „storia”, „OLX.ro (cont prepaid)” → „olx”, „dealalert.ai” → „dealalert”. */
const shortName = (name: string) => fold(name.replace(/\(.*?\)/g, "")).replace(/\b(ro|com|md|net|ai)\b/g, "").replace(/\s+/g, " ").trim();
/** Fără spații: „deal alert” și „DealAlert” sunt același nume. */
const compact = (value: string) => value.replace(/ /g, "");

export type PortalName = { id: string; name: string };

/** Portalurile din listă care se potrivesc cu un nume spus de om: întâi potrivirea exactă, apoi începutul unui cuvânt. */
function matchPortals<T extends PortalName>(raw: string, portals: readonly T[]): T[] {
  const text = fold(raw);
  const short = shortName(raw);
  if (text === "") return [];
  const exact = portals.filter(
    (portal) =>
      portal.id === raw || fold(portal.id) === text || fold(portal.name) === text || shortName(portal.name) === short ||
      compact(fold(portal.name)) === compact(text) || (short !== "" && compact(shortName(portal.name)) === compact(short)),
  );
  if (exact.length > 0) return exact;
  return portals.filter((portal) => short !== "" && shortName(portal.name).split(" ").some((part) => part === short || (short.length >= 4 && part.startsWith(short))));
}

/** HP3: portalul este activat la agenție, dar starea lui nu a ajuns la Habi. Nu este „neactivat”. */
export const portalStateUnreadable = (name: string) => `${name} este activat la agenție, dar starea lui nu a putut fi citită acum, așa că nu am făcut nimic. Încearcă din nou peste puțin timp.`;
export const portalNotYetAvailable = (name: string) => `Publicarea pe ${name} nu este încă disponibilă.`;

/** Lista portalurilor activate, adăugată la mesajul unui portal neactivat (HP3). */
const activatedList = (portals: readonly PortalName[]) => (portals.length > 0 ? ` Portalurile activate acum: ${portals.map((portal) => portal.name).join(", ")}.` : "");

/**
 * Portalurile numite în cerere („Storia”, „olx”, „deal alert”, „căută.ro”), găsite printre cele ale agenției. Un nume
 * care nu se potrivește sau se potrivește cu mai multe oprește propunerea, cu un mesaj care spune ce s-a înțeles și ce
 * portaluri are agenția. `other` sunt portalurile activate care nu se pot folosi acum: cele a căror stare nu a putut
 * fi citită și cele încă indisponibile; un nume potrivit acolo primește motivul lui, nu „neactivat”.
 */
export function resolvePortals(
  wanted: readonly string[],
  portals: readonly PortalName[],
  other: { unreadable?: readonly PortalName[]; soon?: readonly PortalName[] } = {},
): { ok: true; ids: string[] } | { ok: false; message: string; unreadable?: true } {
  const ids: string[] = [];
  for (const raw of wanted) {
    if (fold(raw) === "") continue;
    const found = matchPortals(raw, portals);
    if (found.length === 0) {
      const unreadable = matchPortals(raw, other.unreadable ?? [])[0];
      if (unreadable) return { ok: false, message: portalStateUnreadable(unreadable.name), unreadable: true };
      const soon = matchPortals(raw, other.soon ?? [])[0];
      if (soon) return { ok: false, message: portalNotYetAvailable(soon.name) };
      return { ok: false, message: `„${raw.slice(0, 40)}” nu este printre portalurile activate ale agenției. Portalurile se activează din Setări → Portaluri, de către administrator.${activatedList(portals)}` };
    }
    if (found.length > 1) {
      return { ok: false, message: `„${raw.slice(0, 40)}” se potrivește cu mai multe portaluri: ${found.map((portal) => portal.name).join(", ")}. Întreabă utilizatorul pe care îl vrea.` };
    }
    const id = (found[0] as PortalName).id;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.length > 0 ? { ok: true, ids } : { ok: false, message: "Nu am înțeles pe ce portal. Întreabă utilizatorul." };
}

/** Momentul programării, din data și ora României cerute; `null` când nu sunt o dată și o oră reale. */
export function romaniaScheduleMoment(date: string, time: string): string | null {
  return bucharestLocalToUtc(date, time);
}

const labelOf = (snapshot: Pick<PortalSnapshot, "reference" | "title">) => `${snapshot.reference} — ${snapshot.title}`.slice(0, 140);

/** Unde se rezolvă fiecare piedică, în cuvintele utilizatorului. */
function blocker(snapshot: PortalSnapshot, portal: PortalRow): string | null {
  switch (portal.lock) {
    case null:
      return null;
    case "not_configured":
      return `${portal.name} nu este conectat pentru agenție. Se conectează din Setări → Portaluri, de către administrator.`;
    case "missing":
      return `${snapshot.reference}: pentru ${portal.name} lipsesc ${portal.missing.join(", ")}. Se completează în fișa anunțului, cu „Editează”.`;
    case "contact":
      return `${snapshot.reference}: ${snapshot.contactBlock ?? portal.lockReason ?? "lipsesc datele de contact ale agentului."} Se completează în Profilul meu.`;
    case "no_slots":
      return `${portal.name}: ${portal.lockReason ?? "nu mai sunt locuri libere de publicare."} Locurile se alocă din Setări → Portaluri, de către administrator.`;
    case "busy":
      return `${snapshot.reference}: ${portal.name} are o operațiune în curs pe acest anunț. Încearcă după ce se termină.`;
    case "no_right":
    case "read_only":
      return `${snapshot.reference}: nu ai drept să schimbi portalurile acestui anunț.`;
    case "soon":
    case "unavailable":
      return `Publicarea pe ${portal.name} nu este încă disponibilă.`;
  }
}

export type PortalTarget = { propertyId: string; portalIds: string[] };
export type PortalPlan =
  | { ok: true; targets: PortalTarget[]; rows: { field: string; label: string; from: string | null; to: string }[]; warnings: string[]; stateKey: string; /** HP2: toate perechile sunt programări mutate la altă oră. */ onlyMoves: boolean }
  | { ok: false; message: string };

/** Amprenta stării pe care a fost pregătită propunerea: conținutul anunțului și starea lui pe portalurile vizate. */
export function portalStateKey(snapshots: readonly PortalSnapshot[], portalIds: readonly string[]): string {
  return argumentsFingerprint(
    JSON.stringify(
      [...snapshots].sort((a, b) => a.propertyId.localeCompare(b.propertyId)).map((snapshot) => ({
        id: snapshot.propertyId,
        content: snapshot.contentKey,
        portals: snapshot.portals.filter((portal) => portalIds.includes(portal.id)).sort((a, b) => a.id.localeCompare(b.id)).map((portal) => [portal.id, portal.selected, portal.scheduledAt]),
      })),
    ),
  );
}

/**
 * Ce s-ar executa și ce arată cardul, din starea citită ACUM. Aceeași funcție rulează la propunere și din nou la
 * aprobare. O piedică reală (date lipsă, portal neconectat, fără locuri) oprește tot, cu ce lipsește și unde se
 * rezolvă; o pereche care este deja în starea cerută (deja publicat, deja retras) se sare și se spune.
 */
export function planPortalAction(
  tool: PortalActionTool,
  snapshots: readonly PortalSnapshot[],
  portalIds: readonly string[],
  when: { scheduledAt: string | null; now: number },
): PortalPlan {
  const blockers: string[] = [];
  const skipped: string[] = [];
  const warnings: string[] = [];
  const targets: PortalTarget[] = [];
  const rows: { field: string; label: string; from: string | null; to: string }[] = [];
  let moves = 0;
  let fresh = 0;

  if (tool === "portal_schedule") {
    if (!when.scheduledAt) return { ok: false, message: "Data sau ora programării nu sunt valide. Întreabă utilizatorul ziua și ora." };
    const windowError = scheduleWindowError(when.scheduledAt, when.now);
    if (windowError) return { ok: false, message: `${windowError} Publicarea se poate programa între 5 minute și 90 de zile de acum.` };
  }
  const moment = when.scheduledAt ? formatScheduleLabel(when.scheduledAt) : null;

  for (const snapshot of snapshots) {
    const wanted = portalIds.map((id) => snapshot.portals.find((portal) => portal.id === id)).filter((portal): portal is PortalRow => portal !== undefined);
    const chosen: PortalRow[] = [];
    const moved = new Set<string>();
    const before: string[] = [];
    const enabling = tool === "portal_publish" || tool === "portal_schedule";

    if (enabling && tool === "portal_publish" && snapshot.status !== "draft" && !SCHEDULE_PUBLISHABLE_STATUSES.has(snapshot.status)) {
      blockers.push(`${snapshot.reference} are statusul „${snapshot.statusLabel}” și nu poate fi publicat. Statusul se schimbă în fișa anunțului.`);
      continue;
    }
    if (tool === "portal_schedule" && !SCHEDULE_PUBLISHABLE_STATUSES.has(snapshot.status)) {
      blockers.push(`${snapshot.reference} are statusul „${snapshot.statusLabel}”. Se poate programa numai un anunț activ; statusul se schimbă în fișa anunțului.`);
      continue;
    }
    if (tool === "portal_publish" && snapshot.listingMissing) {
      blockers.push(`${snapshot.reference}: ${snapshot.listingMissing} Se completează în fișa anunțului, cu „Editează”.`);
      continue;
    }

    for (const portal of wanted) {
      if (tool === "portal_publish") {
        if (portal.selected && !portal.failed) {
          skipped.push(`${snapshot.reference} este deja ${portal.published ? "publicat" : "trimis"} pe ${portal.name} (${portal.stateLabel}).`);
          continue;
        }
        const problem = blocker(snapshot, portal);
        if (problem) { blockers.push(problem); continue; }
        if (portal.scheduledAt) warnings.push(`${snapshot.reference}: programarea de pe ${portal.name} (${formatScheduleLabel(portal.scheduledAt)}) se anulează, pentru că anunțul pleacă acum.`);
      } else if (tool === "portal_withdraw") {
        if (!portal.selected) {
          skipped.push(portal.scheduledAt
            ? `${snapshot.reference} nu este publicat pe ${portal.name}; are doar o programare (${formatScheduleLabel(portal.scheduledAt)}), care se poate anula.`
            : `${snapshot.reference} nu este publicat pe ${portal.name}.`);
          continue;
        }
        const problem = blocker(snapshot, portal);
        if (problem) { blockers.push(problem); continue; }
      } else if (tool === "portal_schedule") {
        if (portal.scheduledAt && Date.parse(portal.scheduledAt) === Date.parse(when.scheduledAt ?? "")) {
          skipped.push(`${snapshot.reference} are deja publicarea programată pe ${portal.name} la ${formatScheduleLabel(portal.scheduledAt)}.`);
          continue;
        }
        if (portal.selected) {
          skipped.push(`${snapshot.reference} este deja bifat pe ${portal.name} (${portal.stateLabel}); programarea este pentru portalurile nebifate.`);
          continue;
        }
        const problem = blocker(snapshot, portal);
        if (problem) { blockers.push(problem); continue; }
        // HP2: o programare existentă la altă oră se mută, cu aceeași aprobare.
        if (portal.scheduledAt) { moved.add(portal.id); before.push(`${portal.name}: programat la ${formatScheduleLabel(portal.scheduledAt)}`); }
      } else {
        if (!portal.scheduledAt) { skipped.push(`${snapshot.reference} nu are nicio publicare programată pe ${portal.name}.`); continue; }
        if (portal.lock === "no_right" || portal.lock === "read_only") { blockers.push(blocker(snapshot, portal) as string); continue; }
        before.push(`${portal.name}: programat la ${formatScheduleLabel(portal.scheduledAt)}`);
      }
      if (tool !== "portal_schedule_cancel" && !moved.has(portal.id)) before.push(`${portal.name}: ${portal.stateLabel}`);
      chosen.push(portal);
      if (enabling) {
        if (portal.slots) warnings.push(`${portal.name}: publicarea ocupă un loc de publicare al agentului (${portal.slots}).`);
        if (portal.promotedSaved) warnings.push(`${snapshot.reference} are bifa „Promovat” salvată pe ${portal.name}: publicarea aplică și promovarea, care poate fi plătită.`);
        if (portal.id === "olx_direct") warnings.push("OLX.ro (cont prepaid): publicarea poate consuma un anunț din pachetul plătit al contului.");
        if (portal.id === "imobiliare_ro") warnings.push("Imobiliare.ro decide singur dacă anunțul ocupă un loc din abonamentul agenției.");
      }
    }
    for (const id of portalIds) {
      if (!snapshot.portals.some((portal) => portal.id === id)) blockers.push(`${snapshot.reference}: portalul cerut nu este activat pentru agenție. Se activează din Setări → Portaluri.`);
    }
    if (chosen.length === 0) continue;

    const names = chosen.map((portal) => portal.name).join(", ");
    const movedNames = chosen.filter((portal) => moved.has(portal.id)).map((portal) => portal.name).join(", ");
    const freshNames = chosen.filter((portal) => !moved.has(portal.id)).map((portal) => portal.name).join(", ");
    moves += moved.size;
    fresh += chosen.length - moved.size;
    targets.push({ propertyId: snapshot.propertyId, portalIds: chosen.map((portal) => portal.id) });
    rows.push({
      field: `property:${snapshot.propertyId}`,
      // Un singur anunț este deja numit sus, pe card; mai multe apar fiecare pe nume.
      label: snapshots.length === 1 ? "Ce se schimbă" : labelOf(snapshot),
      from: before.join("; ") || null,
      to:
        tool === "portal_publish" ? `se trimite la publicare pe ${names}`
        : tool === "portal_withdraw" ? `dispare de pe ${names}`
        : tool === "portal_schedule"
          ? [freshNames ? `se publică pe ${freshNames} la ${moment}, ora României` : "", movedNames ? `programarea de pe ${movedNames} se mută la ${moment}, ora României` : ""].filter(Boolean).join("; ")
        : `programarea de pe ${names} se anulează`,
    });
    if (tool === "portal_publish" && snapshot.status === "draft") warnings.push(`${snapshot.reference} este ciornă: la aprobare devine „Activ”, ca la butonul „Publică”.`);
    if (tool === "portal_publish" && !snapshot.sitePublished) warnings.push(`${snapshot.reference} devine public și pe pagina de ofertă a agenției, ca la butonul „Publică”.`);
  }

  if (blockers.length > 0) return { ok: false, message: [...new Set(blockers)].join(" ") };
  if (targets.length === 0) return { ok: false, message: skipped.length > 0 ? [...new Set(skipped)].join(" ") : "Nu am găsit nimic de făcut pentru această cerere." };
  return { ok: true, targets, rows, warnings: [...new Set([...warnings, ...skipped.map((line) => `Sărit: ${line}`)])], stateKey: portalStateKey(snapshots, portalIds), onlyMoves: moves > 0 && fresh === 0 };
}

/** Ce se schimbă pentru agent, scris pe card înainte de aprobare. */
export function portalEffect(tool: PortalActionTool, many: boolean): string {
  const subject = many ? "anunțurile sunt trimise" : "anunțul este trimis";
  switch (tool) {
    case "portal_publish":
      return `După aprobare, ${subject} la publicare pe portalurile de mai sus. Rezultatul apare după ce răspunde fiecare portal.`;
    case "portal_withdraw":
      return `După aprobare, ${many ? "anunțurile dispar" : "anunțul dispare"} de pe portalurile de mai sus. ${many ? "Rămân" : "Rămâne"} în Habitoo și pe celelalte portaluri.`;
    case "portal_schedule":
      return "După aprobare, publicarea pornește singură la ora aleasă. O poți anula oricând din fila Publicare sau cerându-mi.";
    case "portal_schedule_cancel":
      return `După aprobare, ${many ? "anunțurile nu se mai publică" : "anunțul nu se mai publică"} la ora programată. Nimic altceva nu se schimbă.`;
  }
}

const romaniaClock = (at: number) => new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));

/** Rândurile cardului: acțiunea, portalurile, momentul și fiecare anunț pe nume. */
export function portalProposalCard(tool: PortalActionTool, plan: Extract<PortalPlan, { ok: true }>, snapshots: readonly PortalSnapshot[], when: { scheduledAt: string | null; now: number }) {
  const names = new Map(snapshots.flatMap((snapshot) => snapshot.portals.map((portal) => [portal.id, portal.name] as const)));
  const portalNames = [...new Set(plan.targets.flatMap((target) => target.portalIds))].map((id) => names.get(id) ?? id);
  const first = snapshots.find((snapshot) => snapshot.propertyId === plan.targets[0]?.propertyId) as PortalSnapshot;
  const many = plan.targets.length > 1;
  return {
    entityLabel: many ? `${plan.targets.length} anunțuri` : labelOf(first),
    entityId: first.propertyId,
    changes: [
      { field: "action", label: "Acțiune", from: null, to: tool === "portal_schedule" && plan.onlyMoves ? PORTAL_MOVE_LABEL : PORTAL_ACTION_LABELS[tool] },
      { field: "portals", label: portalNames.length === 1 ? "Portal" : "Portaluri", from: null, to: portalNames.join(", ") },
      ...(tool === "portal_schedule" && when.scheduledAt ? [{ field: "when", label: "Data și ora României", from: null, to: formatScheduleLabel(when.scheduledAt) }] : []),
      ...plan.rows,
    ],
    reason: portalEffect(tool, many),
    warnings: [...plan.warnings, `Propunerea se poate aproba până la ora ${romaniaClock(when.now + PORTAL_PROPOSAL_TTL_MS)} (30 de minute).`],
  };
}

/** De ce o propunere aprobată nu mai poate fi executată; `null` când poate. */
export function portalApprovalProblem(args: { proposedAt?: unknown; stateKey?: unknown }, currentKey: string, now: number): string | null {
  const proposed = typeof args.proposedAt === "string" ? Date.parse(args.proposedAt) : Number.NaN;
  if (!Number.isFinite(proposed) || typeof args.stateKey !== "string") return PORTAL_PROPOSAL_STALE;
  if (now - proposed > PORTAL_PROPOSAL_TTL_MS) return PORTAL_PROPOSAL_EXPIRED;
  return args.stateKey === currentKey ? null : PORTAL_PROPOSAL_STALE;
}

export type PortalStepResult = { reference: string; portalName: string; ok: boolean; message: string | null };

/**
 * Ce spune Habi imediat după aprobare. O publicare sau o retragere este doar TRIMISĂ: „publicat” se spune numai după
 * ce portalul confirmă (`portalOutcomeText`).
 */
export function portalExecutionText(tool: PortalActionTool, steps: readonly PortalStepResult[], scheduledAt: string | null): { ok: boolean; message: string } {
  const done = steps.filter((step) => step.ok);
  const failed = steps.filter((step) => !step.ok);
  const group = (list: readonly PortalStepResult[]) => {
    const byReference = new Map<string, string[]>();
    for (const step of list) byReference.set(step.reference, [...(byReference.get(step.reference) ?? []), step.portalName]);
    return [...byReference.entries()].map(([reference, portals]) => `${reference} pe ${portals.join(", ")}`).join("; ");
  };
  const lines: string[] = [];
  if (done.length > 0) {
    if (tool === "portal_publish") lines.push(`Trimis la publicare: ${group(done)}. Nu este încă publicat: îți spun rezultatul după ce răspunde portalul.`);
    if (tool === "portal_withdraw") lines.push(`Retragere trimisă: ${group(done)}. Anunțul dispare de acolo după ce portalul confirmă.`);
    if (tool === "portal_schedule") lines.push(`Publicare programată: ${group(done)}, la ${scheduledAt ? formatScheduleLabel(scheduledAt) : "ora aleasă"}, ora României.`);
    if (tool === "portal_schedule_cancel") lines.push(`Programare anulată: ${group(done)}.`);
  }
  for (const step of failed) lines.push(`${step.reference} pe ${step.portalName}: ${step.message ?? "nu a putut fi trimis."}`);
  return { ok: done.length > 0, message: lines.join("\n") || "Nu s-a executat nimic." };
}

export type PortalJobOutcome = { reference: string; portalName: string; status: "pending" | "done" | "error"; confirmed: boolean; message: string | null };

/** Rezultatul venit de la portaluri, după ce toate trimiterile s-au încheiat; `null` cât mai este una în lucru. */
export function portalOutcomeText(tool: "portal_publish" | "portal_withdraw", outcomes: readonly PortalJobOutcome[]): string | null {
  if (outcomes.length === 0 || outcomes.some((outcome) => outcome.status === "pending")) return null;
  const lines = outcomes.map((outcome) => {
    const where = `${outcome.reference} pe ${outcome.portalName}`;
    if (outcome.status === "error") return `${where}: ${tool === "portal_publish" ? "nu a fost publicat" : "nu a fost retras"}. ${outcome.message ?? "Portalul a refuzat."}`;
    if (tool === "portal_withdraw") return `${where}: retras.`;
    return outcome.confirmed ? `${where}: publicat.` : `${where}: portalul a primit anunțul, dar nu a confirmat încă publicarea. Starea apare în fila Publicare.`;
  });
  return `Rezultatul de la portaluri:\n${lines.join("\n")}`;
}
