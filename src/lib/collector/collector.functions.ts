/**
 * Colectorul de anunțuri — server functions rezervate superadminului.
 *
 * Citirea datelor brute și activarea surselor sunt exclusiv ale superadminului.
 * Nimic nu rulează automat: o sursă începe să fie parcursă doar după ce este
 * activată, iar worker-ul (cron) este armat în acel moment.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import "./adapters.register";

type AuthContext = {
  userId: string;
  supabase: { rpc: (fn: string) => Promise<{ data: unknown }> };
};

async function requireSuperadmin(context: AuthContext): Promise<void> {
  const { data } = await context.supabase.rpc("is_superadmin");
  if (data !== true) {
    throw new Error("Această operațiune este rezervată administratorilor platformei.");
  }
}

export type CollectorSourceView = {
  key: string;
  label: string;
  baseUrl: string;
  enabled: boolean;
  crawlDelayMs: number;
  maxPagesPerRun: number;
  notes: string | null;
  robotsCheckedAt: string | null;
  hasAdapter: boolean;
  lastRun: {
    startedAt: string;
    finishedAt: string | null;
    status: string;
    stopReason: string | null;
    stopLabel: string | null;
    pagesFetched: number;
    itemsFound: number;
    itemsNew: number;
    itemsUpdated: number;
    errors: string[];
  } | null;
  itemsActive: number;
};

export const listCollectorSources = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CollectorSourceView[]> => {
    await requireSuperadmin(context as unknown as AuthContext);
    const { listCollectorSourcesCore } = await import("./collector-admin.server");
    return listCollectorSourcesCore();
  });

export const setCollectorSourceEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { key: string; enabled: boolean }) =>
    z.object({ key: z.string().min(1), enabled: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireSuperadmin(context as unknown as AuthContext);
    const { setCollectorSourceEnabledCore } = await import("./collector-admin.server");
    return setCollectorSourceEnabledCore(data);
  });

export const runCollectorSourceNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { key: string }) => z.object({ key: z.string().min(1) }).parse(input))
  .handler(async ({ data, context }) => {
    const auth = context as unknown as AuthContext;
    await requireSuperadmin(auth);
    const { runCollectorSourceCore } = await import("./collector-admin.server");
    return runCollectorSourceCore(auth.userId, data.key);
  });
