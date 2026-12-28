import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";

export const getPrivateListingImports = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<Record<string, string>> => {
    const imports: Record<string, string> = {};
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await context.supabase.from("private_listing_imports")
        .select("listing_id, property_id").order("consent_at").range(offset, offset + 999);
      if (error) throw new Error("Importurile nu pot fi încărcate acum.");
      for (const row of data ?? []) if (row.listing_id) imports[row.listing_id] = row.property_id;
      if ((data?.length ?? 0) < 1000) break;
    }
    return imports;
  });

export const importPrivateListingSchema = z.object({ listingId: z.string().uuid(), consent: z.literal(true) });

export const importPrivateListing = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => importPrivateListingSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { importPrivateListingForUser } = await import("./private-listing-import-core.server");
    return importPrivateListingForUser(context.supabase, context.userId, data.listingId, data.consent);
  });
