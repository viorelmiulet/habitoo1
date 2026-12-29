-- SV1 — verificarea alertelor de portal nu mai blochează salvările.
-- Înainte: `reconcile_portal_alerts()` parcurgea într-o singură tranzacție toate publicările bifate (~27.000), scria fiecare
-- rând chiar și fără schimbare (deci și `partner_api_sync_queue`, prin triggerul de pe `portal_publications`), căuta ultima
-- operație fără index și era oprită la 120 s, cu toată munca pierdută și cu rândurile blocate până atunci.
-- Acum: loturi mici, fiecare confirmat separat (procedura `reconcile_portal_alerts_run`), numai publicările care pot avea
-- nevoie de o schimbare, rândurile blocate de altcineva sărite (SKIP LOCKED), reluare de la cursorul salvat și nicio
-- scriere pentru rândurile neschimbate. Regulile, textele și notificările rămân cele de până acum.

CREATE INDEX IF NOT EXISTS portal_operation_logs_latest_idx
  ON public.portal_operation_logs (organization_id, property_id, portal, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS notifications_portal_open_idx
  ON public.notifications (portal_property_id, portal_key) WHERE resolved_at IS NULL AND portal_property_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.portal_alert_reconcile_state (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  cursor_id uuid,
  pass_started_at timestamptz,
  pass_finished_at timestamptz,
  pass_rows integer NOT NULL DEFAULT 0,
  last_run_at timestamptz,
  last_run_ms integer,
  last_run_rows integer,
  last_run_finished boolean
);
GRANT ALL ON public.portal_alert_reconcile_state TO service_role;
ALTER TABLE public.portal_alert_reconcile_state ENABLE ROW LEVEL SECURITY;
INSERT INTO public.portal_alert_reconcile_state (id) VALUES (true) ON CONFLICT DO NOTHING;

-- Aceeași funcție ca în 0357, cu o singură diferență: un rând care are deja valorile cerute nu se mai scrie.
CREATE OR REPLACE FUNCTION public.record_portal_alert(_org uuid,_property uuid,_portal text,_operation text,_success boolean,_message text DEFAULT NULL,_code text DEFAULT NULL,_http integer DEFAULT NULL,_name text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pub public.portal_publications; kind text; fingerprint text; recipient uuid; label text; since_at timestamptz; last_at timestamptz; safe_message text; prop record; rejection text;
BEGIN
SELECT * INTO pub FROM public.portal_publications WHERE organization_id=_org AND property_id=_property AND portal_key=_portal FOR UPDATE;
IF _success THEN
 UPDATE public.portal_publications SET alert_error_key=NULL,alert_since=NULL,alert_operation=NULL,alert_temporary=false,alert_message=NULL,alert_last_at=NULL WHERE organization_id=_org AND property_id=_property AND portal_key=_portal
  AND (alert_error_key IS NOT NULL OR alert_since IS NOT NULL OR alert_operation IS NOT NULL OR alert_temporary OR alert_message IS NOT NULL OR alert_last_at IS NOT NULL);
 UPDATE public.notifications SET resolved_at=now(),read_at=coalesce(read_at,now()) WHERE organization_id=_org AND portal_property_id=_property AND portal_key=_portal AND type IN ('portal_failure','portal_publish_error') AND resolved_at IS NULL;
 RETURN;
END IF;
IF pub.id IS NULL OR (NOT pub.enabled AND _operation<>'withdraw') THEN RETURN; END IF;
SELECT reference,title INTO prop FROM public.properties WHERE id=_property AND organization_id=_org;
IF NOT FOUND THEN RETURN; END IF;
-- State writers may prepend a CRM label; keep the actual matching moderation reasons.
IF _operation<>'withdraw' AND (_http IS NULL OR _http<400) THEN
 SELECT string_agg(reason,' · ') INTO rejection FROM (
  SELECT coalesce(nullif(o->>'rejection_reason',''),nullif(o->>'rejectionReason','')) AS reason
  FROM public.portal_listings l CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.portal_offers)='array' THEN l.portal_offers ELSE '[]'::jsonb END) o
  WHERE l.organization_id=_org AND l.property_id=_property AND l.portal=_portal AND o->>'status' IN ('rejected','error')
 ) reasons WHERE reason IS NOT NULL AND position(reason IN coalesce(_message,''))>0;
