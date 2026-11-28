CREATE OR REPLACE FUNCTION public.portal_alert_publication_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE latest record;
BEGIN
IF NOT NEW.enabled THEN
 PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal_key,'publish',true);
ELSIF NEW.status IN ('published','in_feed') AND NEW.last_error IS NULL AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status OR OLD.last_error IS DISTINCT FROM NEW.last_error) THEN
 IF NOT EXISTS(SELECT 1 FROM public.portal_listings WHERE organization_id=NEW.organization_id AND property_id=NEW.property_id AND portal=NEW.portal_key AND status='error' AND last_error IS NOT NULL) THEN
  PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal_key,'publish',true);
 END IF;
ELSIF NEW.status='error' AND NEW.last_error IS NOT NULL AND (TG_OP='INSERT' OR OLD.last_error IS DISTINCT FROM NEW.last_error OR OLD.status IS DISTINCT FROM NEW.status) THEN
 -- Complete transport diagnostics are authoritative; a state-only write must not guess HTTP classification.
 IF NEW.alert_message IS NOT NULL AND position(NEW.alert_message IN public.portal_alert_safe_text(NEW.last_error))>0 THEN
  PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal_key,coalesce(NEW.alert_operation,'publish'),false,NEW.last_error,CASE WHEN NEW.alert_temporary THEN 'TEMPORARY' ELSE 'ACTION_ERROR' END);
 ELSE
  SELECT operation,error_code,http_status INTO latest FROM public.portal_operation_logs WHERE organization_id=NEW.organization_id AND property_id=NEW.property_id AND portal=NEW.portal_key AND NOT success AND error_message=NEW.last_error AND created_at>=now()-interval '5 minutes' ORDER BY created_at DESC,id DESC LIMIT 1;
  IF FOUND THEN
   PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal_key,latest.operation,false,NEW.last_error,latest.error_code,latest.http_status);
  ELSIF NEW.last_error ~* 'valid|configur|lipse|lips.|obligator|maximum|prea multe|deconect|conectat|nepublicat|token|401|403|c.mp|datele|temporar|timeout|timed out|network|fetch failed|5[0-9]{2}' THEN
   PERFORM public.record_portal_alert(NEW.organization_id,NEW.property_id,NEW.portal_key,coalesce(NEW.alert_operation,'publish'),false,NEW.last_error);
  END IF;
 END IF;
END IF;
RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Portal alert publication skipped (SQLSTATE %)',SQLSTATE; RETURN NEW;
END $$;