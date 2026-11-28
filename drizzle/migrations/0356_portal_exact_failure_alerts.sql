ALTER TABLE public.portal_publications ADD COLUMN IF NOT EXISTS alert_message text;
ALTER TABLE public.portal_publications ADD COLUMN IF NOT EXISTS alert_last_at timestamptz;
-- Generated from STATIC_PORTALS + portalDisplayName; dynamic registry is read live.
CREATE OR REPLACE FUNCTION public.portal_alert_display_name(_portal text, _name text DEFAULT NULL) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT coalesce((SELECT display_name FROM public.dynamic_feed_portals WHERE slug=_portal),'{"clickimob":"ClickImob","imobli":"Imobli.ro","imobiliaremilitari":"Imobiliare Militari","locuit":"Locuit.ro","bazaruldecase":"BazarulDeCase.ro","imobiliareplus":"Imobiliare+","imove":"iMove.ro","properstar":"Properstar","lacheie":"La Cheie","imospot":"Imospot.ro","mvaimobiliare":"mvaimobiliare.ro","imo24":"imo24.ro","vrexa":"Vrexa.ro","homezz":"HomeZZ.ro + Lajumate.ro","zonata":"ZonaTa.ro","homedirect":"HomeDirect.ro","vumsi":"Vumsi.com","ofera":"Ofera.ro","homepitch":"HomePitch.ro","imobiliare_ro":"Imobiliare.ro","storia":"Storia.ro + OLX.ro","zup":"ZUP.ro","housera":"Housera.ro","olx_direct":"OLX.ro (cont prepaid)","olx":"OLX","publi24":"Publi24","romimo":"Publi24.ro + Romimo.ro","imopedia":"Imopedia.ro","primulanunt":"PrimulAnunț.ro","vdi":"VDI.ro"}'::jsonb->>_portal,nullif(_name,''),_portal)
$$;
REVOKE ALL ON FUNCTION public.portal_alert_display_name(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_alert_display_name(text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.portal_alert_safe_text(_text text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE result text:=coalesce(_text,''); BEGIN
result:=regexp_replace(result,'(Bearer[[:space:]]+)[^[:space:]"<>]+','\1[redacted]','gi');
result:=regexp_replace(result,'(("?)(api[_-]?key|key|access[_-]?token|refresh[_-]?token|token|secret|client_secret|password|authorization|signature|sig|cookie)\2[[:space:]]*[:=][[:space:]]*)"[^"\r\n]*"','\1"[redacted]"','gi');
result:=regexp_replace(result,'((api[_-]?key|key|access[_-]?token|refresh[_-]?token|token|secret|client_secret|password|authorization|signature|sig|cookie)[[:space:]]*[:=][[:space:]]*)[^[:space:]&,;"<>}]+','\1[redacted]','gi');
result:=regexp_replace(result,'(/api/public/sites/v1/(media|properties|agents|developments)/)[^/?[:space:]]+','\1[redacted]','gi');
RETURN result; END $$;
REVOKE ALL ON FUNCTION public.portal_alert_safe_text(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_alert_safe_text(text) TO service_role;
CREATE OR REPLACE FUNCTION public.portal_alert_class(_message text,_code text DEFAULT NULL,_http integer DEFAULT NULL) RETURNS text LANGUAGE sql IMMUTABLE AS $$
SELECT CASE WHEN coalesce(_code,'') ~* 'REJECT|MODERATION|ACTION_ERROR' THEN 'action'
WHEN _http>=500 OR _http IN (408,429) OR coalesce(_code,'') ~* 'TIMEOUT|NETWORK|TEMPORARY|RATE_LIMIT' OR coalesce(_message,'') ~* '5[0-9]{2}|temporar|timeout|timed out|nu a r.spuns|network|re.ea|fetch failed|service unavailable|internal server error|bad gateway' THEN 'temporary'
WHEN nullif(btrim(_message),'') IS NOT NULL OR nullif(_code,'') IS NOT NULL OR _http>=400 THEN 'action' ELSE NULL END $$;
CREATE OR REPLACE FUNCTION public.record_portal_alert(_org uuid,_property uuid,_portal text,_operation text,_success boolean,_message text DEFAULT NULL,_code text DEFAULT NULL,_http integer DEFAULT NULL,_name text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pub public.portal_publications; kind text; fingerprint text; recipient uuid; label text; since_at timestamptz; safe_message text; prop record;
BEGIN
SELECT * INTO pub FROM public.portal_publications WHERE organization_id=_org AND property_id=_property AND portal_key=_portal FOR UPDATE;
IF _success THEN
 UPDATE public.portal_publications SET alert_error_key=NULL,alert_since=NULL,alert_operation=NULL,alert_temporary=false,alert_message=NULL,alert_last_at=NULL WHERE organization_id=_org AND property_id=_property AND portal_key=_portal;
 UPDATE public.notifications SET resolved_at=now(),read_at=coalesce(read_at,now()) WHERE organization_id=_org AND portal_property_id=_property AND portal_key=_portal AND type IN ('portal_failure','portal_publish_error') AND resolved_at IS NULL;
 RETURN;
END IF;
IF pub.id IS NULL OR (NOT pub.enabled AND _operation<>'withdraw') THEN RETURN; END IF;
SELECT reference,title INTO prop FROM public.properties WHERE id=_property AND organization_id=_org;
IF NOT FOUND THEN RETURN; END IF;
safe_message:=public.portal_alert_safe_text(_message);
kind:=CASE WHEN _http IS NULL AND _code IS NULL AND pub.alert_temporary AND pub.alert_message=safe_message THEN 'temporary' ELSE public.portal_alert_class(_message,_code,_http) END;
IF kind IS NULL THEN RETURN; END IF;
fingerprint:=CASE WHEN kind='temporary' THEN 'temporary' ELSE md5(coalesce(nullif(btrim(regexp_replace(safe_message,'\s+',' ','g')),''),_code,'')) END;
IF pub.alert_error_key IS DISTINCT FROM fingerprint OR (kind='temporary' AND pub.alert_operation IS DISTINCT FROM _operation) THEN
 since_at:=now();
 UPDATE public.notifications SET resolved_at=now(),read_at=coalesce(read_at,now()) WHERE organization_id=_org AND portal_property_id=_property AND portal_key=_portal AND type IN ('portal_failure','portal_publish_error') AND resolved_at IS NULL;
ELSE since_at:=coalesce(pub.alert_since,now()); END IF;
UPDATE public.portal_publications SET alert_error_key=fingerprint,alert_since=since_at,alert_operation=_operation,alert_temporary=(kind='temporary'),alert_message=left(safe_message,16000),alert_last_at=CASE WHEN pub.alert_error_key IS DISTINCT FROM fingerprint OR pub.alert_message IS DISTINCT FROM left(safe_message,16000) THEN now() ELSE coalesce(pub.alert_last_at,now()) END WHERE id=pub.id;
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
CREATE OR REPLACE FUNCTION public.portal_alert_log_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
IF NEW.operation IN ('publish','update','republish','sync','activate','withdraw') THEN
 IF NEW.success AND EXISTS(SELECT 1 FROM public.portal_listings WHERE organization_id=NEW.organization_id AND property_id=NEW.property_id AND portal=NEW.portal AND status='error' AND last_error IS NOT NULL) THEN RETURN NEW; END IF;
 PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal,NEW.operation,NEW.success,NEW.error_message,NEW.error_code,NEW.http_status);
END IF;
RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Portal alert log skipped (SQLSTATE %)',SQLSTATE; RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.portal_alert_listing_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE message text; op text;
BEGIN
SELECT alert_operation INTO op FROM public.portal_publications WHERE organization_id=NEW.organization_id AND property_id=NEW.property_id AND portal_key=NEW.portal;
IF NEW.status='error' AND NEW.last_error IS NOT NULL THEN
 SELECT string_agg(coalesce(nullif(o->>'rejection_reason',''),nullif(o->>'rejectionReason','')),' · ') INTO message
 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.portal_offers)='array' THEN NEW.portal_offers ELSE '[]'::jsonb END) o WHERE o->>'status' IN ('rejected','error');
 IF message IS NOT NULL OR (TG_OP='UPDATE' AND NEW.last_event_at IS DISTINCT FROM OLD.last_event_at) THEN
  PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal,coalesce(op,'publish'),false,coalesce(message,NEW.last_error),'MODERATION_REJECTED');
 END IF;
ELSIF NEW.status IN ('published','in_feed','withdrawn') AND NEW.last_error IS NULL THEN
 PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal,coalesce(op,'publish'),true);
