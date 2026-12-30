/**
 * TA1 — baza de probă pentru „Top acțiuni” la o agenție mare: un PostgreSQL local, temporar, cu aceleași funcții și
 * politici de acces ca tabelele reale (copiate din baza de date), cu indexurile de dinainte de TA1 și cu date inventate:
 * 2.100 de anunțuri active, 25.000 de poze, 16.000 de publicări, 300 de lead-uri și 40.000 de oferte de la particulari.
 * Nimic de aici nu atinge o bază de date reală. `ta1Client` este un PostgREST minim: fiecare cerere rulează ca rolul
 * `authenticated` (sau `service_role`), cu utilizatorul din token, cu limita de 8 secunde a rolului, și este numărată.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type postgres from "postgres";

export const TA1_NOW = "2026-12-30T10:00:00Z";
const id = (kind: number, n: number) => `00000000-0000-4000-${kind.toString(16).padStart(4, "0")}-${String(n).padStart(12, "0")}`;
export const ORG_A = id(1, 1);
export const ORG_B = id(1, 2);
export const ADMIN_A = id(2, 1);
export const agentA = (n: number) => id(2, n + 1);
export const ADMIN_B = id(2, 101);
export const AGENT_B = id(2, 102);
export const propertyA = (n: number) => id(3, n);
export const SIZES = { active: 2100, inactive: 150, images: 25000, publications: 16000, leads: 300, market: 40000 } as const;

/** PostgreSQL 17 dacă există (versiunea bazei reale), altfel orice instalare găsită. */
export function ta1PgBin(): string | null {
  const fromEnv = process.env["TA1_PG_BIN"];
  if (fromEnv && existsSync(join(fromEnv, "initdb"))) return fromEnv;
  const found: string[] = [];
  try {
    for (const name of readdirSync("/nix/store")) {
      if (!/-postgresql-\d+(\.\d+)*$/.test(name)) continue;
      const bin = join("/nix/store", name, "bin");
      if (existsSync(join(bin, "initdb")) && existsSync(join(bin, "pg_ctl"))) found.push(bin);
    }
  } catch { /* fără /nix/store */ }
  if (existsSync("/usr/bin/initdb") && existsSync("/usr/bin/pg_ctl")) found.push("/usr/bin");
  return found.find((bin) => /postgresql-17\./.test(bin)) ?? found[0] ?? null;
}

/** Migrările TA1, TA2 și TA4, în ordine; una încă neaplicată se citește din `supabase/`. */
export function ta1MigrationSql(): string {
  const applied = readdirSync("drizzle/migrations").filter((name) => /^\d+_ta[124]_.*\.sql$/.test(name)).sort().map((name) => `drizzle/migrations/${name}`);
  const waiting = readdirSync("supabase").filter((name) => /^ta[14]_.*\.sql$/.test(name)).sort().map((name) => `supabase/${name}`);
  return [...applied, ...waiting].map((file) => readFileSync(file, "utf8").replaceAll("--> statement-breakpoint", "")).join("\n");
}

/** Tabelele, funcțiile, politicile și indexurile existente înainte de TA1 (definițiile sunt cele citite din baza reală). */
export const TA1_SCHEMA = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
ALTER ROLE authenticated SET statement_timeout = '8s';
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, service_role, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('superadmin','agency_admin','agent');
CREATE TABLE public.organizations(id uuid PRIMARY KEY, status text NOT NULL DEFAULT 'active', archived_at timestamptz);
CREATE TABLE public.profiles(id uuid PRIMARY KEY, organization_id uuid, full_name text NOT NULL, is_active boolean NOT NULL DEFAULT true);
CREATE TABLE public.user_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, organization_id uuid, role public.app_role NOT NULL, UNIQUE(user_id, role));
CREATE FUNCTION public.current_org() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p.organization_id FROM public.profiles p JOIN public.organizations o ON o.id = p.organization_id
  WHERE p.id = auth.uid() AND o.status NOT IN ('suspended','cancelled','pending_approval') AND o.archived_at IS NULL; $$;
CREATE FUNCTION public.is_superadmin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'superadmin'); $$;
CREATE FUNCTION public.is_org_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()
    AND (role = 'superadmin' OR (role = 'agency_admin' AND organization_id = public.current_org()))); $$;

CREATE TABLE public.properties(id uuid PRIMARY KEY, organization_id uuid NOT NULL, title text, description text, property_type text, transaction_kind text,
  status text NOT NULL DEFAULT 'active', price numeric, currency text, surface numeric, usable_surface numeric, built_surface numeric, land_surface numeric,
  rooms integer, bathrooms integer, floor integer, floor_label text, building_floors integer, build_year integer, layout text, furnishing text, heating text,
  parking text, balcony boolean, balconies integer, garages integer, parking_spaces integer, features text[] NOT NULL DEFAULT '{}', heating_systems text[] NOT NULL DEFAULT '{}',
  kitchen_features text[] NOT NULL DEFAULT '{}', building_amenities text[] NOT NULL DEFAULT '{}', city text, county text, district text, lat double precision, lng double precision,
  location_precise boolean, owner_contact_id uuid, assigned_to uuid, internal_notes text, deleted_at timestamptz, archived_at timestamptz,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL, publish_status text, for_sale boolean, for_rent boolean, sale_price numeric, rent_price numeric);
