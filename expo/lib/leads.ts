// Rules of the Lead-uri screen without interface. No React Native imports: they run under `bun test`.
import { type Lead, PICKABLE_STAGES, type Stage, type StageCounts, STAGES } from "./data";

export interface LeadFilter {
  /** "all" for „Toate”, otherwise the stage. */
  key: "all" | Stage;
  /** The stage sent to the server; null for „Toate”. */
  stage: Stage | null;
  label: string;
  /** The number beside the name; null when the server sent no counts. */
  count: number | null;
}

/** A count that may be missing or broken: a whole number, never below zero. */
function whole(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** How many leads a stage has, or null when the counts are missing. */
export function stageCount(counts: StageCounts | null | undefined, stage: Stage): number | null {
  if (!counts || stage === "__unknown__") return null;
  return whole(counts[stage]);
}

/**
 * The filter row: „Toate” first with the sum, then only the stages that have leads, in pipeline order.
 * Without counts only „Toate” appears, with no number. `keep` is the chosen stage: it stays in the row even at zero.
 */
export function leadFilters(counts: StageCounts | null | undefined, keep?: Stage | null): LeadFilter[] {
  if (!counts) return [{ key: "all", stage: null, label: "Toate", count: null }];
  const stages = STAGES.filter((stage) => stage.value !== "__unknown__").map((stage) => ({ ...stage, count: stageCount(counts, stage.value) ?? 0 }));
  return [
    { key: "all", stage: null, label: "Toate", count: stages.reduce((sum, stage) => sum + stage.count, 0) },
    ...stages.filter((stage) => stage.count > 0 || stage.value === keep).map((stage) => ({ key: stage.value, stage: stage.value, label: stage.plural, count: stage.count })),
  ];
}

/** The small line under a lead's name: where it came from and the property it asks about, whichever exist. */
export function leadMeta(lead: Pick<Lead, "source"> & { propertyTitle?: string | null }): string {
  return [lead.source, lead.propertyTitle].map((part) => (part ?? "").trim()).filter(Boolean).join(" · ");
}

/** The line under the name on a lead's page: where the lead came from and how long ago, whichever exist. */
export function leadByline(source: string | null | undefined, ago: string): string {
  return [(source ?? "").trim(), ago ? `primit ${ago}` : ""].filter(Boolean).join(" · ");
}

/** Counts after a lead leaves `from` and enters `to`; either may be null (added or removed). */
export function shiftCounts(counts: StageCounts | null, from: Stage | null | undefined, to: Stage | null | undefined): StageCounts | null {
  if (!counts || from === to) return counts;
  const next = { ...counts };
  if (from && from !== "__unknown__") next[from] = Math.max(0, whole(next[from]) - 1);
  if (to && to !== "__unknown__") next[to] = whole(next[to]) + 1;
  return next;
}

/** The list of one stage after `lead` changed: it leaves when its stage differs, joins (newest first) when it matches. */
export function placeInStage(list: readonly Lead[], stage: Stage, lead: Lead | null, removedId?: string): Lead[] {
  if (!lead) return list.filter((l) => l.id !== removedId);
  const rest = list.filter((l) => l.id !== lead.id);
  if (lead.stage !== stage) return rest;
  return [...rest, lead].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

/** The stage after `stage` among those an agent can pick; null at the last one or from a stage that cannot be picked. */
export function nextStage(stage: Stage): Stage | null {
  const index = PICKABLE_STAGES.indexOf(stage);
  return index < 0 ? null : (PICKABLE_STAGES[index + 1] ?? null);
}
