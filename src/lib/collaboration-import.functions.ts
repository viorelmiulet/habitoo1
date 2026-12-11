import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { importCollaborationOfferCore, type CollaborationImportResult } from "./collaboration-import";

/** Importă o ofertă din Colaborare în portofoliul agentului; regulile sunt verificate în baza de date, ca utilizator. */
export const importCollaborationOffer = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ offerId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }): Promise<CollaborationImportResult> =>
    importCollaborationOfferCore(context.supabase as unknown as Parameters<typeof importCollaborationOfferCore>[0], data.offerId));
