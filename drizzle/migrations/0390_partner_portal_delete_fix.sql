CREATE OR REPLACE FUNCTION public.partner_portal_is_builtin(_slug text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
 SELECT _slug = ANY(ARRAY['clickimob','imobli','imobiliaremilitari','locuit','bazaruldecase','imobiliareplus','imove','properstar','lacheie','imospot','mvaimobiliare','imo24','vrexa','homezz','zonata','homedirect','vumsi','ofera','homepitch','imobiliare_ro','storia','zup','housera','olx_direct','olx','publi24','romimo','imopedia','primulanunt','vdi','facebook_catalog'])
$$;

-- Same body as before; only the first line changed: while delete_partner_portal removes a
-- SuperAdmin-created portal, its development selections go without queueing portal work.
CREATE OR REPLACE FUNCTION public.development_portal_selection_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE did uuid; key text; active boolean; org uuid; ids uuid[]; BEGIN
 IF TG_OP='DELETE' AND current_setting('habitoo.portal_delete',true)='on' AND public.is_superadmin() AND NOT public.partner_portal_is_builtin(OLD.portal_key) THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND NEW.enabled=OLD.enabled THEN RETURN NEW;END IF;
 IF TG_OP='DELETE' THEN did:=OLD.development_id;key:=OLD.portal_key;active:=false; ELSE did:=NEW.development_id;key:=NEW.portal_key;active:=NEW.enabled;END IF;
 IF auth.uid() IS NULL OR NOT public.can_access_development(did,true) THEN RAISE EXCEPTION 'Nu ai drepturi să editezi acest ansamblu.' USING ERRCODE='42501';END IF;
 SELECT organization_id INTO org FROM public.developments WHERE id=did FOR UPDATE;
 IF TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM public.development_portal_jobs j WHERE j.development_id=did AND j.status='queued' AND j.requested_by=auth.uid() AND j.batch_transaction=pg_current_xact_id()::text AND j.changes @> jsonb_build_array(jsonb_build_object('portal_key',key,'enabled',active))) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.development_portal_jobs WHERE development_id=did AND status IN ('queued','running')) OR EXISTS(SELECT 1 FROM public.development_clone_jobs WHERE development_id=did AND operation<>'clone' AND status IN ('queued','running')) THEN RAISE EXCEPTION 'O operație este deja în curs pentru acest ansamblu.';END IF;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO ids FROM public.properties WHERE development_id=did AND organization_id=org AND deleted_at IS NULL;
 INSERT INTO public.development_portal_jobs(organization_id,development_id,portal_key,enabled,requested_by,property_ids,total) VALUES(org,did,key,active,auth.uid(),ids,cardinality(ids));
 IF key='storia' AND current_setting('habitoo.storia_selection',true) IS DISTINCT FROM 'on' THEN PERFORM public.request_storia_development(did,NOT active);END IF;
 PERFORM public.partner_api_enqueue_sync(ARRAY[org]);PERFORM public.development_clone_kick();RETURN coalesce(NEW,OLD);END $function$;