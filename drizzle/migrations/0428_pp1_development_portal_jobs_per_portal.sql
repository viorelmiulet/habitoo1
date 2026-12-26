-- PP1 — operațiile de portal ale unui ansamblu se blochează pe portal, nu pe tot ansamblul.
-- Se schimbă numai: indexul (nu mai e unic pe ansamblu) și verificarea „operație în curs" din cele două căi
-- de schimbare a bifelor. Drepturile, eligibilitatea, notificările, reluarea și preluarea rămân neschimbate.

DROP INDEX IF EXISTS public.development_portal_jobs_active;
CREATE INDEX IF NOT EXISTS development_portal_jobs_open ON public.development_portal_jobs (development_id)
  WHERE status IN ('queued','running');

-- Portalul apare într-o operație în coadă sau în lucru a ansamblului. Portalurile unei operații se citesc
-- din `changes`, iar la operațiile vechi, fără `changes`, din `portal_key`.
CREATE OR REPLACE FUNCTION public.development_portal_busy(_development_id uuid, _portal_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.development_portal_jobs j
     WHERE j.development_id = _development_id AND j.status IN ('queued','running')
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(j.changes, jsonb_build_array(jsonb_build_object('portal_key', j.portal_key)))) v
                    WHERE v->>'portal_key' = _portal_key));
$$;
REVOKE ALL ON FUNCTION public.development_portal_busy(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.development_portal_busy(uuid, text) TO service_role;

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
 -- PP1: operațiile pe unități blochează în continuare tot ansamblul; o operație de portal blochează doar portalurile ei.
 IF EXISTS(SELECT 1 FROM public.development_clone_jobs WHERE development_id=did AND operation<>'clone' AND status IN ('queued','running')) THEN RAISE EXCEPTION 'O operație este deja în curs pentru acest ansamblu.';END IF;
 IF public.development_portal_busy(did,key) THEN RAISE EXCEPTION '%: O operație este deja în curs pe acest portal.',key;END IF;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO ids FROM public.properties WHERE development_id=did AND organization_id=org AND deleted_at IS NULL;
 INSERT INTO public.development_portal_jobs(organization_id,development_id,portal_key,enabled,requested_by,property_ids,total) VALUES(org,did,key,active,auth.uid(),ids,cardinality(ids));
 IF key='storia' AND current_setting('habitoo.storia_selection',true) IS DISTINCT FROM 'on' THEN PERFORM public.request_storia_development(did,NOT active);END IF;
 PERFORM public.partner_api_enqueue_sync(ARRAY[org]);PERFORM public.development_clone_kick();RETURN coalesce(NEW,OLD);END $function$;

CREATE OR REPLACE FUNCTION public.set_development_portal_selections(_development_id uuid, _actor_id uuid, _changes jsonb, _eligible_portals text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE org uuid; effective jsonb; ids uuid[]; jid uuid; c record; first_change jsonb; BEGIN
 IF _changes IS NULL OR jsonb_typeof(_changes)<>'array' THEN RAISE EXCEPTION 'Trimite între 1 și 50 de modificări.';END IF;
 IF jsonb_array_length(_changes) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Trimite între 1 și 50 de modificări.';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_changes) v WHERE jsonb_typeof(v)<>'object' OR coalesce(jsonb_typeof(v->'portal_key'),'null')<>'string' OR coalesce(v->>'portal_key','') !~ '^[a-z0-9][a-z0-9_-]{0,99}$' OR coalesce(jsonb_typeof(v->'enabled'),'null')<>'boolean') THEN RAISE EXCEPTION 'Modificări de portal invalide.';END IF;
 IF (SELECT count(DISTINCT v->>'portal_key') FROM jsonb_array_elements(_changes) v)<>jsonb_array_length(_changes) THEN RAISE EXCEPTION 'Un portal poate apărea o singură dată.';END IF;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',_actor_id,'role','authenticated')::text,true);PERFORM set_config('request.jwt.claim.sub',_actor_id::text,true);
 IF _actor_id IS NULL OR NOT public.can_access_development(_development_id,true) THEN RAISE EXCEPTION 'Nu ai drepturi să editezi acest ansamblu.' USING ERRCODE='42501';END IF;
 SELECT organization_id INTO org FROM public.developments WHERE id=_development_id AND deleted_at IS NULL FOR UPDATE;
 IF org IS NULL THEN RAISE EXCEPTION 'Ansamblu inaccesibil.';END IF;
 -- PP1: operațiile pe unități blochează în continuare tot ansamblul; o operație de portal blochează doar portalurile ei.
 IF EXISTS(SELECT 1 FROM public.development_clone_jobs WHERE development_id=_development_id AND operation<>'clone' AND status IN ('queued','running')) THEN RAISE EXCEPTION 'O operație este deja în curs pentru acest ansamblu.';END IF;
 FOR c IN SELECT * FROM jsonb_to_recordset(_changes) AS x(portal_key text,enabled boolean) LOOP
  IF public.development_portal_busy(_development_id,c.portal_key) THEN RAISE EXCEPTION '%: O operație este deja în curs pe acest portal.',c.portal_key;END IF;
 END LOOP;
 FOR c IN SELECT * FROM jsonb_to_recordset(_changes) AS x(portal_key text,enabled boolean) LOOP
  IF c.enabled AND NOT (c.portal_key=ANY(coalesce(_eligible_portals,'{}'::text[]))) THEN RAISE EXCEPTION '%: Portalul nu este eligibil pentru ansamblu.',c.portal_key;END IF;
 END LOOP;
 SELECT coalesce(jsonb_agg(v ORDER BY ord),'[]'::jsonb) INTO effective FROM jsonb_array_elements(_changes) WITH ORDINALITY AS x(v,ord)
 WHERE coalesce((SELECT s.enabled FROM public.development_portal_selections s WHERE s.development_id=_development_id AND s.portal_key=v->>'portal_key'),false) IS DISTINCT FROM (v->>'enabled')::boolean;
 IF jsonb_array_length(effective)=0 THEN RETURN jsonb_build_object('ok',true,'jobId',NULL,'changes',effective);END IF;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO ids FROM public.properties WHERE development_id=_development_id AND organization_id=org AND deleted_at IS NULL;
 first_change:=effective->0;
 INSERT INTO public.development_portal_jobs(organization_id,development_id,portal_key,enabled,requested_by,property_ids,total,changes,batch_transaction)
 VALUES(org,_development_id,first_change->>'portal_key',(first_change->>'enabled')::boolean,_actor_id,ids,cardinality(ids),effective,pg_current_xact_id()::text) RETURNING id INTO jid;
 FOR c IN SELECT * FROM jsonb_to_recordset(effective) AS x(portal_key text,enabled boolean) LOOP
  BEGIN
   INSERT INTO public.development_portal_selections(development_id,portal_key,enabled) VALUES(_development_id,c.portal_key,c.enabled) ON CONFLICT(development_id,portal_key) DO UPDATE SET enabled=EXCLUDED.enabled;
   IF c.portal_key='storia' THEN PERFORM public.request_storia_development(_development_id,NOT c.enabled);END IF;
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION '%: %',c.portal_key,SQLERRM; END;
 END LOOP;
 PERFORM public.partner_api_enqueue_sync(ARRAY[org]);PERFORM public.development_clone_kick();
 RETURN jsonb_build_object('ok',true,'jobId',jid,'changes',effective);END $function$;
