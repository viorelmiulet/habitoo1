-- PB3: fiecare agenție are propria coadă de publicare și retragere în grup, în tabelele existente.
-- Numai coloane, funcții și indecși; niciun rând existent nu este schimbat. Versiunea publicată nu folosește
-- funcțiile înlocuite aici (`portal_bulk_next`, `portal_bulk_withdraw_feed`, adăugate de PB2 și nepublicate).

-- Blocarea cozii unei agenții stă pe loturile ei: cine o lucrează, până când și când a fost lucrată ultima dată.
ALTER TABLE public.portal_bulk_jobs
  ADD COLUMN IF NOT EXISTS lease_worker uuid,
  ADD COLUMN IF NOT EXISTS lease_until timestamptz,
  ADD COLUMN IF NOT EXISTS worked_at timestamptz;
CREATE INDEX IF NOT EXISTS portal_bulk_jobs_lease_idx ON public.portal_bulk_jobs (organization_id, lease_until) WHERE lease_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS portal_bulk_jobs_worked_idx ON public.portal_bulk_jobs (organization_id, worked_at) WHERE worked_at IS NOT NULL;

DROP FUNCTION IF EXISTS public.portal_bulk_next(integer);
DROP FUNCTION IF EXISTS public.portal_bulk_withdraw_feed(jsonb, integer);

-- Ia în lucru cozile a cel mult `_limit` agenții, fără să treacă de `_max_active` agenții lucrate deodată pe tot
-- serverul. O agenție are o singură execuție: blocarea expiră singură după `_ttl_seconds`. Ordinea este rotația:
-- întâi agenția lucrată cel mai demult. `_only` cere o anumită agenție.
CREATE OR REPLACE FUNCTION public.portal_bulk_claim_agencies(_worker uuid, _limit integer, _ttl_seconds integer, _max_active integer, _only uuid DEFAULT NULL)
RETURNS TABLE (organization_id uuid, pending bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _room integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('portal_bulk_agencies', 0));
  SELECT least(greatest(_limit, 0), greatest(_max_active, 0) - count(DISTINCT j.organization_id))::integer INTO _room
    FROM public.portal_bulk_jobs j WHERE j.lease_until > now();
  IF _room <= 0 THEN RETURN; END IF;
  RETURN QUERY
  WITH due AS (
    SELECT j.organization_id AS org, count(*) AS pending, min(i.created_at) AS oldest,
           (array_agg(i.job_id ORDER BY i.created_at, i.id))[1] AS job_id
      FROM public.portal_bulk_items i
      JOIN public.portal_bulk_jobs j ON j.id = i.job_id
     WHERE i.status IN ('queued','running')
       AND (i.locked_until IS NULL OR i.locked_until < now())
       AND (i.next_attempt_at IS NULL OR i.next_attempt_at <= now())
       AND j.requested_by IS NOT NULL
       AND (_only IS NULL OR j.organization_id = _only)
     GROUP BY j.organization_id
  ), pick AS (
    SELECT d.org, d.pending, d.job_id
      FROM due d
     WHERE NOT EXISTS (SELECT 1 FROM public.portal_bulk_jobs l WHERE l.organization_id = d.org AND l.lease_until > now())
     ORDER BY (SELECT max(w.worked_at) FROM public.portal_bulk_jobs w WHERE w.organization_id = d.org AND w.worked_at IS NOT NULL) NULLS FIRST, d.oldest, d.org
     LIMIT _room
  ), held AS (
    UPDATE public.portal_bulk_jobs j
       SET lease_worker = _worker, lease_until = now() + make_interval(secs => greatest(_ttl_seconds, 1))
      FROM pick p WHERE j.id = p.job_id
    RETURNING j.organization_id AS org
  )
  SELECT p.org, p.pending FROM pick p JOIN held h ON h.org = p.org;
END; $$;

