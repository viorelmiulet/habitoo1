/** Floor Planner: funcțiile de server pentru planul 3D generat din schița cadastrală. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FLOOR_PLAN_FEATURE } from "./floor-plan";

async function floorPlanDeps(context: { supabase: unknown; userId: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { isAiFeatureEnabled } = await import("@/lib/ai/features/features.server");
  return {
    supabase: context.supabase,
    userId: context.userId,
    admin: supabaseAdmin,
    featureEnabled: (organizationId: string) => isAiFeatureEnabled(organizationId, FLOOR_PLAN_FEATURE),
  };
}

const idInput = (input: unknown) => z.object({ id: z.string().uuid() }).parse(input);

/** Pornește generarea din schița încărcată în stocarea agenției (JPG, PNG sau WebP, cel mult 10 MB). */
export const startFloorPlan3d = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sourcePath: z.string().max(500).nullable().default(null) }).parse(input))
  .handler(async ({ data, context }) => {
    const { startFloorPlan } = await import("./floor-plan.server");
    return startFloorPlan(await floorPlanDeps(context), data);
  });

/** Starea unui plan (în lucru, reușit sau eșuat), cu linkuri semnate. */
export const getFloorPlan3d = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(idInput)
  .handler(async ({ data, context }) => {
    const { readFloorPlan } = await import("./floor-plan.server");
    return readFloorPlan(await floorPlanDeps(context), data.id);
  });

/** Planurile 3D ale agenției, cele mai recente primele. */
export const listFloorPlans3d = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listFloorPlans } = await import("./floor-plan.server");
    return listFloorPlans(await floorPlanDeps(context));
  });

/** Șterge un plan propriu, împreună cu schița și imaginea generată. */
export const deleteFloorPlan3d = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(idInput)
  .handler(async ({ data, context }) => {
    const { deleteFloorPlan } = await import("./floor-plan.server");
    return deleteFloorPlan(await floorPlanDeps(context), data.id);
  });
