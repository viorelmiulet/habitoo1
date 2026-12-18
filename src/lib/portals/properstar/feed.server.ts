import { readPortalRows } from "../paginated-read.server";
import { loadWatermarkFingerprint } from "@/lib/watermark-fingerprint.server";
import { hydratePropertyPortalTexts } from "@/lib/property-portal-texts.server";
import { readFeedImages } from "@/lib/site-feed/complete-read.server";
/**
 * Construcția feedului XML Properstar (server-only).
 *
 * Feedul expune EXCLUSIV:
 *  - ofertele agenției determinate din cheia din URL (niciodată din query);
 *  - ofertele selectate explicit pentru Properstar
 *    (`portal_publications.portal_key = 'properstar'`);
 *  - ofertele retrase sau vândute/închiriate în ultimele 7 zile, marcate
 *    `Status=Deleted`, ca Properstar să le scoată la ei; apoi dispar.
 *
 * Nicio ofertă nu este trimisă cu noduri obligatorii goale: cele incomplete
 * sunt excluse și raportate în UI („De completat pentru Properstar").
 */
import { clearProperstarCache, readProperstarCache, writeProperstarCache } from "./cache";
import { feedUrlsForRequest } from "@/lib/site-feed/config";

import {
  FEED_PUBLIC_STATUSES,
  agencyLogoFeedUrl,
  httpsUrlOrNull,
  type PropertyImageRow,
  type PropertyRow,
} from "@/lib/site-feed/mapper";
import {
  buildProperstarXml,
  mapPropertyToProperstar,
  properstarStatusFor,
  PROPERSTAR_DELETED_DAYS,
  PROPERSTAR_MAX_ADVERTS,
  type ProperstarAdvert,
  type ProperstarAgent,
  type ProperstarOffice,
  PROPERSTAR_AGENCY_POSTAL_USED,
} from "./mapper";
import { portalAgentsQuery } from "@/lib/portals/agent-contact.server";

export const PROPERSTAR_PORTAL_ID = "properstar";
export const PROPERSTAR_FEED_PATH_PREFIX = "/api/public/feed/properstar";
/** Cache scurt per agenție: Properstar citește periodic același conținut. */
export const PROPERSTAR_CACHE_MS = 5 * 60 * 1000;

export type ProperstarExcluded = {
  propertyId: string;
  reference: string | null;
  title: string | null;
  missing: string[];
};

export type ProperstarFeedBuild = {
  xml: string;
  adverts: ProperstarAdvert[];
  /** Câte oferte sunt selectate pentru Properstar. */
  selected: number;
  active: number;
  deleted: number;
  excluded: ProperstarExcluded[];
  /** Incluse în feed cu codul poștal al agenției (fișa ofertei rămâne fără cod). */
  agencyPostalUsed: ProperstarExcluded[];
  capped: boolean;
  /** Cea mai recentă modificare (ofertă sau selecție) dintre ofertele incluse; nu apare în XML. */
  lastModified: string | null;
};

function splitName(fullName: string | null | undefined): {
  firstName: string | null;
  lastName: string | null;
} {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: null, lastName: null };
  if (parts.length === 1) return { firstName: parts[0] ?? null, lastName: null };
  return { firstName: parts[0] ?? null, lastName: parts.slice(1).join(" ") };
}

/**
 * Logo-ul agenției: link public permanent (redirect), ca în celelalte indexuri —
 * nu un URL semnat temporar. Fără logo încărcat și fără adresă externă https:
 * nimic nu se trimite, iar elementul `Logo` lipsește din feed.
 */
function agencyLogoUrl(
  org: { id: string; logo_path?: string | null; logo_url?: string | null },
  baseUrl: string,
): string | null {
  const hasLogo = Boolean(org.logo_path?.trim()) || Boolean(httpsUrlOrNull(org.logo_url ?? null));
  return agencyLogoFeedUrl(org.id, hasLogo, baseUrl);
}

/**
 * Antetele răspunsului public. Nu lăsăm clientul să păstreze feedul: o ofertă
 * corectată trebuie să apară la următoarea citire, nu după cinci minute.
 * Baza de date rămâne protejată de cache-ul de pe server.
 */
export const PROPERSTAR_FEED_HEADERS: Record<string, string> = {
  "content-type": "application/xml; charset=utf-8",
  "cache-control": "no-cache, must-revalidate",
};

/** Un feed gol nu se memorează: altfel o corecție s-ar vedea abia după expirare. */
function rememberBuild(organizationId: string, now: Date, build: ProperstarFeedBuild): void {
  if (!build.adverts.length) return;
  writeProperstarCache(organizationId, now.getTime() + PROPERSTAR_CACHE_MS, build);
}

/** Lot de ID-uri per cerere: lista întreagă într-un singur filtru depășește lungimea admisă a adresei. */
export const PROPERSTAR_ID_BATCH = 200;
export const PROPERSTAR_ADVERT_ERROR = "Eroare la generarea anunțului";

type FeedDb = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

/**
 * Ofertele candidate, citite pe loturi de ID-uri și complet paginat, apoi
 * ordonate ca înainte (cele mai recent modificate întâi) și limitate la plafon + 1.
 */
