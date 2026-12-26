-- PP3 — reluarea unităților rămase nebifate pe un portal al ansamblului.
-- Numai funcții noi; nimic nu este pornit, bifat, retras sau închis de această migrare.

-- Unitățile ansamblului care mai trebuie trimise pe portal: neșterse, neretrase, cu stare activă și nebifate pe el.
CREATE OR REPLACE FUNCTION public.development_portal_remaining_units(_development_id uuid, _portal_key text)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(p.id ORDER BY p.id), '{}'::uuid[])
    FROM public.properties p
    JOIN public.developments d ON d.id = p.development_id AND d.organization_id = p.organization_id
   WHERE p.development_id = _development_id
     AND p.deleted_at IS NULL
     AND p.development_withdrawn_at IS NULL
     AND p.status::text IN ('active','reserved','negotiation')
     AND NOT EXISTS (SELECT 1 FROM public.portal_publications pp
                      WHERE pp.property_id = p.id AND pp.portal_key = _portal_key AND pp.enabled);
$$;
REVOKE ALL ON FUNCTION public.development_portal_remaining_units(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.development_portal_remaining_units(uuid, text) TO service_role;

-- Numărul unităților rămase pe fiecare portal bifat la ansamblu (fără portalurile doar cu ansamblu).
CREATE OR REPLACE FUNCTION public.development_portal_remaining(_development_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_object_agg(s.portal_key, cardinality(public.development_portal_remaining_units(_development_id, s.portal_key))), '{}'::jsonb)
    FROM public.development_portal_selections s
   WHERE s.development_id = _development_id AND s.enabled
     AND NOT (s.portal_key = ANY(public.development_parent_only_portals()));
$$;
REVOKE ALL ON FUNCTION public.development_portal_remaining(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.development_portal_remaining(uuid) TO service_role;

-- Pornește o operație de publicare numai pentru unitățile rămase. Aceleași verificări și aceeași ordine ca
-- `set_development_portal_selections`; bifa ansamblului nu este scrisă, iar Storia nu este solicitată din nou.
CREATE OR REPLACE FUNCTION public.resume_development_portal_units(_development_id uuid, _actor_id uuid, _portal_key text, _eligible_portals text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE org uuid; ids uuid[]; jid uuid; BEGIN
 IF coalesce(_portal_key,'') !~ '^[a-z0-9][a-z0-9_-]{0,99}$' THEN RAISE EXCEPTION 'Portal invalid.';END IF;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',_actor_id,'role','authenticated')::text,true);PERFORM set_config('request.jwt.claim.sub',_actor_id::text,true);
 IF _actor_id IS NULL OR NOT public.can_access_development(_development_id,true) THEN RAISE EXCEPTION 'Nu ai drepturi să editezi acest ansamblu.' USING ERRCODE='42501';END IF;
 SELECT organization_id INTO org FROM public.developments WHERE id=_development_id AND deleted_at IS NULL FOR UPDATE;
 IF org IS NULL THEN RAISE EXCEPTION 'Ansamblu inaccesibil.';END IF;
 IF EXISTS(SELECT 1 FROM public.development_clone_jobs WHERE development_id=_development_id AND operation<>'clone' AND status IN ('queued','running')) THEN RAISE EXCEPTION 'O operație este deja în curs pentru acest ansamblu.';END IF;
 IF public.development_portal_busy(_development_id,_portal_key) THEN RAISE EXCEPTION '%: O operație este deja în curs pe acest portal.',_portal_key;END IF;
 IF _portal_key=ANY(public.development_parent_only_portals()) THEN RAISE EXCEPTION '%: Pe acest portal se publică doar ansamblul, fără unități.',_portal_key;END IF;
 IF NOT (_portal_key=ANY(coalesce(_eligible_portals,'{}'::text[]))) THEN RAISE EXCEPTION '%: Portalul nu este eligibil pentru ansamblu.',_portal_key;END IF;
 IF NOT coalesce((SELECT s.enabled FROM public.development_portal_selections s WHERE s.development_id=_development_id AND s.portal_key=_portal_key),false) THEN RAISE EXCEPTION '%: Portalul nu este bifat la ansamblu.',_portal_key;END IF;
 ids:=public.development_portal_remaining_units(_development_id,_portal_key);
 IF cardinality(ids)=0 THEN RETURN jsonb_build_object('ok',true,'jobId',NULL,'total',0);END IF;
 INSERT INTO public.development_portal_jobs(organization_id,development_id,portal_key,enabled,requested_by,property_ids,total,changes)
 VALUES(org,_development_id,_portal_key,true,_actor_id,ids,cardinality(ids),jsonb_build_array(jsonb_build_object('portal_key',_portal_key,'enabled',true))) RETURNING id INTO jid;
 PERFORM public.development_clone_kick();
 RETURN jsonb_build_object('ok',true,'jobId',jid,'total',cardinality(ids));END $function$;
REVOKE ALL ON FUNCTION public.resume_development_portal_units(uuid, uuid, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resume_development_portal_units(uuid, uuid, text, text[]) TO service_role;