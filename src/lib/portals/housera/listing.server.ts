import { hydratePropertyPortalTexts } from "@/lib/property-portal-texts.server";
/** Datele unui anunț Housera (server-only): maparea H3, pozele publice și starea salvată. */
import { CRM_URL } from "@/lib/host";
import { watermarkFingerprint, watermarkFromOrg } from "@/lib/watermark";
import { imo24ImageUrls } from "@/lib/portals/imo24/publish";
import { parsePortalOffers, type PortalOffer } from "../imobiliare/offer-links";
import type { HouseraMapResult } from "./mapper";
import { houseraEnv } from "./config";
import { houseraLinkableComplexCode, houseraLinkedComplex } from "./unit-link";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function loadHouseraMapping(organizationId: string, propertyId: string, actorId: string | null): Promise<HouseraMapResult> {
  const db = await admin();
  const { loadHouseraSchema, refreshHouseraSchema } = await import("./taxonomy.server");
  const { mapPropertyToHousera } = await import("./mapper");
  const { data: source } = await db.from("properties").select("*")
    .eq("id", propertyId).eq("organization_id", organizationId).is("deleted_at", null).maybeSingle();
  if (!source) throw new Error("Proprietatea nu a fost găsită.");
  const [p] = await hydratePropertyPortalTexts(db, organizationId, "housera", [source]);
  const cached = (await loadHouseraSchema(process.env)) ?? (await refreshHouseraSchema(process.env, actorId)).cached;
  let agentEmail: string | null = null;
  if (p.assigned_to) {
    const { data: prof } = await db.from("profiles").select("email").eq("id", p.assigned_to).maybeSingle();
    agentEmail = prof?.email ?? null;
  }
  // HS2b/HS2f: comisioanele implicite și TVA-ul agenției, la fel la previzualizare și la trimitere.
  const { data: agency } = await db.from("organizations").select("default_commission_sale, default_commission_rent, commission_vat").eq("id", organizationId).maybeSingle();
  // HC2: ansamblul unității (cod valabil în mediul activ) și legătura trimisă ultima oară, din oferta salvată.
  const env = houseraEnv(process.env);
  let complexCode: string | null = null;
  if (p.development_id) {
    const { data: publication } = await db.from("development_portal_publications").select("external_uuid, portal_env, status")
      .eq("organization_id", organizationId).eq("development_id", p.development_id).eq("portal", "housera").maybeSingle();
    complexCode = houseraLinkableComplexCode(publication, env);
  }
  const linkedComplex = houseraLinkedComplex(await loadHouseraStoredOffers(organizationId, propertyId), env);
  return mapPropertyToHousera(p as never, cached.schema, { agentEmail, agency: agency ?? null, complexCode, linkedComplex });
}

/** Aceleași URL-uri publice HTTPS ca la imo24/Vumsi, în ordinea din Fotografii. */
export async function loadHouseraPhotoUrls(organizationId: string, propertyId: string): Promise<{ urls: string[]; warnings: string[] }> {
  const db = await admin();
  const [{ data: images }, { data: org }] = await Promise.all([
    db.from("property_images").select("*").eq("organization_id", organizationId).eq("property_id", propertyId),
    db.from("organizations").select("id,logo_path,watermark_enabled,watermark_position,watermark_scale_percent,watermark_opacity_percent,watermark_margin_percent").eq("id", organizationId).maybeSingle(),
  ]);
  const pics = imo24ImageUrls((images ?? []) as never, { baseUrl: CRM_URL, watermark: watermarkFromOrg(org as never).enabled, fingerprint: watermarkFingerprint(org as never) });
  return { urls: pics.urls.filter((u) => u.startsWith("https://")), warnings: pics.warnings.map((w) => w.replace(/imo24\.ro/g, "Housera")) };
}

export async function loadHouseraStoredOffers(organizationId: string, propertyId: string): Promise<PortalOffer[]> {
  const { data } = await (await admin()).from("portal_listings").select("portal_offers")
    .eq("organization_id", organizationId).eq("property_id", propertyId).eq("portal", "housera").maybeSingle();
  return parsePortalOffers(data?.portal_offers);
}

/** HC2: numele ansamblurilor după codul lor Housera, pentru „Legat de ansamblul … pe Housera”. */
export async function loadHouseraComplexNames(db: { from: (table: string) => any }, organizationId: string, codes: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = [...new Set(codes.filter(Boolean))];
  if (!wanted.length) return out;
  const { data: rows } = await db.from("development_portal_publications").select("development_id, external_uuid")
    .eq("organization_id", organizationId).eq("portal", "housera").in("external_uuid", wanted);
  const list = (rows ?? []) as Array<{ development_id: string; external_uuid: string | null }>;
  if (!list.length) return out;
  const { data: developments } = await db.from("developments").select("id, name").eq("organization_id", organizationId).in("id", list.map((r) => r.development_id));
  const names = new Map(((developments ?? []) as Array<{ id: string; name: string | null }>).map((d) => [d.id, d.name ?? ""]));
  for (const row of list) { const name = names.get(row.development_id); if (row.external_uuid && name) out.set(row.external_uuid, name); }
  return out;
}
