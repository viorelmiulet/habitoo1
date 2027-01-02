import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { resolvePublishingOrg } from "@/lib/portals.functions";

const inputSchema = z.object({
  organizationId: z.string().uuid().optional(),
  scope: z.enum(["mine", "all"]).default("mine"),
  portalKeys: z.array(z.string().min(1).max(40)).max(40).nullable().default(null),
});

// MB3: nucleele stau în `republish-run.server.ts`, chemate și de aplicația de telefon.
export const getRepublishPreview = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const org = await resolvePublishingOrg(context as never, data.organizationId);
    const { republishPreviewCore } = await import("@/lib/portals/republish-run.server");
    return republishPreviewCore(org, context.userId, data);
  });

export const startRepublish = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const org = await resolvePublishingOrg(context as never, data.organizationId);
    const { startRepublishCore } = await import("@/lib/portals/republish-run.server");
    return startRepublishCore(org, context.userId, data);
  });

export const getRepublishBatch = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ batchId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { republishBatchCore } = await import("@/lib/portals/republish-run.server");
    return republishBatchCore(context.supabase, data.batchId);
  });

export const stopRepublishBatch = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => z.object({ batchId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { stopRepublishCore } = await import("@/lib/portals/republish-run.server");
    return stopRepublishCore(context.supabase, data.batchId);
  });