CREATE INDEX idx_properties_org ON public.properties(organization_id);
CREATE INDEX idx_properties_status ON public.properties(organization_id, status);
CREATE INDEX properties_org_status_idx ON public.properties(organization_id, status, created_at DESC);
CREATE INDEX properties_archived_at_idx ON public.properties(organization_id, archived_at);
CREATE TABLE public.private_listing_imports(property_id uuid, organization_id uuid, imported_by uuid);
CREATE TABLE public.property_images(id uuid PRIMARY KEY, organization_id uuid NOT NULL, property_id uuid NOT NULL, url text NOT NULL, position integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false, is_confidential boolean NOT NULL DEFAULT false, include_in_publish boolean NOT NULL DEFAULT true, alt text,
  storage_path text, source_url text, is_floor_plan boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX property_images_property_position_idx ON public.property_images(property_id, position);
CREATE INDEX property_images_storage_path_idx ON public.property_images(storage_path) WHERE storage_path IS NOT NULL;
CREATE TABLE public.portal_listings(id uuid PRIMARY KEY, organization_id uuid NOT NULL, portal text NOT NULL, property_id uuid NOT NULL, external_id text, status text NOT NULL DEFAULT 'pending',
  published_at timestamptz, last_error text, public_url text, portal_offers jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id, portal, property_id));
CREATE INDEX portal_listings_property_idx ON public.portal_listings(organization_id, property_id);
CREATE TABLE public.leads(id uuid PRIMARY KEY, organization_id uuid NOT NULL, contact_id uuid, property_id uuid, request_id uuid, name text NOT NULL, phone text, source text,
  stage text NOT NULL, assigned_to uuid, last_interaction_at timestamptz, next_followup_at timestamptz, notes text, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid, deleted_at timestamptz);
CREATE INDEX idx_leads_org ON public.leads(organization_id, stage);
CREATE INDEX leads_org_stage_idx ON public.leads(organization_id, stage, created_at DESC);
CREATE TABLE public.lead_events(id uuid PRIMARY KEY, organization_id uuid NOT NULL, lead_id uuid NOT NULL, to_stage text NOT NULL, note text, actor_id uuid, created_at timestamptz NOT NULL);
CREATE INDEX lead_events_lead_idx ON public.lead_events(lead_id, created_at DESC);
CREATE TABLE public.requests(id uuid PRIMARY KEY, organization_id uuid NOT NULL, contact_id uuid, title text NOT NULL, status text NOT NULL, source text, assigned_to uuid, created_at timestamptz NOT NULL, created_by uuid);
CREATE INDEX idx_requests_org ON public.requests(organization_id);
CREATE TABLE public.activities(id uuid PRIMARY KEY, organization_id uuid NOT NULL, kind text NOT NULL, title text NOT NULL, starts_at timestamptz NOT NULL, done boolean NOT NULL DEFAULT false,
  contact_id uuid, property_id uuid, lead_id uuid, request_id uuid, assigned_to uuid, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL, created_by uuid, status text NOT NULL DEFAULT 'planned');
CREATE INDEX activities_org_start_idx ON public.activities(organization_id, starts_at);
CREATE TABLE public.active_match_alerts(id uuid PRIMARY KEY, organization_id uuid NOT NULL, request_id uuid NOT NULL, property_id uuid NOT NULL, agent_id uuid, score integer NOT NULL, status text NOT NULL, sent_at timestamptz, created_at timestamptz NOT NULL);
CREATE INDEX active_match_alerts_agent_idx ON public.active_match_alerts(organization_id, agent_id, created_at DESC);
CREATE TABLE public.contracts(id uuid PRIMARY KEY, organization_id uuid NOT NULL, kind text NOT NULL, title text NOT NULL, status text NOT NULL, duration_days integer, sent_at timestamptz, signed_at timestamptz,
  created_by uuid, assigned_to uuid, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX contracts_org_idx ON public.contracts(organization_id, created_at DESC);
CREATE TABLE public.collaboration_proposals(id uuid PRIMARY KEY, property_id uuid NOT NULL, owner_organization_id uuid NOT NULL, requester_organization_id uuid NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL);
CREATE INDEX collaboration_proposals_owner_idx ON public.collaboration_proposals(owner_organization_id, created_at DESC);
CREATE TABLE public.listings(id uuid PRIMARY KEY, source text, external_id text, title text, price numeric, currency text, rooms integer, surface numeric, property_type text, transaction_type text,
  is_owner boolean, description text, url text, city text, zone text, first_seen_at timestamptz, raw_data jsonb, UNIQUE(source, external_id));
CREATE INDEX listings_is_owner_idx ON public.listings(is_owner);
CREATE INDEX listings_city_idx ON public.listings(lower(city));
CREATE INDEX listings_price_idx ON public.listings(price);
CREATE INDEX listings_rooms_idx ON public.listings(rooms);
CREATE TABLE public.lead_ai_insights(id uuid PRIMARY KEY, organization_id uuid NOT NULL, lead_id uuid NOT NULL, status text NOT NULL, score integer, score_reason text, updated_at timestamptz NOT NULL);
CREATE INDEX lead_ai_insights_lead_idx ON public.lead_ai_insights(lead_id);
CREATE TABLE public.acp_analyses(id uuid PRIMARY KEY, organization_id uuid NOT NULL, property_id uuid, status text NOT NULL, created_by uuid, created_at timestamptz NOT NULL);
CREATE INDEX acp_analyses_property_idx ON public.acp_analyses(property_id);
CREATE TABLE public.acp_comparables(id uuid PRIMARY KEY, analysis_id uuid NOT NULL, source_property_id uuid, source_name text, source_type text, snapshot jsonb, is_selected boolean NOT NULL DEFAULT true, is_outlier boolean NOT NULL DEFAULT false);
CREATE INDEX acp_comparables_analysis_idx ON public.acp_comparables(analysis_id);
CREATE TABLE public.home_action_preferences(user_id uuid NOT NULL, organization_id uuid NOT NULL, action_key text NOT NULL, ignored boolean NOT NULL DEFAULT false, snoozed_until timestamptz, PRIMARY KEY(user_id, action_key));
CREATE TABLE public.daily_briefs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, organization_id uuid NOT NULL, brief_date date NOT NULL, data jsonb NOT NULL DEFAULT '{}',
  ai_sentence text, ai_attempted boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id, brief_date));