async function readCandidateProperties(db: FeedDb, organizationId: string, candidateIds: string[]): Promise<PropertyRow[]> {
  const rows: PropertyRow[] = [];
  for (let i = 0; i < candidateIds.length; i += PROPERSTAR_ID_BATCH) {
    const chunk = candidateIds.slice(i, i + PROPERSTAR_ID_BATCH);
    const { data } = await readPortalRows(() => db
      .from("properties")
      .select("*")
      .eq("organization_id", organizationId)
      .in("id", chunk)
      .eq("publish_status", "published")
      .is("deleted_at", null)
      .neq("status", "draft")
      .order("updated_at", { ascending: false }));
    rows.push(...(data as PropertyRow[]));
  }
  rows.sort((a, b) => {
    const byDate = String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""));
    return byDate || String(a.id).localeCompare(String(b.id));
  });
  return rows.slice(0, PROPERSTAR_MAX_ADVERTS + 1);
}

export async function buildProperstarFeed(input: {
  organizationId: string;
  requestUrl: URL | string;
  now?: Date;
  useCache?: boolean;
}): Promise<ProperstarFeedBuild> {
  const now = input.now ?? new Date();
  if (input.useCache) {
    const hit = readProperstarCache<ProperstarFeedBuild>(input.organizationId, now.getTime());
    if (hit) return hit;
  }

  const url = typeof input.requestUrl === "string" ? new URL(input.requestUrl) : input.requestUrl;
  const { baseUrl, publicSiteUrl } = feedUrlsForRequest(url);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: publications } = await readPortalRows(() => supabaseAdmin
    .from("portal_publications")
    .select("property_id, enabled, withdrawn_at, updated_at")
    .eq("organization_id", input.organizationId)
    .eq("portal_key", PROPERSTAR_PORTAL_ID));

  const rowsByProperty = new Map<
    string,
    { enabled: boolean; withdrawnAt: string | null; updatedAt: string | null }
  >();
  for (const pub of publications ?? []) {
    rowsByProperty.set(pub.property_id, {
      enabled: pub.enabled === true,
      withdrawnAt: pub.withdrawn_at ?? null,
      updatedAt: pub.updated_at ?? null,
    });
  }

  const cutoff = now.getTime() - PROPERSTAR_DELETED_DAYS * 24 * 60 * 60 * 1000;
  const candidateIds = [...rowsByProperty.entries()]
    .filter(([, row]) => {
      if (row.enabled) return true;
      const ref = row.withdrawnAt ? new Date(row.withdrawnAt).getTime() : NaN;
      return Number.isFinite(ref) && ref >= cutoff;
    })
    .map(([id]) => id);

  const selected = [...rowsByProperty.values()].filter((r) => r.enabled).length;

  const empty: ProperstarFeedBuild = {
    xml: buildProperstarXml([]),
    adverts: [],
    selected,
    active: 0,
    deleted: 0,
    excluded: [],
    agencyPostalUsed: [],
    capped: false,
    lastModified: null,
  };
  if (!candidateIds.length) {
    rememberBuild(input.organizationId, now, empty);
    return empty;
  }

  const [propertyRows, { data: organization }] = await Promise.all([
    readCandidateProperties(supabaseAdmin, input.organizationId, candidateIds),
    supabaseAdmin
      .from("organizations")
      .select(
        "id, name, email, phone, city, postal_code, logo_url, logo_path, material_address, material_email, material_phone, material_website",
      )
      .eq("id", input.organizationId)
      .maybeSingle(),
  ]);

  const watermark = await loadWatermarkFingerprint(supabaseAdmin, input.organizationId);
  const allRows = propertyRows;
  const capped = allRows.length > PROPERSTAR_MAX_ADVERTS;
  const rows = await hydratePropertyPortalTexts(supabaseAdmin, input.organizationId, PROPERSTAR_PORTAL_ID, allRows.slice(0, PROPERSTAR_MAX_ADVERTS));

  const office: ProperstarOffice = {
    officeId: organization?.id ?? input.organizationId,
    officeName: organization?.name ?? null,
    email: organization?.material_email ?? organization?.email ?? null,
    phone: organization?.material_phone ?? organization?.phone ?? null,
    website: organization?.material_website ?? null,
    address: organization?.material_address ?? null,
    postalCode: organization?.postal_code ?? null,
    city: organization?.city ?? null,
    logo: organization ? agencyLogoUrl(organization, baseUrl) : null,
  };

  const ids = rows.map((r) => r.id);
  const agentIds = [
    ...new Set(rows.map((r) => r.assigned_to).filter((v): v is string => Boolean(v))),
  ];
  const [images, agents] = await Promise.all([
    ids.length
      ? readFeedImages<PropertyImageRow>(supabaseAdmin, input.organizationId, ids)
      : Promise.resolve({ data: [] as PropertyImageRow[] }),
    agentIds.length
      ? portalAgentsQuery(supabaseAdmin, PROPERSTAR_PORTAL_ID, supabaseAdmin
          .from("profiles")
          .select("id, full_name, email, phone, avatar_url")
          .in("id", agentIds))
      : Promise.resolve({
          data: [] as {
            id: string;
            full_name: string;
            email: string | null;
            phone: string | null;
            avatar_url: string | null;
          }[],
        }),
  ]);

  const { readPortalDescriptionDrafts, portalDescriptionFromDraft } = await import("@/lib/ai/agents/marketing/portal-description.server");
  const drafts = await readPortalDescriptionDrafts(supabaseAdmin, input.organizationId, ids, PROPERSTAR_PORTAL_ID, PROPERSTAR_ID_BATCH);

  const imagesByProperty = new Map<string, PropertyImageRow[]>();
  for (const img of (images.data ?? []) as PropertyImageRow[]) {
    const list = imagesByProperty.get(img.property_id) ?? [];
    list.push(img);
    imagesByProperty.set(img.property_id, list);
  }
  const agentById = new Map((agents.data ?? []).map((a) => [a.id, a]));

  const adverts: ProperstarAdvert[] = [];
  const excluded: ProperstarExcluded[] = [];
  const agencyPostalUsed: ProperstarExcluded[] = [];
  const seen = new Set<string>();
  let lastModifiedMs = 0;
  let active = 0;
  let deleted = 0;

  for (const row of rows) {
    // O ofertă care nu poate fi generată iese singură din feed; restul agenției rămâne.
    try {
      const publication = rowsByProperty.get(row.id);
      if (!publication) continue;
      const publishable = FEED_PUBLIC_STATUSES.includes(row.status as never);
      const withdrawn = !publication.enabled || !publishable;
      // Pentru vândut/închiriat nu există istoric de status în date: folosim
      // momentul ultimei modificări a ofertei ca dată de referință.
      const referenceDate = !publication.enabled
        ? (publication.withdrawnAt ?? publication.updatedAt)
        : row.updated_at;
      const status = properstarStatusFor({ withdrawn, referenceDate, now });
      if (status === "omit") continue;

      const agentRow = row.assigned_to ? agentById.get(row.assigned_to) : null;
      const names = splitName(agentRow?.full_name);
      const agent: ProperstarAgent | null = agentRow
        ? {
            agentId: agentRow.id,
            fullName: agentRow.full_name?.trim() || null,
            firstName: names.firstName,
            lastName: names.lastName,
            email: agentRow.email ?? null,
            mobilePhone: agentRow.phone ?? null,
            // Niciodată telefonul agenției: egal cu mobilul agentului sau gol.
            landPhone: agentRow.phone ?? null,
            photo: agentRow.avatar_url ?? null,
          }
        : null;

      const englishDescription = portalDescriptionFromDraft(drafts.get(row.id) ?? null, row, PROPERSTAR_PORTAL_ID);
      const result = mapPropertyToProperstar(row, {
        baseUrl,
        publicSiteUrl,
        watermark,
        images: imagesByProperty.get(row.id) ?? [],
        office,
        agent,
        status,
      });
      if (result.ok && englishDescription) result.advert.englishDescription = englishDescription;
      if (!result.ok) {
        // Raportăm doar ofertele active: cele retrase oricum ies din feed.
        if (status === "Active") {
          excluded.push({
            propertyId: row.id,
            reference: row.reference ?? null,
            title: row.title ?? null,
            missing: result.missing,
          });
        }
        continue;
      }
      if (seen.has(result.advert.advertId)) {
        if (status === "Active") {
          excluded.push({
            propertyId: row.id,
            reference: row.reference ?? null,
            title: row.title ?? null,
            missing: [`Identificatorul „${result.advert.advertId}” este duplicat în feed`],
          });
        }
        continue;
      }
      seen.add(result.advert.advertId);
      adverts.push(result.advert);
      if (result.agencyPostalCodeUsed && status === "Active") {
        agencyPostalUsed.push({
          propertyId: row.id,
          reference: row.reference ?? null,
          title: row.title ?? null,
          missing: [PROPERSTAR_AGENCY_POSTAL_USED],
        });
      }
      for (const stamp of [row.updated_at, publication.updatedAt]) {
        const t = stamp ? new Date(stamp).getTime() : NaN;
        if (Number.isFinite(t) && t > lastModifiedMs) lastModifiedMs = t;
      }
      if (status === "Active") active += 1;
      else deleted += 1;
    } catch (error) {
      console.error("[properstar-feed] advert failed", { organizationId: input.organizationId, propertyId: row.id, error });
      excluded.push({
        propertyId: row.id,
        reference: row.reference ?? null,
        title: row.title ?? null,
        missing: [PROPERSTAR_ADVERT_ERROR],
      });
    }
  }

  const build: ProperstarFeedBuild = {
    xml: buildProperstarXml(adverts),
    adverts,
    selected,
    active,
    deleted,
    excluded,
    agencyPostalUsed,
    capped,
    lastModified: lastModifiedMs > 0 ? new Date(lastModifiedMs).toISOString() : null,
  };
  rememberBuild(input.organizationId, now, build);
  return build;
}

export { clearProperstarCache };