END IF;
safe_message:=left(public.portal_alert_safe_text(coalesce(rejection,_message)),16000);
kind:=CASE WHEN rejection IS NOT NULL THEN 'action' WHEN _http IS NULL AND _code IS NULL AND pub.alert_temporary AND pub.alert_message=safe_message THEN 'temporary' ELSE public.portal_alert_class(_message,_code,_http) END;
IF kind IS NULL THEN RETURN; END IF;
fingerprint:=CASE WHEN kind='temporary' THEN 'temporary' ELSE md5(coalesce(nullif(btrim(regexp_replace(safe_message,'\s+',' ','g')),''),_code,'')) END;
IF pub.alert_error_key IS DISTINCT FROM fingerprint OR (kind='temporary' AND pub.alert_operation IS DISTINCT FROM _operation) THEN
 since_at:=now();
 UPDATE public.notifications SET resolved_at=now(),read_at=coalesce(read_at,now()) WHERE organization_id=_org AND portal_property_id=_property AND portal_key=_portal AND type IN ('portal_failure','portal_publish_error') AND resolved_at IS NULL;
ELSE since_at:=coalesce(pub.alert_since,now()); END IF;
last_at:=CASE WHEN pub.alert_error_key IS DISTINCT FROM fingerprint OR pub.alert_message IS DISTINCT FROM safe_message THEN now() ELSE coalesce(pub.alert_last_at,now()) END;
UPDATE public.portal_publications SET alert_error_key=fingerprint,alert_since=since_at,alert_operation=_operation,alert_temporary=(kind='temporary'),alert_message=safe_message,alert_last_at=last_at WHERE id=pub.id
 AND (alert_error_key,alert_since,alert_operation,alert_temporary,alert_message,alert_last_at) IS DISTINCT FROM (fingerprint,since_at,_operation,(kind='temporary'),safe_message,last_at);