CREATE FUNCTION public.can_access_contract(_contract_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT EXISTS(SELECT 1 FROM public.contracts c WHERE c.id=_contract_id AND c.deleted_at IS NULL AND (public.is_superadmin() OR (c.organization_id=public.current_org() AND (public.is_org_admin() OR c.created_by=auth.uid() OR c.assigned_to=auth.uid())))); $$;
CREATE FUNCTION public.can_access_acp_analysis(_analysis_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.acp_analyses a WHERE a.id = _analysis_id AND (public.is_superadmin() OR (a.organization_id = public.current_org() AND (a.created_by = auth.uid() OR public.is_org_admin())))) $$;

GRANT USAGE ON SCHEMA public TO authenticated, service_role, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
DO $$ DECLARE t text; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t); END LOOP; END $$;
CREATE POLICY organizations_sel ON public.organizations FOR SELECT TO authenticated USING (id = current_org() OR is_superadmin());
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated USING (is_superadmin() OR (id = auth.uid()) OR (organization_id = current_org()));
CREATE POLICY user_roles_sel ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY properties_sel ON public.properties FOR SELECT TO public USING (is_superadmin() OR ((deleted_at IS NULL) AND (organization_id = current_org()) AND (is_org_admin() OR (assigned_to = auth.uid()))));
CREATE POLICY imported_properties_agency_read ON public.properties FOR SELECT TO authenticated USING ((deleted_at IS NULL) AND (organization_id = current_org()) AND (EXISTS (SELECT 1 FROM private_listing_imports i WHERE ((i.property_id = properties.id) AND (i.organization_id = current_org())))) AND (is_org_admin() OR (assigned_to = auth.uid()) OR (EXISTS (SELECT 1 FROM private_listing_imports i2 WHERE ((i2.property_id = properties.id) AND (i2.imported_by = auth.uid()))))));
CREATE POLICY private_listing_imports_sel ON public.private_listing_imports FOR SELECT TO authenticated USING (organization_id = current_org());
CREATE POLICY images_sel ON public.property_images FOR SELECT TO authenticated USING (is_superadmin() OR ((organization_id = current_org()) AND (EXISTS (SELECT 1 FROM properties p WHERE (p.id = property_images.property_id)))));
CREATE POLICY portal_listings_select ON public.portal_listings FOR SELECT TO authenticated USING ((organization_id = current_org()) OR is_superadmin());
CREATE POLICY leads_sel ON public.leads FOR SELECT TO public USING (is_superadmin() OR ((deleted_at IS NULL) AND (organization_id = current_org()) AND (is_org_admin() OR (assigned_to = auth.uid()) OR ((assigned_to IS NULL) AND (created_by = auth.uid())))));
CREATE POLICY lead_events_sel ON public.lead_events FOR SELECT TO authenticated USING (is_superadmin() OR ((organization_id = current_org()) AND (EXISTS (SELECT 1 FROM leads l WHERE (l.id = lead_events.lead_id)))));
CREATE POLICY requests_sel ON public.requests FOR SELECT TO authenticated USING (is_superadmin() OR ((organization_id = current_org()) AND (is_org_admin() OR (assigned_to = auth.uid()) OR ((assigned_to IS NULL) AND (created_by = auth.uid())))));
CREATE POLICY activities_sel ON public.activities FOR SELECT TO authenticated USING (is_superadmin() OR ((organization_id = current_org()) AND (is_org_admin() OR (assigned_to = auth.uid()) OR ((assigned_to IS NULL) AND (created_by = auth.uid())))));
CREATE POLICY active_match_alerts_select ON public.active_match_alerts FOR SELECT TO authenticated USING ((organization_id = current_org()) AND ((agent_id = auth.uid()) OR is_org_admin()));
CREATE POLICY contracts_select ON public.contracts FOR SELECT TO authenticated USING (can_access_contract(id));
CREATE POLICY collab_proposals_select_involved ON public.collaboration_proposals FOR SELECT TO authenticated USING (is_superadmin() OR (owner_organization_id = current_org()) OR (requester_organization_id = current_org()));
CREATE POLICY listings_read ON public.listings FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY lead_ai_insights_select ON public.lead_ai_insights FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM leads l WHERE (l.id = lead_ai_insights.lead_id)));
CREATE POLICY acp_analyses_select ON public.acp_analyses FOR SELECT TO authenticated USING (is_superadmin() OR ((organization_id = current_org()) AND ((created_by = auth.uid()) OR is_org_admin())));
CREATE POLICY acp_comparables_select ON public.acp_comparables FOR SELECT TO authenticated USING (can_access_acp_analysis(analysis_id));
CREATE POLICY own_home_actions ON public.home_action_preferences FOR ALL TO authenticated USING ((user_id = auth.uid()) AND (organization_id = current_org())) WITH CHECK ((user_id = auth.uid()) AND (organization_id = current_org()));
CREATE POLICY daily_briefs_own ON public.daily_briefs FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
`;

/** Datele inventate: agenția mare A (un administrator, 12 agenți) și agenția mică B, pentru izolare. Totul determinist. */
export const TA1_SEED = `
CREATE FUNCTION public.ta1_id(kind integer, n bigint) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-' || lpad(to_hex(kind), 4, '0') || '-' || lpad(n::text, 12, '0'))::uuid $$;
INSERT INTO public.organizations(id) VALUES ('${ORG_A}'), ('${ORG_B}');
INSERT INTO public.profiles(id, organization_id, full_name) SELECT ta1_id(2, n), '${ORG_A}', CASE WHEN n = 1 THEN 'Administrator inventat' ELSE 'Agent inventat ' || (n - 1) END FROM generate_series(1, 13) n;
INSERT INTO public.profiles(id, organization_id, full_name) VALUES ('${ADMIN_B}', '${ORG_B}', 'Administrator B'), ('${AGENT_B}', '${ORG_B}', 'Agent B');
INSERT INTO public.user_roles(user_id, organization_id, role) VALUES ('${ADMIN_A}', '${ORG_A}', 'agency_admin'), ('${ADMIN_B}', '${ORG_B}', 'agency_admin');
INSERT INTO public.user_roles(user_id, organization_id, role) SELECT ta1_id(2, n), '${ORG_A}', 'agent' FROM generate_series(2, 13) n;
INSERT INTO public.user_roles(user_id, organization_id, role) VALUES ('${AGENT_B}', '${ORG_B}', 'agent');

