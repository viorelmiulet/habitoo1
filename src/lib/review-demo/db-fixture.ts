// IP4, IP5 — baza de probă pentru regulile agențiilor demonstrative: tabele minime, date inventate, nimic real.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

export const DEMO = "aaaaaaaa-0000-4000-8000-0000000000d1";
export const REAL = "aaaaaaaa-0000-4000-8000-0000000000e1";
export const OTHER = "aaaaaaaa-0000-4000-8000-0000000000e2";
export const DEMO_ADMIN = "bbbbbbbb-0000-4000-8000-0000000000d1";
export const DEMO_AGENT = "bbbbbbbb-0000-4000-8000-0000000000d2";
export const REAL_ADMIN = "bbbbbbbb-0000-4000-8000-0000000000e1";
export const REAL_AGENT = "bbbbbbbb-0000-4000-8000-0000000000e2";
export const PLATFORM = "bbbbbbbb-0000-4000-8000-0000000000f1";

const SCHEMA = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE TYPE org_status AS ENUM ('active','trial','suspended','cancelled','pending_approval');
  CREATE TYPE contact_type AS ENUM ('owner','buyer','tenant','investor','agent','partner','developer','company');
  CREATE TYPE lead_stage AS ENUM ('new','contacted','qualified','viewing','offer','negotiation','transaction','won','lost');
  CREATE TYPE request_kind AS ENUM ('buy','rent','invest');
  CREATE TYPE activity_kind AS ENUM ('call','meeting','viewing','task','email','followup','note');
  CREATE TYPE activity_status AS ENUM ('planned','done','cancelled');
  CREATE TYPE transaction_kind AS ENUM ('sale','rent');
  CREATE TYPE property_status AS ENUM ('draft','active','reserved','negotiation','sold','rented','expired','archived');
  CREATE TABLE organizations(id uuid PRIMARY KEY, name text, status org_status DEFAULT 'active', suspended_reason text, archived_at timestamptz,
    collaboration_enabled boolean DEFAULT true, collaboration_auto_enabled boolean DEFAULT true, public_profile_enabled boolean DEFAULT true,
    public_partner_enabled boolean DEFAULT true, public_hidden_by_admin boolean DEFAULT false,
    slug text UNIQUE, city text, county text, plan text, cui text, legal_name text, email text, phone text, created_by_superadmin boolean, created_by uuid, updated_by uuid);
  CREATE TABLE profiles(id uuid PRIMARY KEY, organization_id uuid, full_name text, email text, avatar_url text, is_active boolean DEFAULT true, updated_at timestamptz);
  CREATE TABLE user_roles(user_id uuid, role text, organization_id uuid);
  CREATE TABLE audit_logs(organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, new_values jsonb, created_by uuid);
  CREATE FUNCTION is_superadmin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'superadmin') $$;
  CREATE TABLE properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, reference text, title text, property_type text, transaction_kind text,
    status text DEFAULT 'active', publish_status text DEFAULT 'unpublished', price numeric, currency text DEFAULT 'EUR', rooms int, city text, assigned_to uuid,
    development_id uuid, deleted_at timestamptz, archived_at timestamptz, description text, for_sale boolean, for_rent boolean, sale_price numeric, rent_price numeric,
    bathrooms int, surface numeric, usable_surface numeric, floor int, build_year int, county text, district text, features text[], utilities text[],
    collaboration boolean DEFAULT false, collab_commission_percent numeric, collab_terms text, created_by uuid, updated_by uuid);
  CREATE TABLE property_images(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, url text NOT NULL, storage_path text, position int,
    is_primary boolean, include_in_publish boolean, is_confidential boolean, alt text, width int, height int, created_by uuid);
  CREATE TABLE developments(id uuid PRIMARY KEY, organization_id uuid NOT NULL);
  CREATE TABLE portal_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, portal_key text NOT NULL, enabled boolean DEFAULT false, promoted boolean, status text);
  CREATE TABLE portal_listings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid NOT NULL, portal text);
  CREATE TABLE portal_publish_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid, portal_key text, enabled boolean, promoted boolean, operation text);
  CREATE TABLE portal_publish_schedules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, property_id uuid, portal_key text, scheduled_at timestamptz);
  CREATE TABLE portal_connections(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, portal text, activated boolean DEFAULT false, status text);
  CREATE TABLE portal_integrations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, portal_key text, enabled boolean DEFAULT false);
  CREATE TABLE partner_api_agency_state(portal text, organization_id uuid NOT NULL, active boolean NOT NULL);
  CREATE TABLE portal_activation_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, portal text);
  CREATE TABLE portal_api_keys(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, portal text);
  CREATE TABLE development_portal_selections(development_id uuid NOT NULL, portal_key text NOT NULL, enabled boolean);
  CREATE TABLE development_portal_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, development_id uuid, portal_key text, enabled boolean);
  CREATE TABLE collaboration_proposals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, owner_organization_id uuid NOT NULL, requester_organization_id uuid NOT NULL,
    requester_user_id uuid, contact_id uuid, lead_id uuid, client_label text, message text, status text DEFAULT 'pending', created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
  CREATE TABLE collaboration_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposal_id uuid NOT NULL REFERENCES collaboration_proposals(id) ON DELETE CASCADE, sender_id uuid,
    sender_organization_id uuid, body text, created_at timestamptz DEFAULT now());
  CREATE TABLE collaboration_blocks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), blocker_organization_id uuid NOT NULL, blocked_organization_id uuid NOT NULL, proposal_id uuid,
    created_by uuid, created_at timestamptz DEFAULT now(), removed_by uuid, removed_at timestamptz);
  CREATE TABLE collaboration_imports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, source_organization_id uuid);
  CREATE TABLE neutral_offer_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL);
  CREATE TABLE collaborator_offer_deliveries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL);
  CREATE TABLE offer_client_deliveries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, channel text);
  CREATE TABLE chat_presence(user_id uuid PRIMARY KEY, last_seen_at timestamptz);
  CREATE TABLE chat_conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_a uuid, user_b uuid, UNIQUE(user_a, user_b));
  CREATE TABLE chat_participants(conversation_id uuid, user_id uuid, PRIMARY KEY(conversation_id, user_id));
  CREATE TABLE chat_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid, sender_id uuid, body text);
  CREATE FUNCTION chat_is_platform_admin(_user uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role = 'superadmin') $$;
  CREATE FUNCTION chat_user_eligible(_user uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.chat_is_platform_admin(_user) OR EXISTS (SELECT 1 FROM public.profiles p JOIN public.organizations o ON o.id = p.organization_id WHERE p.id = _user AND coalesce(p.is_active, true) AND o.status IN ('active','trial') AND o.archived_at IS NULL) $$;
  CREATE TABLE contacts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, type contact_type DEFAULT 'buyer', first_name text, last_name text, phone text, email text,
    source text, tags text[], notes text, gdpr_consent boolean DEFAULT false, status text, assigned_to uuid, created_by uuid, updated_by uuid);
  CREATE TABLE requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL, kind request_kind, title text, property_type text,
    budget_min numeric, budget_max numeric, currency text, cities text[], areas text[], rooms_min int, rooms_max int, features text[], priority text, status text, source text, notes text,
    assigned_to uuid, created_by uuid, updated_by uuid);
  CREATE TABLE active_match_queue(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, trigger text NOT NULL, request_id uuid REFERENCES requests(id) ON DELETE CASCADE);
  CREATE FUNCTION requests_queue() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.active_match_queue(organization_id, trigger, request_id) VALUES (NEW.organization_id, 'request_created', NEW.id); RETURN NEW; END $$;
  CREATE TRIGGER requests_queue_active_match AFTER INSERT ON requests FOR EACH ROW EXECUTE FUNCTION requests_queue();
  CREATE TABLE leads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL, property_id uuid,
    request_id uuid REFERENCES requests(id) ON DELETE SET NULL, name text, phone text, email text, source text, stage lead_stage DEFAULT 'new', score int, assigned_to uuid,
    last_interaction_at timestamptz, next_followup_at timestamptz, notes text, value numeric, lost_reason text, created_at timestamptz DEFAULT now(), created_by uuid, updated_by uuid, deleted_at timestamptz);
  CREATE TABLE lead_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE, from_stage lead_stage, to_stage lead_stage NOT NULL, note text, actor_id uuid, created_at timestamptz);
  CREATE TABLE activities(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, kind activity_kind, title text NOT NULL, description text, starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz,
    duration_minutes int NOT NULL DEFAULT 30, done boolean NOT NULL DEFAULT false, status activity_status NOT NULL DEFAULT 'planned', contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL, property_id uuid, lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,
    assigned_to uuid, created_by uuid, updated_by uuid);
  CREATE TABLE contracts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, kind text NOT NULL, title text NOT NULL, status text, body text, data jsonb, price numeric, currency text,
    sent_at timestamptz, signed_at timestamptz, signed_document_path text, created_by uuid, assigned_to uuid, number text);
  CREATE TABLE contract_parties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE CASCADE, organization_id uuid NOT NULL, role text NOT NULL, full_name text NOT NULL,
    email text, phone text, address text, citizenship text, sign_order int, signed_at timestamptz, signature_path text, cnp_enc text, id_series_enc text, id_number_enc text);
  CREATE TABLE account_deletion_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, organization_id uuid, kind text NOT NULL, status text DEFAULT 'pending',
    previous_org_status text, previous_suspended_reason text, cancelled_at timestamptz, cancelled_by uuid, cancel_note text, updated_at timestamptz);
