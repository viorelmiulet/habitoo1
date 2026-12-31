import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { importCollaborationOfferCore, type CollaborationImportResult, type CollaborationImportState, type PropertyCollaborationImport } from "./collaboration-import";
import { loadCollaborationImportStates, loadPropertyCollaborationImport, type ImportReadClient } from "./collaboration-import.server";

/** Importă o ofertă din Colaborare în portofoliul agentului; regulile sunt verificate în baza de date, ca utilizator. */
export const importCollaborationOffer = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ offerId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }): Promise<CollaborationImportResult> => {
    // IP5: agenția demonstrativă vede ofertele agenției pereche, dar nu le importă în portofoliu.
    await (await import("@/lib/review-demo.server")).assertReviewDemoAllowsUser((context as { userId: string }).userId, "import");
    return importCollaborationOfferCore(context.supabase as unknown as Parameters<typeof importCollaborationOfferCore>[0], data.offerId);
  });

/** Importurile active ale agenției mele pentru ofertele afișate: cine a importat, când și anunțul rezultat. */
export const getCollaborationImportStates = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ offerId: z.string().uuid().optional() }).parse(data ?? {}))
  .handler(async ({ context, data }): Promise<Record<string, CollaborationImportState>> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return loadCollaborationImportStates(supabaseAdmin as unknown as ImportReadClient, context.supabase as unknown as ImportReadClient, context.userId, data.offerId);
  });

/** Nota „Importat din Colaborare” a unui anunț și blocarea oferirii lui mai departe. */
export const getPropertyCollaborationImport = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }): Promise<PropertyCollaborationImport> =>
    loadPropertyCollaborationImport(context.supabase as unknown as ImportReadClient, data.propertyId));