-- Anunțuri: 1..2100 active, 2101..2250 vândute, arhivate sau șterse. Un sfert au prețul cu 25% peste piață.
INSERT INTO public.properties(id, organization_id, title, description, property_type, transaction_kind, status, price, currency, surface, usable_surface, built_surface, rooms, bathrooms, floor, building_floors,
  build_year, city, county, district, lat, lng, location_precise, owner_contact_id, assigned_to, internal_notes, deleted_at, archived_at, created_at, updated_at, publish_status, for_sale, for_rent, sale_price, features)
SELECT ta1_id(3, n), '${ORG_A}',
  CASE WHEN n % 41 = 0 THEN 'Scurt' ELSE 'Apartament inventat cu ' || (1 + n % 4) || ' camere, numărul ' || n END,
  repeat('Descriere inventată a apartamentului, cu finisaje bune și vedere liberă. ', 6 + n % 9),
  'apartment', 'sale', CASE WHEN n <= 2100 THEN 'active' WHEN n % 3 = 0 THEN 'sold' ELSE 'active' END,
  (40 + n % 60) * 2000 * CASE WHEN n % 4 = 0 THEN 1.25 ELSE 1 END, 'EUR', 40 + n % 60, CASE WHEN n % 53 = 0 THEN NULL ELSE 40 + n % 60 END, 45 + n % 60,
  CASE WHEN n % 47 = 0 THEN NULL ELSE 1 + n % 4 END, 1, n % 9, 10, 1980 + n % 40,
  (ARRAY['București','București','București','București','București','București','Cluj-Napoca','Cluj-Napoca','Iași','Brașov'])[1 + n % 10], 'Județ inventat', 'Zona ' || (n % 8),
  CASE WHEN n % 59 = 0 THEN NULL ELSE 44.4 + (n % 100) / 1000.0 END, 26.1 + (n % 100) / 1000.0, true,
  CASE WHEN n % 3 = 0 THEN ta1_id(9, n) END, ta1_id(2, 2 + n % 12), repeat('Notă internă inventată. ', 40),
  CASE WHEN n > 2100 AND n % 3 = 1 THEN '${TA1_NOW}'::timestamptz - interval '3 days' END, CASE WHEN n > 2100 AND n % 3 = 2 THEN '${TA1_NOW}'::timestamptz - interval '3 days' END,
  '${TA1_NOW}'::timestamptz - make_interval(days => (n % 400)::int, hours => 2), '${TA1_NOW}'::timestamptz - make_interval(days => (n % 90)::int, hours => 1),
  CASE WHEN n % 5 = 0 THEN 'draft' ELSE 'published' END, true, false, (40 + n % 60) * 2000, ARRAY['balcon']
FROM generate_series(1, ${SIZES.active + SIZES.inactive}) n;
INSERT INTO public.properties(id, organization_id, title, description, property_type, transaction_kind, status, price, currency, surface, usable_surface, rooms, floor, building_floors, city, district, lat, lng, assigned_to, created_at, updated_at, publish_status, for_sale, sale_price)
SELECT ta1_id(4, n), '${ORG_B}', 'Apartament al agenției B, numărul ' || n, repeat('Descriere inventată. ', 20), 'apartment', 'sale', 'active', 100000, 'EUR', 50, 50, 2, 1, 4, 'București', 'Zona 1', 44.4, 26.1,
  CASE WHEN n % 2 = 0 THEN '${ADMIN_B}'::uuid ELSE '${AGENT_B}'::uuid END, '${TA1_NOW}'::timestamptz - interval '60 days', '${TA1_NOW}'::timestamptz - interval '50 days', 'published', true, 100000