IF kind='temporary' AND since_at>now()-interval '24 hours' THEN RETURN; END IF;
label:=public.portal_alert_display_name(_portal,_name);
FOR recipient IN SELECT user_id FROM public.user_roles WHERE organization_id=_org AND role='agency_admin' UNION SELECT p.assigned_to FROM public.properties p JOIN public.profiles a ON a.id=p.assigned_to AND a.organization_id=_org AND a.is_active WHERE p.id=_property AND p.organization_id=_org AND p.deleted_at IS NULL LOOP
IF recipient IS NULL THEN CONTINUE; END IF;
INSERT INTO public.notifications(organization_id,user_id,type,title,body,link,portal_property_id,portal_key,portal_error_key)
SELECT _org,recipient,'portal_failure',label||': eroare la '||coalesce(nullif(prop.reference,''),_property::text)||' – '||left(public.portal_alert_safe_text(prop.title),80),left(safe_message,500),'/app/properties/'||_property||'?tab=publishing',_property,_portal,fingerprint
WHERE NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=recipient AND n.organization_id=_org AND n.portal_property_id=_property AND n.portal_key=_portal AND n.portal_error_key=fingerprint AND n.resolved_at IS NULL);
END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.record_portal_alert(uuid,uuid,text,text,boolean,text,text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_portal_alert(uuid,uuid,text,text,boolean,text,text,integer,text) TO service_role;

-- Un lot: cel mult `_limit` publicări care pot avea nevoie de o schimbare, în ordinea id-ului, de la cursorul salvat,
-- și cel mult o secundă de lucru: lotul se confirmă repede, deci rândul agenției din `partner_api_sync_queue` (atins de
-- triggerul publicărilor la orice rând schimbat) nu rămâne blocat peste 2 secunde. O publicare fără stare de alertă, fără
-- notificare deschisă și fără motiv de alertă nu este citită: pentru ea vechea verificare nu schimba nimic.
-- Ramurile de mai jos sunt cele din 0356, în aceeași ordine. `processed` = -1: rulează deja altcineva.
CREATE OR REPLACE FUNCTION public.reconcile_portal_alerts_batch(_limit integer DEFAULT 200, OUT processed integer, OUT finished boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public SET lock_timeout='800ms' AS $$
DECLARE st public.portal_alert_reconcile_state; p record; latest_success boolean; latest_at timestamptz; last_id uuid;
 lim CONSTANT integer:=greatest(1,least(coalesce(_limit,200),1000)); batch_started CONSTANT timestamptz:=clock_timestamp();
BEGIN
processed:=0; finished:=true;
SELECT * INTO st FROM public.portal_alert_reconcile_state WHERE id FOR UPDATE SKIP LOCKED;
IF NOT FOUND THEN processed:=-1; RETURN; END IF;
FOR p IN
 SELECT pub.id,pub.organization_id,pub.property_id,pub.portal_key,pub.enabled,pub.status,pub.last_error,prop.status AS property_status,prop.deleted_at,prop.publish_status,i.status AS connection_status,pub.alert_temporary,pub.alert_since,pub.alert_operation,pub.alert_message,
 EXISTS(SELECT 1 FROM public.portal_listings l WHERE l.organization_id=pub.organization_id AND l.property_id=pub.property_id AND l.portal=pub.portal_key AND l.status='error' AND l.last_error IS NOT NULL) AS listing_error
 FROM public.portal_publications pub JOIN public.properties prop ON prop.id=pub.property_id AND prop.organization_id=pub.organization_id
 LEFT JOIN LATERAL(SELECT x.status FROM public.portal_integrations x WHERE x.organization_id=pub.organization_id AND x.portal_key=pub.portal_key LIMIT 1) i ON true
 WHERE (st.cursor_id IS NULL OR pub.id>st.cursor_id)
  AND (pub.enabled OR pub.alert_error_key IS NOT NULL)
  AND (pub.alert_error_key IS NOT NULL OR pub.alert_since IS NOT NULL OR pub.alert_operation IS NOT NULL OR pub.alert_temporary OR pub.alert_message IS NOT NULL OR pub.alert_last_at IS NOT NULL
   OR (pub.enabled AND (coalesce(i.status IN ('disconnected','error'),false) OR coalesce(prop.publish_status<>'published',false) OR (pub.status='error' AND pub.last_error IS NOT NULL)))
   OR EXISTS(SELECT 1 FROM public.notifications nt WHERE nt.portal_property_id=pub.property_id AND nt.portal_key=pub.portal_key AND nt.organization_id=pub.organization_id AND nt.type IN ('portal_failure','portal_publish_error') AND nt.resolved_at IS NULL))
 ORDER BY pub.id LIMIT lim+1 FOR UPDATE OF pub SKIP LOCKED
LOOP
 IF processed>=lim OR (processed>0 AND clock_timestamp()>=batch_started+interval '1 second') THEN finished:=false; EXIT; END IF;
 processed:=processed+1; last_id:=p.id;
 BEGIN
 latest_success:=NULL; latest_at:=NULL;
 IF p.alert_since IS NOT NULL THEN
  SELECT l.success,l.created_at INTO latest_success,latest_at FROM public.portal_operation_logs l WHERE l.organization_id=p.organization_id AND l.property_id=p.property_id AND l.portal=p.portal_key AND l.operation IN ('publish','update','republish','sync','activate','withdraw') ORDER BY l.created_at DESC,l.id DESC LIMIT 1;
 END IF;
 IF ((NOT p.enabled OR p.property_status<>'active' OR p.deleted_at IS NOT NULL) AND coalesce(p.alert_operation,'')<>'withdraw') THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,'publish',true);
 ELSIF latest_success AND latest_at>=p.alert_since AND p.status IN ('published','in_feed') AND p.last_error IS NULL AND NOT p.listing_error THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,'publish',true);
 ELSIF p.alert_message IS NOT NULL THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,coalesce(p.alert_operation,'publish'),false,p.alert_message,CASE WHEN p.alert_temporary THEN 'TEMPORARY' ELSE 'ACTION_ERROR' END);
 ELSIF p.connection_status IN ('disconnected','error') THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,'publish',false,'Cont de portal deconectat','CONFIGURATION_ERROR');
 ELSIF p.publish_status<>'published' THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,'publish',false,'Anunț nepublicat cu portal bifat','VALIDATION_ERROR');
 ELSIF p.status='error' AND p.last_error IS NOT NULL THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,coalesce(p.alert_operation,'publish'),false,p.last_error);
 ELSIF p.alert_temporary AND p.alert_since<=now()-interval '24 hours' THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,coalesce(p.alert_operation,'publish'),false,coalesce(p.last_error,'eroare temporară'),'TEMPORARY');
 ELSIF NOT p.alert_temporary AND p.status IN ('published','in_feed') AND p.last_error IS NULL AND NOT p.listing_error THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,'publish',true);
 END IF;
 EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Portal alert reconciliation item skipped (SQLSTATE %)',SQLSTATE;
 END;
