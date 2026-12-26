-- AL1 — alocarea la ansamblu nu mai pune la coadă anunțuri deja alocate sau deja în așteptare.
-- Workerul și celelalte operații (withdraw, republish, remove, development_portal_jobs) rămân neschimbate.

-- Din lista primită rămân, în aceeași ordine, anunțurile fără copie neștearsă în ansamblu și
-- care nu așteaptă într-o comandă de alocare deschisă a aceluiași ansamblu. Rulează cu drepturile
-- proprietarului fiindcă apelantul nu vede comenzile colegilor; verifică singură dreptul de editare.
CREATE OR REPLACE FUNCTION public.development_clone_new_ids(_development_id uuid, _property_ids uuid[])
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE kept uuid[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_development(_development_id, true) THEN
    RAISE EXCEPTION 'Nu ai drepturi să editezi acest ansamblu.' USING ERRCODE='42501';
  END IF;
  SELECT array_agg(u.x ORDER BY u.o) INTO kept
    FROM unnest(coalesce(_property_ids,'{}')) WITH ORDINALITY u(x,o)
   WHERE NOT EXISTS (SELECT 1 FROM public.properties c
                      WHERE c.cloned_from_property_id = u.x AND c.development_id = _development_id AND c.deleted_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.development_clone_jobs j
                      WHERE j.development_id = _development_id AND j.operation = 'clone' AND j.status IN ('queued','running')
                        AND u.x = ANY (j.property_ids[j.processed + 1:]));
  RETURN coalesce(kept, '{}');
END $function$;
REVOKE ALL ON FUNCTION public.development_clone_new_ids(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.development_clone_new_ids(uuid, uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.start_development_clone_job(_development_id uuid, _property_ids uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); org uuid; ids uuid[]; jid uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Neautentificat.' USING ERRCODE='42501'; END IF;
  IF NOT public.can_access_development(_development_id, true) THEN RAISE EXCEPTION 'Nu ai drepturi să editezi acest ansamblu.' USING ERRCODE='42501'; END IF;
  SELECT organization_id INTO org FROM public.developments WHERE id=_development_id AND deleted_at IS NULL;
  IF org IS NULL THEN RAISE EXCEPTION 'Ansamblu inaccesibil' USING ERRCODE='42501'; END IF;
  SELECT array_agg(x ORDER BY first) INTO ids FROM (SELECT x, min(o) first FROM unnest(coalesce(_property_ids,'{}')) WITH ORDINALITY u(x,o) GROUP BY x) s;
  IF ids IS NULL THEN RAISE EXCEPTION 'Nu ai selectat anunțuri.' USING ERRCODE='22023'; END IF;
  IF array_length(ids,1) > 200 THEN RAISE EXCEPTION 'Maximum 200 de anunțuri pe operație.' USING ERRCODE='22023'; END IF;
  IF (SELECT count(*) FROM public.properties p WHERE p.id=ANY(ids) AND p.organization_id=org AND p.deleted_at IS NULL) <> array_length(ids,1) THEN
    RAISE EXCEPTION 'Unele anunțuri nu sunt accesibile sau sunt din altă agenție.' USING ERRCODE='42501';
  END IF;
  -- AL1: o singură pornire pe ansamblu la un moment dat; a doua vede comanda primei.
  PERFORM pg_advisory_xact_lock(hashtextextended('development_clone_start:' || _development_id::text, 0));
  ids := public.development_clone_new_ids(_development_id, ids);
  IF coalesce(array_length(ids,1), 0) = 0 THEN
    RAISE EXCEPTION 'Toate anunțurile selectate sunt deja în ansamblu sau în curs de alocare.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.development_clone_jobs(organization_id, development_id, requested_by, property_ids, total)
    VALUES (org, _development_id, uid, ids, array_length(ids,1)) RETURNING id INTO jid;
  PERFORM public.development_clone_kick();
  RETURN jid;
END $function$;

-- Curățare o singură dată: comenzile de alocare deschise, fără blocare activă și fără element în lucru,
-- în care tot ce a rămas are deja copie în ansamblu sau așteaptă într-o comandă mai veche, deschisă,
-- a aceluiași ansamblu. Se închid fără notificare; `processed` și `result` rămân.
UPDATE public.development_clone_jobs j
   SET status = 'done', finished_at = now(), locked_until = NULL
 WHERE j.operation = 'clone' AND j.status IN ('queued','running')
   AND (j.locked_until IS NULL OR j.locked_until < now())
   AND j.current_item IS NULL
   AND j.processed < cardinality(j.property_ids)
   AND NOT EXISTS (
     SELECT 1 FROM unnest(j.property_ids[j.processed + 1:]) AS r(pid)
      WHERE NOT EXISTS (SELECT 1 FROM public.properties c
                         WHERE c.cloned_from_property_id = r.pid AND c.development_id = j.development_id AND c.deleted_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM public.development_clone_jobs o
                         WHERE o.development_id = j.development_id AND o.operation = 'clone' AND o.status IN ('queued','running')
                           AND (o.created_at, o.id) < (j.created_at, j.id)
                           AND r.pid = ANY (o.property_ids[o.processed + 1:])));

SELECT public.development_clone_kick();