FROM generate_series(1, 50) n;

-- Poze: 25.000 la agenția A (anunțurile cu numărul divizibil cu 35 nu au niciuna), 400 la agenția B (anunțurile 41..50 fără poze).
INSERT INTO public.property_images(id, organization_id, property_id, url, position, is_primary, is_confidential, include_in_publish, storage_path, source_url)
SELECT ta1_id(5, k), '${ORG_A}', ta1_id(3, p + CASE WHEN p % 35 = 0 THEN 1 ELSE 0 END), 'https://exemplu.invalid/poze/' || k || '.jpg', k % 20, k % 11 = 0, k % 97 = 0, k % 89 <> 0,
  'agentie-a/' || k || '.jpg', CASE WHEN k % 13 = 0 THEN 'https://exemplu.invalid/sursa/' || k || '.jpg' END
FROM (SELECT k, 1 + (k * 7) % ${SIZES.active + SIZES.inactive} AS p FROM generate_series(1, ${SIZES.images}) k) s;
INSERT INTO public.property_images(id, organization_id, property_id, url, storage_path)
SELECT ta1_id(6, k), '${ORG_B}', ta1_id(4, 1 + k % 40), 'https://exemplu.invalid/poze-b/' || k || '.jpg', 'agentie-b/' || k || '.jpg' FROM generate_series(1, 400) k;

-- Publicări: 2.000 de anunțuri × 8 portaluri. 15% dintre anunțuri sunt publicate de peste 30 de zile.
INSERT INTO public.portal_listings(id, organization_id, portal, property_id, status, published_at)
SELECT ta1_id(7, n * 10 + j), '${ORG_A}', 'portal-inventat-' || j, ta1_id(3, n),
  (ARRAY['published','in_feed','published','withdrawn','error','pending'])[1 + (n + j) % 6],
  CASE WHEN (n + j) % 6 >= 4 THEN NULL
       ELSE '${TA1_NOW}'::timestamptz - make_interval(days => (CASE WHEN n % 200 < 30 THEN 31 + n % 60 ELSE n % 29 END)::int, hours => j, secs => (n % 7) / 10.0) END
FROM generate_series(1, ${SIZES.publications / 8}) n, generate_series(0, 7) j;
INSERT INTO public.portal_listings(id, organization_id, portal, property_id, status, published_at)
SELECT ta1_id(8, n * 10 + j), '${ORG_B}', 'portal-inventat-' || j, ta1_id(4, n), 'published', '${TA1_NOW}'::timestamptz - interval '50 days' FROM generate_series(1, 50) n, generate_series(0, 1) j;

-- Lead-uri: 300 la agenția A, două treimi pe un anunț; câte trei evenimente, două cu autor.
INSERT INTO public.leads(id, organization_id, contact_id, property_id, name, source, stage, assigned_to, last_interaction_at, next_followup_at, created_at, created_by)
SELECT ta1_id(10, i), '${ORG_A}', ta1_id(9, 5000 + i), CASE WHEN i % 3 <> 0 THEN ta1_id(3, 1 + (i * 13) % ${SIZES.active}) END, 'Client inventat ' || i,
  (ARRAY['Storia','Imobiliare.ro',NULL])[1 + i % 3], (ARRAY['new','new','contacted','qualified','won'])[1 + i % 5], ta1_id(2, 2 + i % 12),
  CASE WHEN i % 4 = 0 THEN '${TA1_NOW}'::timestamptz - interval '1 hour' END, CASE WHEN i % 7 = 0 THEN '${TA1_NOW}'::timestamptz - interval '1 day' END,
  '${TA1_NOW}'::timestamptz - make_interval(days => (i % 50)::int, hours => 3), ta1_id(2, 2 + i % 12)
FROM generate_series(1, ${SIZES.leads}) i;
INSERT INTO public.lead_events(id, organization_id, lead_id, to_stage, actor_id, created_at)
SELECT ta1_id(11, i * 10 + e), '${ORG_A}', ta1_id(10, i), 'contacted', CASE WHEN e > 0 AND i % 2 = 0 THEN ta1_id(2, 2 + i % 12) END,
  '${TA1_NOW}'::timestamptz - make_interval(days => (i % 50)::int, hours => 3) + make_interval(mins => (e * 20 + 5)::int)
FROM generate_series(1, ${SIZES.leads}) i, generate_series(0, 2) e;
INSERT INTO public.leads(id, organization_id, property_id, name, stage, assigned_to, created_at, created_by)
SELECT ta1_id(12, i), '${ORG_B}', ta1_id(4, 1 + i % 50), 'Client B ' || i, 'new', '${AGENT_B}', '${TA1_NOW}'::timestamptz - interval '5 hours', '${AGENT_B}' FROM generate_series(1, 20) i;
INSERT INTO public.lead_events(id, organization_id, lead_id, to_stage, actor_id, created_at)
SELECT ta1_id(13, i), '${ORG_B}', ta1_id(12, i), 'contacted', NULL, '${TA1_NOW}'::timestamptz - interval '4 hours' FROM generate_series(1, 20) i;
INSERT INTO public.lead_ai_insights(id, organization_id, lead_id, status, score, score_reason, updated_at)
SELECT ta1_id(14, i), '${ORG_A}', ta1_id(10, i), 'done', 40 + i % 60, 'Buget clar și termen scurt', '${TA1_NOW}'::timestamptz - make_interval(hours => (i % 5)::int) FROM generate_series(1, ${SIZES.leads}) i WHERE i % 2 = 0;

