/**
 * SV1 — baza de probă a verificării alertelor de portal: tabelele de care depind migrările reale ale alertelor
 * (0325–0358), triggerul real de trezire a cozii Partner API (cel care ținea blocate salvările) și o lume inventată
 * care atinge fiecare ramură a verificării. Aceeași bază se folosește pe PGlite și pe un PostgreSQL adevărat.
 */
import { readFileSync, readdirSync } from "node:fs";

export const SV1_BASE = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE FUNCTION public.current_org() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.org',true),'')::uuid $$;
CREATE SCHEMA cron; CREATE TABLE cron.calls(name text, schedule text, command text);
CREATE FUNCTION cron.schedule(text,text,text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.calls VALUES($1,$2,$3); SELECT 1::bigint $$;
CREATE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
CREATE TABLE public.properties(id uuid PRIMARY KEY,organization_id uuid,assigned_to uuid,deleted_at timestamptz,status text DEFAULT 'active',publish_status text DEFAULT 'published',reference text DEFAULT 'HB-1649',title text DEFAULT 'Apartament de test',updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.dynamic_feed_portals(slug text PRIMARY KEY,display_name text,active boolean NOT NULL DEFAULT true,integration_mode text NOT NULL DEFAULT 'api');
CREATE TABLE public.portal_listings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,property_id uuid,portal text,status text,last_error text,portal_offers jsonb DEFAULT '[]',last_event_at timestamptz,UNIQUE(organization_id,portal,property_id));
CREATE TABLE public.partner_api_publications(organization_id uuid,property_id uuid,portal text,environment text,status text,reasons jsonb DEFAULT '[]');
CREATE TABLE public.profiles(id uuid PRIMARY KEY,organization_id uuid,is_active boolean DEFAULT true);
CREATE TABLE public.user_roles(user_id uuid,organization_id uuid,role text);
CREATE TABLE public.portal_integrations(organization_id uuid,portal_key text,status text,last_error text);
CREATE TABLE public.portal_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,property_id uuid,portal_key text,enabled boolean DEFAULT true,status text DEFAULT 'selected',last_error text,updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(organization_id,property_id,portal_key));
CREATE TABLE public.portal_operation_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,property_id uuid,portal text,operation text,success boolean,error_message text,error_code text,http_status integer,created_at timestamptz DEFAULT now());
CREATE INDEX portal_operation_logs_org_idx ON public.portal_operation_logs(organization_id,created_at DESC);
CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,user_id uuid,type text,title text,body text,link text,read_at timestamptz);
CREATE TABLE public.partner_api_sync_queue(organization_id uuid PRIMARY KEY,requested_at timestamptz NOT NULL DEFAULT now());
-- Definiția reală (citită din baza de date): orice scriere în properties sau portal_publications atinge rândul agenției din coadă.
CREATE FUNCTION public.partner_api_enqueue_from_row() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _org uuid;
BEGIN
  IF current_setting('app.property_clone',true)='on' THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.dynamic_feed_portals WHERE active AND integration_mode IN('api','both')) THEN RETURN NULL; END IF;
  _org:=COALESCE(to_jsonb(NEW)->>'organization_id',to_jsonb(OLD)->>'organization_id')::uuid;
  IF _org IS NOT NULL THEN
    INSERT INTO public.partner_api_sync_queue(organization_id) VALUES(_org)
    ON CONFLICT(organization_id) DO UPDATE SET requested_at=LEAST(partner_api_sync_queue.requested_at,now());
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER partner_api_enqueue AFTER INSERT OR UPDATE OR DELETE ON public.properties FOR EACH ROW EXECUTE FUNCTION public.partner_api_enqueue_from_row();
CREATE TRIGGER partner_api_enqueue AFTER INSERT OR UPDATE OR DELETE ON public.portal_publications FOR EACH ROW EXECUTE FUNCTION public.partner_api_enqueue_from_row();
CREATE TRIGGER t_properties BEFORE UPDATE ON public.properties FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER portal_publications_touch BEFORE UPDATE ON public.portal_publications FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
-- Contorul testelor: fiecare scriere în publicări sau notificări, după migrări.
CREATE TABLE public.sv1_writes(what text, at timestamptz DEFAULT clock_timestamp());
CREATE FUNCTION public.sv1_count_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.sv1_writes(what) VALUES(TG_TABLE_NAME||':'||TG_OP); RETURN NULL; END $$;
CREATE TRIGGER sv1_count AFTER INSERT OR UPDATE OR DELETE ON public.portal_publications FOR EACH ROW EXECUTE FUNCTION public.sv1_count_write();
`;
export const SV1_COUNT_NOTIFICATIONS = `CREATE TRIGGER sv1_count AFTER INSERT OR UPDATE OR DELETE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.sv1_count_write();`;

const OLD = ["0325_home_actions_portal_notifications", "0326_portal_alerts_fail_open", "0327_portal_alerts_stable_identity",
  "0356_portal_exact_failure_alerts", "0357_portal_alert_rejection_identity", "0358_portal_alert_transport_classification"];
const read = (path: string) => readFileSync(path, "utf8").replaceAll("--> statement-breakpoint", "");
/** Migrările alertelor de dinainte de SV1, în ordine. */
export const sv1OldMigrations = (): string[] => OLD.map((name) => read(`drizzle/migrations/${name}.sql`));
export function sv1MigrationFile(): string {
  const file = readdirSync("drizzle/migrations").find((name) => name.endsWith("_sv1_portal_alerts_batches.sql"));
  return file ? `drizzle/migrations/${file}` : "supabase/sv1_portal_alerts_batches.sql";
}
export const sv1Migration = (): string => read(sv1MigrationFile());

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ORG = id(1), OTHER_ORG = id(2), ADMIN = id(11), AGENT = id(12);
const PORTAL = "storia";
const q = (value: string | null) => (value === null ? "NULL" : `'${value.replaceAll("'", "''")}'`);

