import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { assertPortalPropertyAccess, resolvePublishingOrg, type AuthContext } from "@/lib/portals.functions";
import { DESCRIPTION_KEYS, type DescriptionValue } from "@/lib/ai/description/schema";
import type { PropertyPortalText } from "@/lib/property-portal-texts";

const identity = z.object({ organizationId: z.string().uuid().optional(), propertyId: z.string().uuid() });
const textSchema = z.object({ portalKey: z.string().trim().min(1).max(60), title: z.string().max(500), description: z.string().max(20000), enabled: z.boolean() });
export type PropertyPortalTextsView = {
  general: { title: string; description: string };
  fields: Record<string, DescriptionValue>;
  locationPrecise: boolean;
  development: Record<string, DescriptionValue> | null;
  texts: PropertyPortalText[];
};

export const getPropertyPortalTexts = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((raw: unknown) => identity.parse(raw))
  .handler(async ({ data, context }): Promise<PropertyPortalTextsView> => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const [{ data: property, error }, { data: rows, error: textsError }] = await Promise.all([
      context.supabase.from("properties").select("*").eq("id", data.propertyId).is("deleted_at", null).maybeSingle(),
      context.supabase.from("property_portal_texts").select("portal_key,title,description,enabled").eq("property_id", data.propertyId),
    ]);
    if (error || !property) throw new Error("Anunțul nu a putut fi încărcat.");
    if (textsError) throw new Error("Textele pe portaluri nu au putut fi încărcate.");
    const fields: Record<string, DescriptionValue> = {};
    for (const key of [...DESCRIPTION_KEYS, "sale_currency", "rent_currency"]) {
      const value = (property as Record<string, unknown>)[key];
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || Array.isArray(value) && value.every(v => typeof v === "string")) fields[key] = value as DescriptionValue;
    }
    let development: Record<string, DescriptionValue> | null = null;
    if (property.development_id) {
      const { data: row, error: developmentError } = await context.supabase.from("developments")
        .select("name,description,amenities,estate_type,construction_stage,city,district")
        .eq("id", property.development_id).is("deleted_at", null).maybeSingle();
      if (developmentError) throw new Error("Informațiile ansamblului nu au putut fi încărcate.");
      if (row) development = Object.fromEntries(Object.entries(row).filter((entry): entry is [string, string | string[]] => {
        const value = entry[1];
        return typeof value === "string" || Array.isArray(value) && value.every(v => typeof v === "string");
      }));
    }
    return {
      general: { title: property.title, description: property.description ?? "" }, fields,
      locationPrecise: property.location_precise === true, development,
      texts: (rows ?? []).map(row => ({ portalKey: row.portal_key, title: row.title ?? "", description: row.description ?? "", enabled: row.enabled })),
    };
  });

export const savePropertyPortalTexts = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((raw: unknown) => identity.extend({ texts: z.array(textSchema).max(50) }).parse(raw))
  .handler(async ({ data, context }): Promise<{ ok: true; queued: string[] }> => {
    const { organizationId, agentOnly } = await resolvePublishingOrg(context as unknown as AuthContext, data.organizationId);
    await assertPortalPropertyAccess({ organizationId, propertyId: data.propertyId, agentOnly, userId: context.userId });
    const { data: queued, error } = await context.supabase.rpc("save_property_portal_texts", { _property: data.propertyId, _texts: data.texts.map(text => ({ portal_key: text.portalKey, title: text.title, description: text.description, enabled: text.enabled })) });
    if (error) throw new Error(error.message || "Textele pe portaluri nu au putut fi salvate.");
    return { ok: true, queued: queued ?? [] };
  });