-- Cereri, activități, potriviri, contracte, propuneri de colaborare.
INSERT INTO public.requests(id, organization_id, contact_id, title, status, source, assigned_to, created_at, created_by)
SELECT ta1_id(15, r), '${ORG_A}', ta1_id(9, 7000 + r), 'Cerere inventată ' || r, 'active', CASE WHEN r % 2 = 0 THEN 'site' END, ta1_id(2, 2 + r % 12), '${TA1_NOW}'::timestamptz - make_interval(hours => (1 + r % 30)::int), ta1_id(2, 2 + r % 12)
FROM generate_series(1, 80) r;
INSERT INTO public.activities(id, organization_id, kind, title, starts_at, done, contact_id, property_id, lead_id, request_id, assigned_to, created_at, updated_at, created_by, status)
SELECT ta1_id(16, a), '${ORG_A}', (ARRAY['viewing','task','call','note','meeting'])[1 + a % 5], 'Activitate inventată ' || a,
  '${TA1_NOW}'::timestamptz + make_interval(hours => (a % 60)::int - 30), a % 3 = 0,
  CASE WHEN a % 4 = 0 THEN ta1_id(9, (a * 3) % ${SIZES.active}) WHEN a % 4 = 1 THEN ta1_id(9, 5000 + a % ${SIZES.leads}) END,
  CASE WHEN a % 5 = 0 THEN ta1_id(3, 1 + a % ${SIZES.active}) END, CASE WHEN a % 6 = 0 THEN ta1_id(10, 1 + a % ${SIZES.leads}) END, CASE WHEN a % 10 = 3 THEN ta1_id(15, 1 + a % 80) END,
  ta1_id(2, 2 + a % 12), '${TA1_NOW}'::timestamptz - make_interval(days => (a % 45)::int), '${TA1_NOW}'::timestamptz - make_interval(days => (a % 40)::int), ta1_id(2, 2 + a % 12),
  CASE WHEN a % 17 = 0 THEN 'cancelled' WHEN a % 3 = 0 THEN 'done' ELSE 'planned' END
FROM generate_series(1, 600) a;
INSERT INTO public.active_match_alerts(id, organization_id, request_id, property_id, agent_id, score, status, sent_at, created_at)
SELECT ta1_id(17, m), '${ORG_A}', ta1_id(15, 1 + m % 80), ta1_id(3, 1 + (m * 31) % ${SIZES.active}), ta1_id(2, 2 + (1 + m % 80) % 12), 70 + m % 30, CASE WHEN m % 5 = 0 THEN 'sent' ELSE 'new' END,
  CASE WHEN m % 5 = 0 THEN '${TA1_NOW}'::timestamptz END, '${TA1_NOW}'::timestamptz - make_interval(hours => m::int) FROM generate_series(1, 60) m;
INSERT INTO public.contracts(id, organization_id, kind, title, status, duration_days, sent_at, signed_at, created_by, assigned_to)
SELECT ta1_id(18, c), '${ORG_A}', CASE WHEN c % 2 = 0 THEN 'exclusive_representation' ELSE 'viewing' END, 'Contract inventat ' || c, CASE WHEN c % 9 = 0 THEN 'cancelled' ELSE 'sent' END, 90,
  '${TA1_NOW}'::timestamptz - make_interval(days => (80 + c % 20)::int), CASE WHEN c % 2 = 0 THEN '${TA1_NOW}'::timestamptz - make_interval(days => (78 + c % 14)::int) END, ta1_id(2, 2 + c % 12), ta1_id(2, 2 + c % 12)
FROM generate_series(1, 30) c;
INSERT INTO public.collaboration_proposals(id, property_id, owner_organization_id, requester_organization_id, status, created_at)
SELECT ta1_id(19, c), ta1_id(3, c * 50), '${ORG_A}', '${ORG_B}', CASE WHEN c % 4 = 0 THEN 'accepted' ELSE 'pending' END, '${TA1_NOW}'::timestamptz - make_interval(days => c::int) FROM generate_series(1, 10) c;

-- Oferte de la particulari: 40.000, din care 12.000 în București. Prețul pieței: 2.000 EUR/m², cu o abatere mică.
INSERT INTO public.listings(id, source, external_id, title, price, currency, rooms, surface, property_type, transaction_type, is_owner, description, url, city, zone, first_seen_at, raw_data)
SELECT ta1_id(20, i), (ARRAY['olx','storia','imoradar','publi24','olx','storia','imoradar','publi24','olx','facebook'])[1 + (i / 7) % 10], 'ext-' || i, 'Ofertă inventată ' || i,
  CASE WHEN i % 43 = 0 THEN NULL ELSE (35 + i % 70) * (1900 + (i % 21) * 10) END, CASE WHEN i % 61 = 0 THEN 'RON' ELSE 'EUR' END, 1 + i % 4, CASE WHEN i % 37 = 0 THEN NULL ELSE 35 + i % 70 END,
  (ARRAY['apartament','Apartament','garsoniera','casa'])[1 + i % 4], CASE WHEN i % 6 = 0 THEN 'inchiriere' ELSE 'vanzare' END, i % 10 < 7,
  repeat('Descriere inventată de ofertă. ', 12), CASE WHEN i % 19 = 0 THEN 'https://exemplu.invalid/oferta/' || (i % 5000) ELSE 'https://exemplu.invalid/oferta/' || i END,
  CASE WHEN i % 10 < 3 THEN 'București' WHEN i % 10 = 3 THEN 'Cluj-Napoca' WHEN i % 10 = 4 THEN 'Iași' WHEN i % 10 = 5 THEN 'Brașov' ELSE 'Oraș inventat ' || (i % 200) END,
  'Zona ' || (i % 8), '${TA1_NOW}'::timestamptz - make_interval(hours => (i % 2000)::int, mins => 30), jsonb_build_object('nota', repeat('x', 300))
