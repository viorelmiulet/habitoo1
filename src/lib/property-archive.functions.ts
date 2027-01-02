/**
 * Arhivarea unei proprietăți: iese din listă, dar nimic nu se pierde.
 *
 * Regula de siguranță: o proprietate publicată pe portaluri sau oferită în
 * Colaborare NU poate fi arhivată cât timp e activă acolo. Altfel ar dispărea
 * din CRM, dar ar rămâne vizibilă public, fără ca agentul să mai aibă unde s-o
 * gestioneze. Portalurile NU blochează: la arhivare se pune în coadă retragerea
 * automată (motiv `archived`), pe calea debifării. Colaborarea blochează în continuare.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
// Logica stă în `property-archive.server.ts`, folosită și de aplicația de telefon.
export type { ArchiveBlocker, ArchiveResult, PropertyArchiveState } from "./property-archive.server";

export const getPropertyArchiveState = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => (await import("./property-archive.server")).propertyArchiveStateCore(context as never, data));
export const archiveProperty = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => (await import("./property-archive.server")).archivePropertyCore(context as never, data));
export const unarchiveProperty = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((data: unknown) => z.object({ propertyId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => (await import("./property-archive.server")).unarchivePropertyCore(context as never, data));