type Case = {
  name: string; enabled?: boolean; status?: string; lastError?: string | null;
  propertyStatus?: string; deleted?: boolean; publishStatus?: string; connection?: string;
  alert?: { key: string; message?: string | null; operation?: string | null; temporary?: boolean; hoursAgo?: number };
  notification?: boolean; log?: { success: boolean; hoursAgo: number }; listingError?: boolean;
};
/** Câte un anunț inventat pentru fiecare ramură a verificării (și pentru vecinele ei care nu trebuie atinse). */
export const SV1_CASES: Case[] = [
  { name: "debifat, cu alertă și notificare", enabled: false, alert: { key: "k1", message: "Câmp lipsă", operation: "publish" }, notification: true },
  { name: "bifat, anunț vândut, cu alertă", propertyStatus: "sold", status: "error", lastError: "Câmp lipsă", alert: { key: "k2", message: "Câmp lipsă" }, notification: true },
  { name: "bifat, anunț șters, cu alertă", deleted: true, alert: { key: "k3", message: "Câmp lipsă" }, notification: true },
  { name: "debifat, retragere eșuată", enabled: false, alert: { key: "k4", message: "Delete denied", operation: "withdraw" }, notification: true },
  { name: "reușită după alertă", status: "published", alert: { key: "k5", message: "Câmp lipsă", hoursAgo: 5 }, notification: true, log: { success: true, hoursAgo: 1 } },
  { name: "reușită dinaintea alertei", status: "published", alert: { key: "k6", message: "Câmp obligatoriu lipsă", hoursAgo: 2 }, notification: true, log: { success: true, hoursAgo: 6 } },
  { name: "reușită după alertă, dar anunțul portalului are eroare", status: "published", alert: { key: "k7", message: "Refuzat de moderare", hoursAgo: 5 }, log: { success: true, hoursAgo: 1 }, listingError: true },
  { name: "ultima operație eșuată", status: "error", lastError: "Câmp obligatoriu lipsă", alert: { key: "k8", message: "Câmp obligatoriu lipsă", hoursAgo: 3 }, log: { success: false, hoursAgo: 1 } },
  { name: "eroare temporară sub 24 de ore", status: "error", lastError: "Remote gateway unavailable", alert: { key: "temporary", message: "Remote gateway unavailable", operation: "update", temporary: true, hoursAgo: 3 } },
  { name: "eroare temporară peste 24 de ore", status: "error", lastError: "Remote gateway unavailable", alert: { key: "temporary", message: "Remote gateway unavailable", operation: "update", temporary: true, hoursAgo: 30 } },
  { name: "temporară veche, fără mesaj păstrat", status: "error", lastError: null, alert: { key: "temporary", message: null, operation: "update", temporary: true, hoursAgo: 30 } },
  { name: "cont de portal deconectat", status: "published", connection: "disconnected" },
  { name: "cont de portal cu eroare, anunț nepublicat", status: "selected", connection: "error", publishStatus: "draft" },
  { name: "anunț nepublicat cu portal bifat", status: "selected", publishStatus: "draft" },
  { name: "eroare de validare fără alertă", status: "error", lastError: "Câmp obligatoriu lipsă" },
  { name: "eroare cu text neclasificat", status: "error", lastError: "ceva neașteptat" },
  { name: "sănătos, cu notificare rămasă deschisă", status: "published", notification: true },
  { name: "sănătos în feed, cu alertă rămasă", status: "in_feed", alert: { key: "k9", message: null, operation: null } },
  { name: "sănătos, dar anunțul portalului are eroare", status: "published", alert: { key: "k10", message: null, operation: null }, listingError: true },
  { name: "sănătos, publicat", status: "published" },
  { name: "sănătos, în așteptare", status: "pending" },
  { name: "debifat fără alertă, cu notificare", enabled: false, notification: true },
];