FROM generate_series(1, ${SIZES.market}) i;

-- Analize ACP încheiate, cu șase comparabile fiecare, pe o parte din anunțurile vechi.
INSERT INTO public.acp_analyses(id, organization_id, property_id, status, created_by, created_at)
SELECT ta1_id(21, n), '${ORG_A}', ta1_id(3, n), 'completed', '${ADMIN_A}', '${TA1_NOW}'::timestamptz - interval '10 days' FROM generate_series(1, ${SIZES.active}) n WHERE n % 200 < 30 AND n % 8 = 0;
INSERT INTO public.acp_comparables(id, analysis_id, source_property_id, source_name, source_type, snapshot, is_selected, is_outlier)
SELECT ta1_id(22, a.n * 10 + c), a.id, CASE WHEN c = 0 THEN ta1_id(3, 1 + (a.n + 12) % ${SIZES.active}) END, 'Sursă inventată', 'market',
  jsonb_build_object('title', 'Comparabil inventat ' || c, 'url', 'https://exemplu.invalid/comparabil/' || a.n || '-' || c,
    'subject', jsonb_build_object('propertyType', 'apartament', 'transactionType', 'vanzare', 'city', p.city, 'usableArea', p.surface, 'rooms', p.rooms, 'price', p.surface * 1800, 'currency', 'EUR')),
  c < 5, c = 4
FROM (SELECT id, (right(id::text, 12))::int AS n FROM public.acp_analyses) a JOIN public.properties p ON p.id = ta1_id(3, a.n), generate_series(0, 5) c;

-- Preferințe salvate de administrator: câteva acțiuni ignorate și una amânată.
INSERT INTO public.home_action_preferences(user_id, organization_id, action_key, ignored, snoozed_until) VALUES
  ('${ADMIN_A}', '${ORG_A}', 'required:' || ta1_id(3, 35), true, NULL),
  ('${ADMIN_A}', '${ORG_A}', 'new_lead:' || ta1_id(10, 1), false, '${TA1_NOW}'::timestamptz + interval '10 hours'),
  ('${ADMIN_A}', '${ORG_A}', 'owner:' || ta1_id(3, 3), false, '${TA1_NOW}'::timestamptz - interval '2 hours');