END LOOP;
UPDATE public.portal_alert_reconcile_state SET
 cursor_id=CASE WHEN finished THEN NULL ELSE coalesce(last_id,cursor_id) END,
 pass_started_at=CASE WHEN st.cursor_id IS NULL THEN clock_timestamp() ELSE pass_started_at END,
 pass_rows=CASE WHEN st.cursor_id IS NULL THEN processed ELSE pass_rows+processed END,
 pass_finished_at=CASE WHEN finished THEN clock_timestamp() ELSE pass_finished_at END
 WHERE id;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_portal_alerts_batch(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_portal_alerts_batch(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.reconcile_portal_alerts_note(_started timestamptz,_rows integer,_finished boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE public.portal_alert_reconcile_state SET last_run_at=_started,last_run_ms=(extract(epoch FROM clock_timestamp()-_started)*1000)::integer,last_run_rows=_rows,last_run_finished=_finished WHERE id;
$$;
REVOKE ALL ON FUNCTION public.reconcile_portal_alerts_note(timestamptz,integer,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_portal_alerts_note(timestamptz,integer,boolean) TO service_role;

-- Rularea programată: loturi confirmate pe rând, cel mult `_budget_ms` de lucru; ce rămâne se reia la rularea următoare.
-- Fără SECURITY DEFINER și fără SET: altfel procedura nu ar putea confirma fiecare lot.
CREATE OR REPLACE PROCEDURE public.reconcile_portal_alerts_run(_budget_ms integer DEFAULT 20000,_batch integer DEFAULT 200)
LANGUAGE plpgsql AS $$
DECLARE started CONSTANT timestamptz:=clock_timestamp(); b record; total integer:=0; done boolean:=false;
BEGIN
LOOP
 SELECT * INTO b FROM public.reconcile_portal_alerts_batch(_batch);
 COMMIT;
 IF b.processed<0 THEN RETURN; END IF;
 total:=total+b.processed;
 IF b.finished THEN done:=true; EXIT; END IF;
 EXIT WHEN clock_timestamp()>=started+make_interval(secs=>coalesce(_budget_ms,20000)/1000.0);
END LOOP;
PERFORM public.reconcile_portal_alerts_note(started,total,done);
COMMIT;
END $$;
REVOKE ALL ON PROCEDURE public.reconcile_portal_alerts_run(integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON PROCEDURE public.reconcile_portal_alerts_run(integer,integer) TO service_role;

-- Numele vechi rămâne pentru apelurile dintr-o tranzacție: aceleași loturi, fără confirmare între ele, cel mult 10 s.
CREATE OR REPLACE FUNCTION public.reconcile_portal_alerts() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE started CONSTANT timestamptz:=clock_timestamp(); b record;
BEGIN
LOOP
 SELECT * INTO b FROM public.reconcile_portal_alerts_batch(200);
 EXIT WHEN b.processed<0 OR b.finished OR clock_timestamp()>=started+interval '10 seconds';
END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_portal_alerts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_portal_alerts() TO service_role;

SELECT cron.schedule('portal-alerts-hourly','0 * * * *','CALL public.reconcile_portal_alerts_run()');