END IF;
RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Portal alert listing skipped (SQLSTATE %)',SQLSTATE; RETURN NEW;
END $$;
CREATE TRIGGER portal_alert_listing AFTER INSERT OR UPDATE OF status,last_error,portal_offers ON public.portal_listings FOR EACH ROW EXECUTE FUNCTION public.portal_alert_listing_trigger();
CREATE OR REPLACE FUNCTION public.portal_alert_partner_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE message text;
BEGIN
IF NEW.environment<>'live' THEN RETURN NEW; END IF;
IF NEW.status='rejected' THEN
 SELECT string_agg(value->>'message',' · ') INTO message FROM jsonb_array_elements(NEW.reasons);
 PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal,'publish',false,message,'MODERATION_REJECTED');
ELSIF NEW.status='published' THEN PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal,'publish',true); END IF;
RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Portal alert partner skipped (SQLSTATE %)',SQLSTATE; RETURN NEW;
END $$;
CREATE TRIGGER portal_alert_partner AFTER INSERT OR UPDATE OF status,reasons ON public.partner_api_publications FOR EACH ROW EXECUTE FUNCTION public.portal_alert_partner_trigger();
CREATE OR REPLACE FUNCTION public.reconcile_portal_alerts() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p record;
BEGIN
FOR p IN
 SELECT pub.organization_id,pub.property_id,pub.portal_key,pub.enabled,pub.status,pub.last_error,prop.status AS property_status,prop.deleted_at,prop.publish_status,i.status AS connection_status,pub.alert_temporary,pub.alert_since,pub.alert_operation,pub.alert_message,latest.success AS latest_success,latest.created_at AS latest_at,
 EXISTS(SELECT 1 FROM portal_listings l WHERE l.organization_id=pub.organization_id AND l.property_id=pub.property_id AND l.portal=pub.portal_key AND l.status='error' AND l.last_error IS NOT NULL) AS listing_error
 FROM portal_publications pub JOIN properties prop ON prop.id=pub.property_id AND prop.organization_id=pub.organization_id
 LEFT JOIN portal_integrations i ON i.organization_id=pub.organization_id AND i.portal_key=pub.portal_key
 LEFT JOIN LATERAL(SELECT l.success,l.created_at FROM portal_operation_logs l WHERE l.organization_id=pub.organization_id AND l.property_id=pub.property_id AND l.portal=pub.portal_key AND l.operation IN ('publish','update','republish','sync','activate','withdraw') ORDER BY l.created_at DESC,l.id DESC LIMIT 1) latest ON true
 WHERE pub.enabled OR pub.alert_error_key IS NOT NULL
LOOP
 BEGIN
 IF ((NOT p.enabled OR p.property_status<>'active' OR p.deleted_at IS NOT NULL) AND coalesce(p.alert_operation,'')<>'withdraw') THEN
  PERFORM public.record_portal_alert(p.organization_id,p.property_id,p.portal_key,'publish',true);
 ELSIF p.latest_success AND p.latest_at>=p.alert_since AND p.status IN ('published','in_feed') AND p.last_error IS NULL AND NOT p.listing_error THEN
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
END $$;
REVOKE ALL ON FUNCTION public.reconcile_portal_alerts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_portal_alerts() TO service_role;