`;

/** Migrările IP4 și IP5, în ordine: regulile și redefinirile funcțiilor de refacere. */
export function migrationSql(): string {
  const files = readdirSync("drizzle/migrations").filter((name) => /^\d+_ip[45]_.*\.sql$/.test(name)).sort();
  if (!files.length) throw new Error("Migrarea IP4 lipsește.");
  return files.map((file) => readFileSync(`drizzle/migrations/${file}`, "utf8")).join("\n");
}

export async function openDemoDb(sql = migrationSql()): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(sql);
  return db;
}

/** Trei agenții inventate: una demonstrativă și două obișnuite, cu câte 14 anunțuri prima și 3 a doua. */
export async function seedWorld(db: PGlite): Promise<void> {
  await db.exec(`SELECT set_config('test.uid', '', false);
    TRUNCATE organizations, profiles, user_roles, audit_logs, properties, developments, portal_publications, portal_listings, portal_publish_jobs, portal_publish_schedules, portal_connections,
      portal_integrations, partner_api_agency_state, portal_activation_requests, portal_api_keys, development_portal_selections, development_portal_jobs, collaboration_proposals,
      collaboration_messages, collaboration_blocks, property_images, collaboration_imports, neutral_offer_links, collaborator_offer_deliveries, offer_client_deliveries, chat_presence, chat_conversations, chat_participants,
      chat_messages, contacts, requests, active_match_queue, leads, lead_events, activities, contracts, contract_parties, account_deletion_requests CASCADE;
    INSERT INTO organizations(id, name) VALUES ('${DEMO}', 'Agenția Demonstrativă'), ('${REAL}', 'Agenția Exemplu'), ('${OTHER}', 'Agenția Model');
    INSERT INTO profiles(id, organization_id, full_name) VALUES ('${DEMO_ADMIN}', '${DEMO}', 'Admin Demo'), ('${DEMO_AGENT}', '${DEMO}', 'Agent Demo'),
      ('${REAL_ADMIN}', '${REAL}', 'Admin Exemplu'), ('${REAL_AGENT}', '${REAL}', 'Agent Exemplu'), ('${PLATFORM}', NULL, 'Echipa');
    INSERT INTO user_roles VALUES ('${DEMO_ADMIN}', 'agency_admin', '${DEMO}'), ('${DEMO_AGENT}', 'agent', '${DEMO}'), ('${REAL_ADMIN}', 'agency_admin', '${REAL}'),
      ('${REAL_AGENT}', 'agent', '${REAL}'), ('${PLATFORM}', 'superadmin', NULL);
    INSERT INTO properties(organization_id, reference, title, property_type, transaction_kind, price, rooms, city, assigned_to)
      SELECT '${DEMO}', 'EX-' || lpad(g::text, 3, '0'), 'Anunț de exemplu ' || g, CASE WHEN g % 3 = 0 THEN 'studio' ELSE 'apartment' END, CASE WHEN g % 4 = 0 THEN 'rent' ELSE 'sale' END,
             CASE WHEN g % 4 = 0 THEN 500 + g * 10 ELSE 60000 + g * 1000 END, 1 + g % 3, 'Orașul Exemplu', '${DEMO_ADMIN}' FROM generate_series(1, 14) g;
    INSERT INTO properties(organization_id, reference, title, property_type, transaction_kind, price, rooms, city, assigned_to)
      SELECT '${REAL}', 'RE-' || g, 'Anunț real fictiv ' || g, 'apartment', 'sale', 70000, 2, 'Orașul Model', '${REAL_ADMIN}' FROM generate_series(1, 3) g;
    UPDATE organizations SET review_demo = true WHERE id = '${DEMO}';
  `);
}
