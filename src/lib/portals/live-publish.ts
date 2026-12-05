/**
 * „Publicare live” pe Acasă: calcule pure peste rândurile din `portal_publish_jobs`
 * cerute de utilizatorul curent. Republicările în masă au propriul indicator și nu intră aici.
 */
import { portalsLabel } from "@/lib/portals/integration-pages";

export type LiveJob = {
  id: string;
  property_id: string;
  portal_key: string;
  status: string;
  enabled: boolean;
  result_ok: boolean | null;
  result_action: string | null;
  created_at: string;
  next_attempt_at: string;
  cancelled_at: string | null;
  reference: string | null;
};

export type LivePortalState = "working" | "ok" | "error" | "skipped";
export type LivePortal = { key: string; state: LivePortalState; published: boolean };
export type LiveRun = {
  propertyId: string;
  reference: string | null;
  /** Momentul de la care joburile aparțin acestei publicări. */
  since: string;
  portals: LivePortal[];
  total: number;
  finished: number;
  /** Portaluri pe care anunțul a fost publicat sau actualizat cu succes. */
  published: number;
  done: boolean;
};

/** Un job programat mult mai târziu nu este „în curs” pentru utilizator. */
const SOON_MS = 10 * 60_000;
/** Joburile aceleiași apăsări pe „Publică” pot fi înscrise la câteva secunde distanță. */
const SAME_RUN_MS = 60_000;

export function isLiveJobActive(job: LiveJob, now: number): boolean {
  if (job.cancelled_at || (job.status !== "queued" && job.status !== "running")) return false;
  return job.status === "running" || new Date(job.next_attempt_at).getTime() <= now + SOON_MS;
}

function portalState(job: LiveJob, now: number): LivePortalState {
  if (job.status === "queued" || job.status === "running") return isLiveJobActive(job, now) ? "working" : "skipped";
  if (job.cancelled_at || job.result_action === "skipped" || job.result_action === "cancelled") return "skipped";
  return job.status === "done" && job.result_ok !== false ? "ok" : "error";
}

/**
 * Publicările de afișat: proprietățile cu joburi în curs și cele urmărite deja (`tracked`:
 * proprietate → `since`), care rămân vizibile, terminate, până când cardul le scoate.
 */
export function liveRuns(jobs: LiveJob[], tracked: Readonly<Record<string, string>>, now: number): LiveRun[] {
  const byProperty = new Map<string, LiveJob[]>();
  for (const job of jobs) byProperty.set(job.property_id, [...(byProperty.get(job.property_id) ?? []), job]);

  const runs: LiveRun[] = [];
  for (const [propertyId, list] of byProperty) {
    const active = list.filter((job) => isLiveJobActive(job, now));
    const firstActive = active.reduce<number | null>((min, job) => {
      const t = new Date(job.created_at).getTime();
      return min === null || t < min ? t : min;
    }, null);
    const trackedSince = tracked[propertyId];
    if (firstActive === null && !trackedSince) continue;
    const sinceMs = Math.min(
      firstActive === null ? Infinity : firstActive - SAME_RUN_MS,
      trackedSince ? new Date(trackedSince).getTime() : Infinity,
    );
    const latest = new Map<string, LiveJob>();
    for (const job of list) {
      if (new Date(job.created_at).getTime() < sinceMs) continue;
      const seen = latest.get(job.portal_key);
      if (!seen || seen.created_at < job.created_at) latest.set(job.portal_key, job);
    }
    const portals = [...latest.values()]
      .sort((a, b) => a.portal_key.localeCompare(b.portal_key))
      .map((job) => {
        const state = portalState(job, now);
        return { key: job.portal_key, state, published: state === "ok" && job.enabled };
      });
    if (!portals.length) continue;
    const finished = portals.filter((p) => p.state !== "working").length;
    runs.push({
      propertyId,
      reference: list.find((job) => job.reference)?.reference ?? null,
      since: new Date(sinceMs).toISOString(),
      portals,
      total: portals.length,
      finished,
      published: portals.filter((p) => p.published).length,
      done: finished === portals.length,
    });
  }
  return runs.sort((a, b) => Number(a.done) - Number(b.done) || b.since.localeCompare(a.since));
}

/** Mesajul de final; fără portaluri publicate (doar retrageri sau erori) nu se anunță nimic. */
export function livePublishToast(run: LiveRun): string | null {
  if (!run.done || run.published === 0) return null;
  return `${run.reference ?? "Proprietatea"} publicat pe ${portalsLabel(run.published)}`;
}
