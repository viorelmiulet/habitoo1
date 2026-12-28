/**
 * LD1 — cui îi aparține un mesaj Storia venit pe contul de dezvoltator: unei unități
 * (`storia_development_units`) sau paginii ansamblului (`development_portal_publications`).
 * Doar citiri. Starea publicării nu contează: o unitate retrasă sau expirată rămâne recunoscută.
 */
import { storiaAdSlugFromUrl } from "./adverts.server";

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];

export type StoriaMessageTarget = {
  organizationId: string;
  /** null = mesaj pe pagina ansamblului: lead fără proprietate. */
  propertyId: string | null;
  assignedTo: string | null;
  propertyTitle: string;
  externalId: string | null;
  development?: { id: string; name: string };
};

type UnitRow = { property_id: string; organization_id: string; external_uuid: string | null; public_url: string | null };

/** Proprietatea unității, numai dacă există, nu este ștearsă și ține de aceeași agenție ca unitatea. */
async function unitTarget(admin: Admin, unit: UnitRow): Promise<StoriaMessageTarget | null> {
  const { data } = await admin
    .from("properties")
    .select("id, organization_id, assigned_to, title")
    .eq("id", unit.property_id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!data || data.organization_id !== unit.organization_id) return null;
  return {
    organizationId: data.organization_id,
    propertyId: data.id,
    // LD2: apartamentul ajunge la agentul lui; fără agent activ, la administratorul agenției.
    assignedTo: await unitRecipient(admin, data.organization_id, data.assigned_to),
    propertyTitle: data.title,
    externalId: unit.external_uuid,
  };
}

/** Agentul unității dacă este activ în agenție; altfel administratorul agenției. */
async function unitRecipient(admin: Admin, organizationId: string, assignedTo: string | null): Promise<string | null> {
  if (assignedTo) {
    const { data } = await admin
      .from("profiles")
      .select("id, is_active, organization_id")
      .eq("id", assignedTo)
      .maybeSingle();
    if (data && data.is_active !== false && data.organization_id === organizationId) return data.id;
  }
  return agencyAdmin(admin, organizationId);
}

/** Un administrator activ al agenției, ales mereu la fel (primul după identificator). */
async function agencyAdmin(admin: Admin, organizationId: string): Promise<string | null> {
  const { data: roles } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("organization_id", organizationId)
    .eq("role", "agency_admin");
  const admins = Array.from(new Set((roles ?? []).map((r) => r.user_id))).sort();
  if (!admins.length) return null;
  const { data: active } = await admin.from("profiles").select("id, is_active").in("id", admins);
  const ok = new Set((active ?? []).filter((p) => p.is_active !== false).map((p) => p.id));
  return admins.find((id) => ok.has(id)) ?? null;
}

export async function matchStoriaDevelopmentTarget(
  admin: Admin,
  shape: { advertUuid: string | null; adSlug: string | null },
): Promise<StoriaMessageTarget | null> {
  // 1. Unitatea, după uuid-ul exact.
  if (shape.advertUuid) {
    const { data: units } = await admin
      .from("storia_development_units")
      .select("property_id, organization_id, external_uuid, public_url")
      .ilike("external_uuid", shape.advertUuid)
      .limit(5);
    const exact = (units ?? []).filter((u) => u.external_uuid?.toLowerCase() === shape.advertUuid);
    if (exact.length) {
      // Unitatea este cunoscută: dacă proprietatea ei lipsește, nu ghicim alt destinatar.
      for (const unit of exact) {
        const target = await unitTarget(admin, unit);
        if (target) return target;
      }
      return null;
    }
  }

  // 2. Unitatea, după linkul public.
  if (shape.adSlug) {
    const { data: units } = await admin
      .from("storia_development_units")
      .select("property_id, organization_id, external_uuid, public_url")
      .ilike("public_url", `%ID${shape.adSlug}%`)
      .limit(5);
    const exact = (units ?? []).filter((u) => storiaAdSlugFromUrl(u.public_url) === shape.adSlug);
    if (exact.length) {
      for (const unit of exact) {
        const target = await unitTarget(admin, unit);
        if (target) return target;
      }
      return null;
    }
  }

  // 3. Pagina ansamblului.
  if (shape.advertUuid) {
    const { data: pages } = await admin
      .from("development_portal_publications")
      .select("development_id, organization_id, external_uuid")
      .eq("portal", "storia")
      .ilike("external_uuid", shape.advertUuid)
      .limit(5);
    for (const page of pages ?? []) {
      if (page.external_uuid?.toLowerCase() !== shape.advertUuid) continue;
      const { data: dev } = await admin
        .from("developments")
        .select("id, organization_id, name")
        .eq("id", page.development_id)
        .is("deleted_at", null)
        .maybeSingle();
      if (!dev || dev.organization_id !== page.organization_id) continue;
      return {
        organizationId: dev.organization_id,
        propertyId: null,
        // LD2: pagina ansamblului merge direct la administratorul agenției, nu la agentul ansamblului.
        assignedTo: await agencyAdmin(admin, dev.organization_id),
        propertyTitle: `ansamblul ${dev.name}`,
        externalId: page.external_uuid,
        development: { id: dev.id, name: dev.name },
      };
    }
  }
  return null;
}
