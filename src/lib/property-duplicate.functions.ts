import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";

// Logica stă în `property-duplicate.server.ts`, folosită și de aplicația de telefon.
export type { DuplicatePropertyResult } from "./property-duplicate.server";

export const duplicateProperty = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => (await import("./property-duplicate.server")).duplicatePropertyCore(context as never, data));
