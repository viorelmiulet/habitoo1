CREATE OR REPLACE FUNCTION public.record_portal_alert(_org uuid,_property uuid,_portal text,_operation text,_success boolean,_message text DEFAULT NULL,_code text DEFAULT NULL,_http integer DEFAULT NULL,_name text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pub public.portal_publications; kind text; fingerprint text; recipient uuid; label text; since_at timestamptz; safe_message text; prop record; rejection text;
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
UPDATE public.portal_publications SET alert_error_key=fingerprint,alert_since=since_at,alert_operation=_operation,alert_temporary=(kind='temporary'),alert_message=safe_message,alert_last_at=CASE WHEN pub.alert_error_key IS DISTINCT FROM fingerprint OR pub.alert_message IS DISTINCT FROM safe_message THEN now() ELSE coalesce(pub.alert_last_at,now()) END WHERE id=pub.id;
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