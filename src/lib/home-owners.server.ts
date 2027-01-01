// AC3 — citirea cardului „Proprietari noi în zona ta”, cu drepturile utilizatorului conectat.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ORG_BLOCKED_CODE } from "@/lib/org-access";
import { geographyKey } from "./private-listing-geography";
import type { OwnerPlaceChoice } from "./owner-places";
import {
  HOME_OWNERS_ERROR, HOME_OWNERS_ROWS, agencyCityKeys, agencyZone, normalizeOwnerZone, toHomeOwnerItem,
  type HomeOwnerRow, type HomeOwnersResult, type HomeOwnersZone,
} from "./home-owners";

type Db = SupabaseClient<Database>;
const fail = () => new Error(`${HOME_OWNERS_ERROR} Reîncearcă.`);

/** Localitatea agenției, numai dacă există anunțuri de la particulari cu acea localitate; altfel zona trebuie aleasă. */
export async function loadAgencyZone(db: Db, userId: string): Promise<HomeOwnersZone | null> {
  const { data: profile, error: profileError } = await db.from("profiles").select("organization_id").eq("id", userId).maybeSingle();
  if (profileError) throw fail();
  if (!profile?.organization_id) return null;
  const { data: org, error: orgError } = await db.from("organizations").select("city, county").eq("id", profile.organization_id).maybeSingle();
  if (orgError) throw fail();
  const countyKey = geographyKey(org?.county);
  for (const cityKey of agencyCityKeys(org?.city)) {
    for (const county of countyKey ? [countyKey, ""] : [""]) {
      let query = db.from("listings").select("city").eq("is_owner", true).eq("city_key", cityKey);
      if (county) query = query.eq("county_key", county);
      const { data, error } = await query.limit(1);
      if (error) throw fail();
      const city = data?.[0]?.city;
      if (data?.length) return agencyZone(city?.trim() || (org?.city ?? "").trim(), cityKey, county);
    }
  }
  return null;
}

export async function loadHomeOwners(db: Db, userId: string, chosen: readonly OwnerPlaceChoice[] | undefined): Promise<HomeOwnersResult> {
  let places = normalizeOwnerZone(chosen);
  let zone: HomeOwnersZone | null = null;
  if (!places.length) {
    zone = await loadAgencyZone(db, userId);
    if (!zone) return { allowed: true, needsZone: true };
    places = zone.places;
  }
  const { data, error } = await db
    .rpc("home_new_owner_listings", { _places: JSON.parse(JSON.stringify(places)), _limit: HOME_OWNERS_ROWS })
    .abortSignal(AbortSignal.timeout(9_000));
  if (error) throw fail();
  const body = (data ?? {}) as { count24?: unknown; items?: unknown };
  const rows = Array.isArray(body.items) ? (body.items as HomeOwnerRow[]) : [];
  return { allowed: true, needsZone: false, zone, count24: Math.max(0, Number(body.count24) || 0), items: rows.slice(0, HOME_OWNERS_ROWS).map(toHomeOwnerItem) };
}

/** Drepturile modulului „Anunțuri particulari”: cine este oprit acolo nu primește nicio dată aici. */
export async function loadHomeOwnersForUser(
  db: Db,
  userId: string,
  chosen: readonly OwnerPlaceChoice[] | undefined,
  assertActive?: (userId: string) => Promise<void>,
): Promise<HomeOwnersResult> {
  try {
    await (assertActive ?? (await import("@/lib/org-access.server")).assertOrgActive)(userId);
  } catch (error) {
    if ((error as { code?: string } | null)?.code === ORG_BLOCKED_CODE) return { allowed: false };
    throw fail();
  }
  return loadHomeOwners(db, userId, chosen);
}