/** SQL-ul care scrie lumea: `healthy` adaugă publicări sănătoase în plus (volum), fără alerte. */
export function sv1SeedSql(options: { healthy?: number; failing?: number } = {}): string {
  const out: string[] = [
    "ALTER TABLE public.portal_publications DISABLE TRIGGER USER; ALTER TABLE public.notifications DISABLE TRIGGER USER; ALTER TABLE public.portal_operation_logs DISABLE TRIGGER USER; ALTER TABLE public.portal_listings DISABLE TRIGGER USER;",
    `INSERT INTO public.profiles VALUES('${AGENT}','${ORG}',true),('${ADMIN}','${ORG}',true);`,
    `INSERT INTO public.user_roles VALUES('${ADMIN}','${ORG}','agency_admin');`,
  ];
  SV1_CASES.forEach((c, index) => {
    const property = id(1000 + index), portal = c.connection ? `portal${index}` : PORTAL;
    out.push(`INSERT INTO public.properties(id,organization_id,assigned_to,status,deleted_at,publish_status,reference,title) VALUES('${property}','${ORG}','${AGENT}',${q(c.propertyStatus ?? "active")},${c.deleted ? "now()" : "NULL"},${q(c.publishStatus ?? "published")},'HB-${1000 + index}',${q(c.name)});`);
    const a = c.alert;
    out.push(`INSERT INTO public.portal_publications(id,organization_id,property_id,portal_key,enabled,status,last_error,alert_error_key,alert_since,alert_last_at,alert_operation,alert_temporary,alert_message,updated_at) VALUES('${id(2000 + index)}','${ORG}','${property}','${portal}',${c.enabled ?? true},${q(c.status ?? "selected")},${q(c.lastError ?? null)},${q(a?.key ?? null)},${a ? `now()-interval '${a.hoursAgo ?? 4} hours'` : "NULL"},${a ? `now()-interval '${a.hoursAgo ?? 4} hours'` : "NULL"},${q(a ? (a.operation === undefined ? "publish" : a.operation) : null)},${a?.temporary ?? false},${q(a?.message ?? null)},now()-interval '2 days');`);
    if (c.connection) out.push(`INSERT INTO public.portal_integrations VALUES('${ORG}','${portal}',${q(c.connection)},NULL);`);
    if (c.notification) out.push(`INSERT INTO public.notifications(organization_id,user_id,type,title,body,link,portal_property_id,portal_key,portal_error_key) VALUES('${ORG}','${AGENT}','portal_failure','Alertă veche','text','/app',${q(property)},'${portal}',${q(a?.key ?? "vechi")});`);
    if (c.log) out.push(`INSERT INTO public.portal_operation_logs(organization_id,property_id,portal,operation,success,created_at) VALUES('${ORG}','${property}','${portal}','update',${c.log.success},now()-interval '${c.log.hoursAgo} hours');`);
    if (c.listingError) out.push(`INSERT INTO public.portal_listings(organization_id,property_id,portal,status,last_error) VALUES('${ORG}','${property}','${portal}','error','Refuzat de moderare');`);
  });
  const healthy = options.healthy ?? 0;
  if (healthy > 0) {
    out.push(`INSERT INTO public.properties(id,organization_id,assigned_to,reference) SELECT ('00000000-0000-4000-9000-'||lpad(g::text,12,'0'))::uuid,'${ORG}','${AGENT}','HB-V'||g FROM generate_series(1,${Math.ceil(healthy / 10)}) g;`);
    out.push(`INSERT INTO public.portal_publications(organization_id,property_id,portal_key,status,updated_at) SELECT '${ORG}',('00000000-0000-4000-9000-'||lpad(g::text,12,'0'))::uuid,'portal_v'||k,CASE WHEN k%2=0 THEN 'published' ELSE 'in_feed' END,now()-interval '2 days' FROM generate_series(1,${Math.ceil(healthy / 10)}) g, generate_series(1,10) k;`);
    out.push(`INSERT INTO public.portal_operation_logs(organization_id,property_id,portal,operation,success,created_at) SELECT '${ORG}',('00000000-0000-4000-9000-'||lpad(g::text,12,'0'))::uuid,'portal_v'||k,'publish',true,now()-make_interval(hours=>k) FROM generate_series(1,${Math.ceil(healthy / 10)}) g, generate_series(1,10) k;`);
  }
  const failing = options.failing ?? 0;
  if (failing > 0) {
    // Erori restante, fără alertă înregistrată: fiecare cere o scriere și notificări.
    out.push(`INSERT INTO public.properties(id,organization_id,assigned_to,reference,title) SELECT ('00000000-0000-4000-a000-'||lpad(g::text,12,'0'))::uuid,'${ORG}','${AGENT}','HB-E'||g,'Restant '||g FROM generate_series(1,${failing}) g;`);
    out.push(`INSERT INTO public.portal_publications(id,organization_id,property_id,portal_key,status,last_error,updated_at) SELECT ('00000000-0000-4000-b000-'||lpad(g::text,12,'0'))::uuid,'${ORG}',('00000000-0000-4000-a000-'||lpad(g::text,12,'0'))::uuid,'${PORTAL}','error','Câmp obligatoriu lipsă',now()-interval '2 days' FROM generate_series(1,${failing}) g;`);
  }
  out.push("ALTER TABLE public.portal_publications ENABLE TRIGGER USER; ALTER TABLE public.notifications ENABLE TRIGGER USER; ALTER TABLE public.portal_operation_logs ENABLE TRIGGER USER; ALTER TABLE public.portal_listings ENABLE TRIGGER USER;");
  out.push("TRUNCATE public.sv1_writes, public.partner_api_sync_queue;");
  return out.join("\n");
}