-- Prelungește blocarea; `false` = a expirat sau a fost preluată, deci execuția se oprește.
CREATE OR REPLACE FUNCTION public.portal_bulk_lease_renew(_org uuid, _worker uuid, _ttl_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.portal_bulk_jobs SET lease_until = now() + make_interval(secs => greatest(_ttl_seconds, 1))
   WHERE organization_id = _org AND lease_worker = _worker AND lease_until > now();
  RETURN FOUND;
END; $$;

-- Eliberează coada agenției și notează când a fost lucrată, pentru rotație.
CREATE OR REPLACE FUNCTION public.portal_bulk_lease_release(_org uuid, _worker uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.portal_bulk_jobs SET lease_until = NULL, lease_worker = NULL, worked_at = clock_timestamp()
   WHERE organization_id = _org AND lease_worker = _worker;
$$;

-- Următoarele anunțuri din coada unei agenții, în ordinea cererilor. Un anunț aflat în lucru nu se ia a doua oară.
CREATE OR REPLACE FUNCTION public.portal_bulk_next_agency(_org uuid, _limit integer)
RETURNS TABLE (job_id uuid, property_id uuid, organization_id uuid, requested_by uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT d.job_id, d.property_id, d.organization_id, d.requested_by FROM (
    SELECT DISTINCT ON (i.property_id) i.job_id, i.property_id, j.organization_id, j.requested_by, i.created_at
      FROM public.portal_bulk_items i
      JOIN public.portal_bulk_jobs j ON j.id = i.job_id
     WHERE j.organization_id = _org
       AND i.status IN ('queued','running')
       AND (i.locked_until IS NULL OR i.locked_until < now())
       AND (i.next_attempt_at IS NULL OR i.next_attempt_at <= now())
       AND j.requested_by IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.portal_bulk_items b
                        WHERE b.property_id = i.property_id AND b.status = 'running' AND b.locked_until > now())
     ORDER BY i.property_id, i.created_at, i.id) d
   ORDER BY d.created_at, d.property_id LIMIT greatest(_limit, 0);
$$;

-- Retragerea în lot de pe portalurile care citesc singure lista, numai din coada unei agenții.
CREATE OR REPLACE FUNCTION public.portal_bulk_withdraw_feed(_org uuid, _portals jsonb, _limit integer DEFAULT 2000)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _ids uuid[]; _n integer := 0; _changed integer := 0; _j uuid;
BEGIN
  _ids := ARRAY(
    SELECT i.id
      FROM public.portal_bulk_items i
      JOIN public.portal_bulk_jobs j ON j.id = i.job_id
     WHERE j.organization_id = _org
       AND i.status IN ('queued','running') AND i.enabled = false AND _portals ? i.portal_key
       AND (i.locked_until IS NULL OR i.locked_until < now())
       AND (i.next_attempt_at IS NULL OR i.next_attempt_at <= now())
       AND EXISTS (SELECT 1 FROM public.portal_connections c
                    WHERE c.organization_id = _org AND c.portal = i.portal_key AND c.activated)
     ORDER BY i.created_at, i.id LIMIT greatest(_limit, 0));
  _ids := ARRAY(
    SELECT i.id FROM public.portal_bulk_items i
     WHERE i.id = ANY(_ids) AND i.status IN ('queued','running') AND (i.locked_until IS NULL OR i.locked_until < now())
       FOR UPDATE SKIP LOCKED);
  IF coalesce(array_length(_ids, 1), 0) = 0 THEN RETURN jsonb_build_object('processed', 0, 'withdrawn', 0); END IF;

  WITH it AS (
    SELECT i.id, i.property_id, i.portal_key, j.organization_id AS org, j.requested_by AS actor,
           row_number() OVER (PARTITION BY i.property_id, i.portal_key ORDER BY i.created_at, i.id) AS k
      FROM public.portal_bulk_items i JOIN public.portal_bulk_jobs j ON j.id = i.job_id
     WHERE i.id = ANY(_ids)
  ), ch AS (
    UPDATE public.portal_publications p
       SET enabled = false, status = 'disabled', withdrawn_at = now(), promoted = false, last_error = NULL, updated_by = it.actor
      FROM it
     WHERE it.k = 1 AND p.organization_id = it.org AND p.property_id = it.property_id AND p.portal_key = it.portal_key AND p.enabled
    RETURNING p.organization_id AS org, p.property_id, p.portal_key, it.actor
  ), a AS (
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
    SELECT ch.org, ch.actor, 'portal.selection_disabled', 'portal_publications', ch.property_id,
           jsonb_build_object('portal', ch.portal_key, 'selected', true), jsonb_build_object('portal', ch.portal_key, 'selected', false), ch.actor
      FROM ch RETURNING 1
  ), l AS (
    INSERT INTO public.portal_operation_logs (organization_id, portal, operation, success, property_id, actor_id)
    SELECT ch.org, ch.portal_key, 'deselect', true, ch.property_id, ch.actor FROM ch RETURNING 1
  ), pl AS (
    UPDATE public.portal_listings x
       SET last_error = NULL, status = CASE WHEN x.status IN ('error','pending') THEN 'withdrawn' ELSE x.status END
      FROM ch WHERE x.organization_id = ch.org AND x.property_id = ch.property_id AND x.portal = ch.portal_key
    RETURNING 1
  ), fin AS (
    UPDATE public.portal_bulk_items i
       SET status = 'ok', attempts = i.attempts + 1, locked_until = NULL, next_attempt_at = NULL, finished_at = now(),
           message = CASE WHEN it.k = 1 AND EXISTS (SELECT 1 FROM ch WHERE ch.property_id = it.property_id AND ch.portal_key = it.portal_key)
                          THEN coalesce(_portals ->> it.portal_key, it.portal_key) || ': oferta nu mai apare în feed și portalul o arhivează.'
                          ELSE 'Era deja retras.' END
      FROM it WHERE i.id = it.id
    RETURNING (i.message <> 'Era deja retras.') AS changed
  )
  SELECT count(*), count(*) FILTER (WHERE changed) INTO _n, _changed FROM fin;

  FOR _j IN SELECT DISTINCT i.job_id FROM public.portal_bulk_items i WHERE i.id = ANY(_ids) LOOP
    PERFORM public.portal_bulk_refresh_job(_j, true);
  END LOOP;
  RETURN jsonb_build_object('processed', _n, 'withdrawn', _changed);
END; $$;

REVOKE ALL ON FUNCTION public.portal_bulk_claim_agencies(uuid, integer, integer, integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.portal_bulk_lease_renew(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.portal_bulk_lease_release(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.portal_bulk_next_agency(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.portal_bulk_withdraw_feed(uuid, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_bulk_claim_agencies(uuid, integer, integer, integer, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.portal_bulk_lease_renew(uuid, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.portal_bulk_lease_release(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.portal_bulk_next_agency(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.portal_bulk_withdraw_feed(uuid, jsonb, integer) TO service_role;

-- Coada publicărilor obișnuite: portalurile intrau deja pe rând, dar în interiorul unui portal joburile se luau
-- strict după vechime, deci o agenție cu multe joburi o ținea pe loc pe alta. Rândul agențiilor se ține pe portal.
ALTER TABLE public.portal_publish_fairness ADD COLUMN IF NOT EXISTS agency_turns jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.claim_portal_publish_jobs(_limit integer, _lease_seconds integer, _exclude_portals text[] DEFAULT NULL::text[])
 RETURNS SETOF portal_publish_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE pending record; expired record; chosen public.portal_publish_jobs; p record; n integer:=0; progress boolean; lease interval:=make_interval(secs=>greatest(_lease_seconds,1));
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('portal_publish_claim_fair'));
 FOR expired IN SELECT * FROM public.portal_publish_jobs WHERE status='running' AND cancelled_at IS NULL AND locked_at<now()-lease AND attempts>=3 FOR UPDATE SKIP LOCKED LOOP
  UPDATE public.portal_publish_jobs SET status='error',locked_at=NULL,claim_token=NULL,result_ok=false,result_action='blocked',result_message='Publicarea s-a oprit de 3 ori fără rezultat; jobul a fost închis. Reia actualizarea.',finished_at=now() WHERE id=expired.id;
  INSERT INTO public.portal_operation_logs(organization_id,property_id,portal,actor_id,operation,success,error_code,error_message) VALUES(expired.organization_id,expired.property_id,expired.portal_key,expired.requested_by,expired.operation,false,'TIMEOUT','Publicarea s-a oprit de 3 ori fără rezultat; jobul a fost închis. Reia actualizarea.');
 END LOOP;
 UPDATE public.portal_publish_jobs SET status='queued',locked_at=NULL,claim_token=NULL WHERE status='running' AND cancelled_at IS NULL AND locked_at<now()-lease AND attempts<3;
 FOR pending IN SELECT * FROM public.portal_publish_jobs WHERE status IN ('done','error') AND cancelled_at IS NULL AND contact_update_requested_by IS NOT NULL FOR UPDATE SKIP LOCKED LOOP
  PERFORM public.enqueue_portal_contact_update(pending.organization_id,pending.property_id,pending.portal_key,pending.contact_update_requested_by,pending.superadmin,greatest(coalesce(pending.followup_at,now()),now()));
  UPDATE public.portal_publish_jobs SET contact_update_requested_by=NULL,followup_at=NULL WHERE id=pending.id;
 END LOOP;
 INSERT INTO public.portal_publish_fairness(portal_key) SELECT DISTINCT portal_key FROM public.portal_publish_jobs WHERE status='queued' ON CONFLICT DO NOTHING;
 LOOP
  progress:=false;
  FOR p IN SELECT f.portal_key, f.agency_turns FROM public.portal_publish_fairness f WHERE EXISTS(SELECT 1 FROM public.portal_publish_jobs j WHERE j.portal_key=f.portal_key AND j.status='queued' AND j.cancelled_at IS NULL AND j.next_attempt_at<=now()) AND (_exclude_portals IS NULL OR NOT (f.portal_key = ANY(_exclude_portals))) ORDER BY f.last_claimed_at,f.portal_key LOOP
   IF n>=greatest(_limit,0) THEN RETURN; END IF;
   IF p.portal_key IN ('imobiliare_ro','vdi') AND EXISTS(SELECT 1 FROM public.portal_relay_health WHERE id AND paused_until IS NOT NULL) THEN CONTINUE; END IF;
   IF (SELECT count(*) FROM public.portal_publish_jobs WHERE portal_key=p.portal_key AND status='running' AND cancelled_at IS NULL AND locked_at>=now()-lease)>=2 THEN CONTINUE; END IF;
   -- PB3: în interiorul unui portal, agențiile intră pe rând; în coada unei agenții rămâne ordinea veche.
   SELECT j.* INTO chosen FROM public.portal_publish_jobs j WHERE j.id=(
     SELECT c.id FROM (
       SELECT DISTINCT ON (q.organization_id) q.id, q.organization_id, q.next_attempt_at, q.created_at
         FROM public.portal_publish_jobs q
        WHERE q.portal_key=p.portal_key AND q.status='queued' AND q.cancelled_at IS NULL AND q.next_attempt_at<=now()
        ORDER BY q.organization_id, q.next_attempt_at, q.created_at, q.id) c
      ORDER BY coalesce((p.agency_turns->>c.organization_id::text)::double precision,0), c.next_attempt_at, c.created_at, c.id LIMIT 1)
    FOR UPDATE SKIP LOCKED;
   IF NOT FOUND THEN CONTINUE; END IF;
   UPDATE public.portal_publish_jobs SET status='running',locked_at=now(),claim_token=gen_random_uuid(),attempts=attempts+1 WHERE id=chosen.id RETURNING * INTO chosen;
   UPDATE public.portal_publish_fairness SET last_claimed_at=clock_timestamp(), agency_turns=agency_turns||jsonb_build_object(chosen.organization_id::text, extract(epoch from clock_timestamp())) WHERE portal_key=p.portal_key;
   RETURN NEXT chosen; n:=n+1; progress:=true;
  END LOOP;
  EXIT WHEN NOT progress OR n>=greatest(_limit,0);
 END LOOP;
END; $function$;
