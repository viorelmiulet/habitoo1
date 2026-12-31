// „Site-ul agenției” — setări (doar administratorul agenției) și bifa per anunț.
import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { assertPortalPropertyAccess, resolvePublishingOrg } from "@/lib/portals.functions";
import { AGENCY_SITE_PORTAL_KEY, normalizeAgencySiteUrl } from "@/lib/site-feed/agency-site";

type Ctx = Parameters<typeof resolvePublishingOrg>[0];

async function loadServer() {
  const [{ supabaseAdmin }, site] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("@/lib/site-feed/agency-site.server"),
  ]);
  return { admin: supabaseAdmin, site };
}

async function requireAgencyAdmin(context: Ctx): Promise<string> {
  const { data: isAdmin } = await context.supabase.rpc("is_org_admin");
  if (isAdmin !== true) {
    setResponseStatus(403);
    throw new Error("Acces refuzat: doar administratorul agenției gestionează site-ul agenției.");
  }
  const { data: profile } = await (context.supabase as unknown as {
    from: (t: "profiles") => { select: (c: string) => { eq: (c: string, v: string) => { maybeSingle: () => PromiseLike<{ data: { organization_id: string | null } | null }> } } };
  }).from("profiles").select("organization_id").eq("id", (context as unknown as { userId: string }).userId).maybeSingle();
  if (!profile?.organization_id) throw new Error("Agenția nu este configurată.");
  return profile.organization_id;
}

export type AgencySiteSettings = {
  configured: boolean;
  siteUrl: string | null;
  displayName: string;
  active: boolean;
  agencyName: string;
};

export const getAgencySiteSettings = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<AgencySiteSettings> => {
    const organizationId = await requireAgencyAdmin(context as unknown as Ctx);
    const { admin, site } = await loadServer();
    const [row, { data: org }] = await Promise.all([
      site.loadAgencySite(admin, organizationId),
      admin.from("organizations").select("name").eq("id", organizationId).maybeSingle(),
    ]);
    const agencyName = org?.name ?? "";
    return {
      configured: row !== null,
      siteUrl: row?.site_url ?? null,
      displayName: row?.display_name ?? agencyName,
      active: row?.active ?? false,
      agencyName,
    };
  });

export const saveAgencySiteSettings = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) =>
    z.object({
      siteUrl: z.string().trim().max(300).nullable(),
      displayName: z.string().trim().max(80).nullable(),
      active: z.boolean(),
    }).parse(input),
  )
  .handler(async ({ data, context }): Promise<{ selected: number }> => {
    const organizationId = await requireAgencyAdmin(context as unknown as Ctx);
    let siteUrl: string | null;
    try {
      siteUrl = normalizeAgencySiteUrl(data.siteUrl);
    } catch (e) {
      setResponseStatus(422);
      throw e;
    }
    const { admin, site } = await loadServer();
    const { data: org } = await admin.from("organizations").select("name").eq("id", organizationId).maybeSingle();
    const out = await site.saveAgencySite(admin, {
      organizationId,
      actorId: context.userId,
      siteUrl,
      displayName: data.displayName,
      active: data.active,
      agencyName: org?.name ?? null,
    });
    return { selected: out.selected };
  });

export type PropertyAgencySite = {
  available: boolean;
  displayName: string;
  enabled: boolean;
};

const propertySchema = z.object({
  propertyId: z.string().uuid(),
  organizationId: z.string().uuid().optional(),
});

export const AGENCY_SITE_INACTIVE = "Site-ul agenției nu este activ.";

/** Bifa „Site-ul agenției” a unui anunț; apelantul a verificat deja accesul la anunț. Comun cu aplicația de telefon. */
export async function readPropertyAgencySite(organizationId: string, propertyId: string): Promise<PropertyAgencySite> {
  const { admin, site } = await loadServer();
  const row = await site.loadAgencySite(admin, organizationId);
  if (!row?.active) return { available: false, displayName: "", enabled: false };
  const { data: pub } = await admin
    .from("portal_publications")
    .select("enabled")
    .eq("organization_id", organizationId)
    .eq("property_id", propertyId)
    .eq("portal_key", AGENCY_SITE_PORTAL_KEY)
    .maybeSingle();
  return { available: true, displayName: row.display_name, enabled: pub?.enabled === true };
}

/** Scrie bifa, cu jurnalul ei; `inactive` când site-ul agenției nu este activ. */
export async function writePropertyAgencySite(input: { organizationId: string; propertyId: string; enabled: boolean; actorId: string }): Promise<{ changed: boolean } | "inactive"> {
  const { admin, site } = await loadServer();
  // IP4: anunțurile agenției demonstrative nu intră pe niciun site sau feed.
  if (input.enabled) await (await import("@/lib/review-demo.server")).assertReviewDemoAllows(input.organizationId, "publish", admin);
  const row = await site.loadAgencySite(admin, input.organizationId);
  if (!row?.active) return "inactive";
  const { data: prop } = await admin
    .from("properties").select("id").eq("id", input.propertyId).eq("organization_id", input.organizationId).is("deleted_at", null).maybeSingle();
  if (!prop) throw new Error("Proprietatea nu a fost găsită.");
  const changed = await site.setPropertyAgencySiteSelection(admin, {
    organizationId: input.organizationId, propertyId: input.propertyId, enabled: input.enabled, actorId: input.actorId,
  });
  return { changed };
}

/** Rândul din fișa anunțului: doar pentru agenția proprie, doar când site-ul e activ. */
export const getPropertyAgencySite = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => propertySchema.parse(input))
  .handler(async ({ data, context }): Promise<PropertyAgencySite> => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as Ctx, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    return readPropertyAgencySite(organizationId, data.propertyId);
  });

export const setPropertyAgencySite = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((input: unknown) => propertySchema.extend({ enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }): Promise<{ changed: boolean }> => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as Ctx, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const out = await writePropertyAgencySite({ organizationId, propertyId: data.propertyId, enabled: data.enabled, actorId: context.userId });
    if (out === "inactive") {
      setResponseStatus(409);
      throw new Error(AGENCY_SITE_INACTIVE);
    }
    return out;
  });
