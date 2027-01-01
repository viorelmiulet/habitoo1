/** PI2 — panoul agenției pentru portalurile cu confirmare: numai administratorul agenției, pentru agenția lui. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { requireOrgAdminOrg } from "@/lib/portal-activation.functions";

const input = (raw: unknown) => z.object({ portalId: z.string().min(1).max(40) }).parse(raw);

export const getPortalConfirmationPanel = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const organizationId = await requireOrgAdminOrg(context as never);
    const { loadPortalConfirmationPanel } = await import("@/lib/portal-confirmation.server");
    return loadPortalConfirmationPanel(organizationId, data.portalId);
  });

/** Cifrele stării „activ”, citite separat: trec prin toate anunțurile agenției. */
export const getPortalConfirmationStats = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const organizationId = await requireOrgAdminOrg(context as never);
    const { loadPortalConfirmationStats } = await import("@/lib/portal-confirmation.server");
    return loadPortalConfirmationStats(organizationId, data.portalId);
  });

export const cancelPortalConfirmationRequest = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const organizationId = await requireOrgAdminOrg(context as never);
    const { cancelPortalConfirmation } = await import("@/lib/portal-confirmation.server");
    return cancelPortalConfirmation({ organizationId, userId: context.userId, portalId: data.portalId });
  });
