/**
 * Joburile de publicare cerute de utilizator, pentru cardul „Publicare live” de pe Acasă.
 * Se citesc cu clientul autentificat (RLS) și se reîmprospătează des doar cât există joburi în curs.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/components/ui/sonner";
import { liveRuns, livePublishToast, type LiveJob, type LiveRun } from "@/lib/portals/live-publish";

const WINDOW_MS = 6 * 3_600_000;
export const LIVE_POLL_MS = 3_000;
const IDLE_POLL_MS = 20_000;
/** Cât mai rămâne cardul pe ecran după ce toate joburile s-au terminat. */
export const LIVE_LINGER_MS = 5_000;

async function fetchLiveJobs(userId: string): Promise<LiveJob[]> {
  const { data, error } = await supabase
    .from("portal_publish_jobs")
    .select("id,property_id,portal_key,status,enabled,result_ok,result_action,created_at,next_attempt_at,cancelled_at,properties(reference)")
    .eq("requested_by", userId)
    .is("republish_batch_id", null)
    .gte("created_at", new Date(Date.now() - WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw error;
  return (data ?? []).map(({ properties, ...job }) => ({
    ...job,
    reference: (properties as { reference: string | null } | null)?.reference ?? null,
  }));
}

/** Starea cardului din lista de joburi: ce se arată, cu anunț la final și dispariție după câteva secunde. */
export function useLiveRuns(jobs: LiveJob[], announce: (message: string) => void = toast.success): LiveRun[] {
  const [tracked, setTracked] = useState<Record<string, string>>({});
  const announced = useRef(new Set<string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const runs = useMemo(() => liveRuns(jobs, tracked, Date.now()), [jobs, tracked]);

  useEffect(() => {
    const fresh = runs.filter((run) => !run.done && tracked[run.propertyId] !== run.since);
    if (fresh.length) setTracked((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((run) => [run.propertyId, run.since])) }));
    for (const run of runs) {
      const key = `${run.propertyId}:${run.since}`;
      if (!run.done || announced.current.has(key)) continue;
      announced.current.add(key);
      const message = livePublishToast(run);
      if (message) announce(message);
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        setTracked((prev) => {
          if (prev[run.propertyId] !== run.since) return prev;
          const { [run.propertyId]: _gone, ...rest } = prev;
          return rest;
        });
      }, LIVE_LINGER_MS);
      timers.current.add(timer);
    }
  }, [runs, tracked, announce]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return runs;
}

export function useLivePublish(userId: string | undefined): LiveRun[] {
  const query = useQuery({
    queryKey: ["live-publish", userId],
    enabled: Boolean(userId),
    queryFn: () => fetchLiveJobs(userId as string),
    refetchOnWindowFocus: true,
    refetchInterval: (q) => {
      const jobs = q.state.data ?? [];
      return jobs.some((job) => job.status === "queued" || job.status === "running") ? LIVE_POLL_MS : IDLE_POLL_MS;
    },
  });
  return useLiveRuns(query.data ?? []);
}