ANALYZE;
`;

/** Un token inventat, de forma și mărimea celui real: funcțiile din politici îl citesc la fiecare apel. */
export const ta1Claims = (userId: string, role: string) => ({
  iss: "https://exemplu.invalid/auth/v1", sub: userId, aud: role, exp: 1830000000, iat: 1829996400, email: "utilizator@exemplu.invalid", phone: "",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { email: "utilizator@exemplu.invalid", email_verified: true, full_name: "Utilizator inventat", phone_verified: false, sub: userId },
  role, aal: "aal1", amr: [{ method: "password", timestamp: 1829990000 }], session_id: "00000000-0000-4000-8000-000000000000", is_anonymous: false,
});

type Filter = string;
export type Ta1Stats = { requests: number; rows: number; log: { what: string; rows: number; ms: number }[] };
const lit = (value: unknown) => (value === null ? "NULL" : `'${String(value).replaceAll("'", "''")}'`);
const pgArray = (values: readonly unknown[]) => lit(`{${values.map((v) => `"${String(v).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`).join(",")}}`);

/**
 * Clientul de probă, cu aceeași formă ca cel real, pentru partea folosită de „Top acțiuni”. `failing` simulează o
 * citire căzută: numele unui tabel sau al unei funcții care întoarce eroare.
 */
export function ta1Client(sql: postgres.Sql, who: { userId: string | null; role?: "authenticated" | "service_role" | "anon"; claims?: boolean }, failing: ReadonlySet<string> = new Set()) {
  const stats: Ta1Stats = { requests: 0, rows: 0, log: [] };
  const role = who.role ?? "authenticated";
  // `claims` (TA3): utilizatorul vine ca în producție, în `request.jwt.claims` (JSON), nu în `request.jwt.claim.sub`.
  const identity = who.claims
    ? `set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', ${lit(JSON.stringify(ta1Claims(who.userId ?? "", role)))}, true)`
    : `set_config('request.jwt.claim.sub', ${lit(who.userId ?? "")}, true)`;
  async function run(what: string, text: string): Promise<{ data: any; error: { message: string } | null }> {
    stats.requests += 1;
    const started = performance.now();
    if (failing.has(what.split(" ")[0] ?? "")) { stats.log.push({ what, rows: 0, ms: 0 }); return { data: null, error: { message: `simulat: ${what} a eșuat` } }; }
    try {
      const data = await sql.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL ROLE ${role}; SET LOCAL statement_timeout = '${role === "anon" ? "3s" : "8s"}'; SELECT ${identity}`);
        const [row] = await tx.unsafe(text);
        const raw = (row as unknown as { r: unknown } | undefined)?.r ?? null;
        return typeof raw === "string" ? JSON.parse(raw) : raw;
      });
      const rows = Array.isArray(data) ? data.length : data === null ? 0 : 1;
      stats.rows += rows;
      stats.log.push({ what, rows, ms: performance.now() - started });
      return { data, error: null };
    } catch (error) {
      stats.log.push({ what, rows: 0, ms: performance.now() - started });
      return { data: null, error: { message: error instanceof Error ? error.message : String(error) } };
    }
  }
  function from(table: string) {
    const filters: Filter[] = [];
    const orders: string[] = [];
    let columns = "*", limit = "", single = false, head = false, counted = false;
    let write: { kind: "upsert" | "update"; text: string; returning: boolean } | null = null;
    const where = () => (filters.length ? ` WHERE ${filters.join(" AND ")}` : "");
    const query: any = {
      select(cols = "*", options: { count?: string; head?: boolean } = {}) {
        if (write) { write.returning = true; return query; }
        columns = cols; head = options.head === true; counted = options.count === "exact"; return query;
      },
      eq(column: string, value: unknown) { filters.push(`${column} = ${lit(value)}`); return query; },
      neq(column: string, value: unknown) { filters.push(`${column} <> ${lit(value)}`); return query; },
      gte(column: string, value: unknown) { filters.push(`${column} >= ${lit(value)}`); return query; },
      lt(column: string, value: unknown) { filters.push(`${column} < ${lit(value)}`); return query; },
      is(column: string, value: unknown) { filters.push(`${column} IS ${value === null ? "NULL" : String(value).toUpperCase()}`); return query; },
      in(column: string, values: unknown[]) { filters.push(values.length ? `${column} IN (${values.map(lit).join(",")})` : "false"); return query; },
      order(column: string, options: { ascending?: boolean } = {}) { orders.push(`${column} ${options.ascending === false ? "DESC" : "ASC"}`); return query; },
      range(a: number, b: number) { limit = ` LIMIT ${b - a + 1} OFFSET ${a}`; return query; },
      limit(n: number) { limit = ` LIMIT ${n}`; return query; },
      maybeSingle() { single = true; return query; },
      upsert(rows: Record<string, unknown> | Record<string, unknown>[], options: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
        const list = Array.isArray(rows) ? rows : [rows];
        const keys = Object.keys(list[0] ?? {});
        const conflict = (options.onConflict ?? "").split(",").map((c) => c.trim()).filter(Boolean);
        const updates = keys.filter((k) => !conflict.includes(k)).map((k) => `${k} = EXCLUDED.${k}`).join(", ");
        const value = (v: unknown) => (v !== null && typeof v === "object" ? `${lit(JSON.stringify(v))}::jsonb` : lit(v));
        write = { kind: "upsert", returning: false, text: `INSERT INTO public.${table}(${keys.join(",")}) VALUES ${list.map((r) => `(${keys.map((k) => value(r[k])).join(",")})`).join(",")} ON CONFLICT (${conflict.join(",")}) ${options.ignoreDuplicates || !updates ? "DO NOTHING" : `DO UPDATE SET ${updates}`}` };
        return query;
      },
      update(patch: Record<string, unknown>) {
        const value = (v: unknown) => (v !== null && typeof v === "object" ? `${lit(JSON.stringify(v))}::jsonb` : lit(v));
        write = { kind: "update", returning: false, text: `UPDATE public.${table} SET ${Object.entries(patch).map(([k, v]) => `${k} = ${value(v)}`).join(", ")}` };
        return query;
      },
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) { return execute().then(resolve, reject); },
    };
    async function execute() {
      if (write) {
        const text = write.kind === "update" ? `${write.text}${where()}` : write.text;
        const result = await run(`${table} ${write.kind}`, `WITH w AS (${text} RETURNING *) SELECT coalesce(json_agg(w), '[]')::text AS r FROM w`);
        return write.returning ? result : { data: null, error: result.error };
      }
      if (head) {
        const result = await run(`${table} count`, `SELECT count(*)::text AS r FROM public.${table}${where()}`);
        return { data: null, count: result.error ? null : Number(result.data), error: result.error };
      }
      const body = `SELECT ${columns} FROM public.${table}${where()}${orders.length ? ` ORDER BY ${orders.join(", ")}` : ""}${limit}`;
      const result = await run(`${table} select`, `SELECT coalesce(json_agg(t), '[]')::text AS r FROM (${body}) t`);
      if (result.error) return { data: null, error: result.error, count: null };
      let count: number | null = null;
      if (counted) { const total = await sql.begin(async (tx) => { await tx.unsafe(`SET LOCAL ROLE ${role}; SELECT ${identity}`); return tx.unsafe(`SELECT count(*)::int AS n FROM public.${table}${where()}`); }); count = (total[0] as unknown as { n: number }).n; }
      if (single) return { data: (result.data as unknown[])[0] ?? null, error: null, count };
      return { data: result.data, error: null, count };
    }
    return query;
  }
  async function rpc(name: string, args: Record<string, unknown> = {}) {
    const list = Object.entries(args).map(([key, value]) => `${key} => ${Array.isArray(value) ? pgArray(value) : lit(value)}`).join(", ");
    return run(`${name} rpc`, `SELECT to_json(public.${name}(${list}))::text AS r`);
  }
  return { client: { from, rpc } as any, stats };
}