/** Rezultatul verificării, fără id-uri generate și fără ore: starea alertei pe fiecare publicare și notificările. */
export const SV1_SNAPSHOT_PUBLICATIONS = `SELECT p.title AS anunt, pub.portal_key, pub.enabled, pub.status, pub.alert_error_key, pub.alert_operation, pub.alert_temporary, pub.alert_message,
  pub.alert_since IS NOT NULL AS has_since, coalesce(pub.alert_since<now()-interval '30 minutes',false) AS since_kept,
  pub.alert_last_at IS NOT NULL AS has_last, coalesce(pub.alert_last_at<now()-interval '30 minutes',false) AS last_kept
  FROM public.portal_publications pub JOIN public.properties p ON p.id=pub.property_id WHERE p.reference NOT LIKE 'HB-V%' AND p.reference NOT LIKE 'HB-E%' ORDER BY p.reference, pub.portal_key`;
export const SV1_SNAPSHOT_NOTIFICATIONS = `SELECT p.title AS anunt, n.user_id, n.type, n.title, n.body, n.link, n.portal_key, n.portal_error_key, n.resolved_at IS NULL AS open, n.read_at IS NULL AS unread
  FROM public.notifications n JOIN public.properties p ON p.id=n.portal_property_id ORDER BY p.reference, n.portal_key, n.user_id, n.portal_error_key, n.title`;
