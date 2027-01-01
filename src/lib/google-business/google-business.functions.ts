// GB1 — Setări → Promovare: profilul Google al agenției. Doar administratorul agenției; nu întoarce niciodată tokenuri.
// Cât timp funcția e oprită din SuperAdmin sau lipsesc secretele, starea spune „indisponibil”, iar restul apelurilor sunt refuzate.
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import {
  GOOGLE_POSTS_MODES,
  GOOGLE_POSTS_SETTING_KEY,
  googleBusinessErrorText,
  type GoogleBusinessOverview,
  type GoogleBusinessProfile,
  type GooglePostsSetting,
} from "./messages";

type Ctx = { userId: string; supabase: { rpc: (name: string) => PromiseLike<{ data: unknown }> } };

async function deps() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { assertReviewDemoAllows } = await import("@/lib/review-demo.server");
  return {
    db: supabaseAdmin,
    fetch,
    env: { clientId: process.env["GOOGLE_BUSINESS_CLIENT_ID"], clientSecret: process.env["GOOGLE_BUSINESS_CLIENT_SECRET"] },
    // Aceeași regulă ca la Facebook: agenția demonstrativă nu trimite nimic în afara platformei.
    assertDemoAllows: (organizationId: string) => assertReviewDemoAllows(organizationId, "publish"),
  };
}

/** Transformă codurile interne în propoziții pentru om; nimic de la Google nu ajunge în mesaj. */
async function run<T>(work: () => Promise<T>): Promise<T> {
  const { GoogleBusinessError } = await import("./core");
  try {
    return await work();
  } catch (e) {
    if (e instanceof GoogleBusinessError) {
      if (e.code === "forbidden" || e.code === "disabled") setResponseStatus(403);
      throw new Error(googleBusinessErrorText(e.code));
    }
    throw e;
  }
}

export const getGoogleBusinessOverview = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<GoogleBusinessOverview> => {
    setResponseHeader("Cache-Control", "no-store");
    const { googleBusinessOverview } = await import("./google-business.server");
    const d = await deps();
    return run(() => googleBusinessOverview(d, (context as unknown as Ctx).userId));
  });

export const startGoogleBusinessConnect = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<{ url: string }> => {
    const { startGoogleBusiness } = await import("./google-business.server");
    const d = await deps();
    return run(() => startGoogleBusiness(d, (context as unknown as Ctx).userId));
  });

export const listGoogleBusinessProfileChoices = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<{ profiles: GoogleBusinessProfile[] }> => {
    setResponseHeader("Cache-Control", "no-store");
    const { listGoogleBusinessProfiles } = await import("./google-business.server");
    const d = await deps();
    return run(() => listGoogleBusinessProfiles(d, (context as unknown as Ctx).userId));
  });

export const chooseGoogleBusinessProfileFn = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ accountId: z.string().min(1).max(64), locationId: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data, context }) => {
    const { chooseGoogleBusinessProfile } = await import("./google-business.server");
    const d = await deps();
    return run(() => chooseGoogleBusinessProfile(d, (context as unknown as Ctx).userId, data));
  });

export const disconnectGoogleBusinessFn = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }) => {
    const { disconnectGoogleBusiness } = await import("./google-business.server");
    const d = await deps();
    return run(() => disconnectGoogleBusiness(d, (context as unknown as Ctx).userId));
  });

// ── SuperAdmin: comutatorul „Postări pe Google” ──────────────────────────────

async function requireSuperadmin(context: unknown) {
  const { data } = await (context as Ctx).supabase.rpc("is_superadmin");
  if (data !== true) {
    setResponseStatus(403);
    throw new Error("Acces refuzat: doar SuperAdmin.");
  }
}

export const getGooglePostsSetting = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<GooglePostsSetting & { secretsSet: boolean }> => {
    await requireSuperadmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadGooglePostsSetting } = await import("./google-business.server");
    return {
      ...(await loadGooglePostsSetting(supabaseAdmin)),
      secretsSet: !!process.env["GOOGLE_BUSINESS_CLIENT_ID"] && !!process.env["GOOGLE_BUSINESS_CLIENT_SECRET"],
    };
  });

export const saveGooglePostsSetting = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ mode: z.enum(GOOGLE_POSTS_MODES), organizationIds: z.array(z.string().uuid()).max(5000) }).parse(input))
  .handler(async ({ data, context }): Promise<GooglePostsSetting> => {
    await requireSuperadmin(context);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const value: GooglePostsSetting = { mode: data.mode, organizationIds: [...new Set(data.organizationIds)] };
    const userId = (context as unknown as Ctx).userId;
    const { error } = await db.from("platform_settings").upsert({ key: GOOGLE_POSTS_SETTING_KEY, value: value as never, updated_at: new Date().toISOString(), updated_by: userId });
    if (error) throw new Error("Setarea „Postări pe Google” nu a putut fi salvată.");
    await db.from("audit_logs").insert({ organization_id: null, actor_id: userId, action: "platform.settings_updated", entity: "platform_settings", new_values: { key: GOOGLE_POSTS_SETTING_KEY, mode: value.mode, organizations: value.organizationIds.length } });
    return value;
  });
