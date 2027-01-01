-- PB2: coada de publicare și retragere în grup — dreaptă între agenții, fără dubluri, cu retragerile din feed în lot.
-- Numai funcții și un index; niciun rând existent nu este schimbat. Versiunea publicată apelează aceleași funcții
-- cu aceleași argumente și primește aceleași câmpuri (plus câteva noi).

CREATE INDEX IF NOT EXISTS portal_bulk_items_pending_pair_idx
  ON public.portal_bulk_items (property_id, portal_key) WHERE status IN ('queued','running');

-- Numărătorile unui lot, dintr-o singură citire. `_started = false` lasă un lot neînceput «în așteptare».
CREATE OR REPLACE FUNCTION public.portal_bulk_refresh_job(_job uuid, _started boolean DEFAULT true)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.portal_bulk_jobs j SET
    done = c.done,
    failed = c.failed,
    status = CASE WHEN c.pending = 0 THEN 'done' WHEN _started OR j.status = 'running' THEN 'running' ELSE j.status END,
    started_at = CASE WHEN _started THEN coalesce(j.started_at, now()) ELSE j.started_at END,
    finished_at = CASE WHEN c.pending = 0 THEN coalesce(j.finished_at, now()) ELSE NULL END
  FROM (SELECT count(*) FILTER (WHERE status IN ('ok','skipped')) AS done,
               count(*) FILTER (WHERE status = 'failed') AS failed,
               count(*) FILTER (WHERE status IN ('queued','running')) AS pending
          FROM public.portal_bulk_items WHERE job_id = _job) c
  WHERE j.id = _job;
$$;

-- Pornirea unui lot. Aceeași cerere aflată deja în așteptare nu se adaugă din nou (se leagă de cea existentă);
-- o cerere opusă mai nouă o înlocuiește pe cea veche, neîncepută.
CREATE OR REPLACE FUNCTION public.start_portal_bulk_job(_org uuid, _requested_by uuid, _accepted jsonb, _skipped jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _job uuid; _a integer; _s integer := jsonb_array_length(coalesce(_skipped,'[]'));
  _fresh jsonb; _linked integer; _linked_jobs uuid[]; _replaced integer := 0; _old_jobs uuid[]; _j uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('portal_bulk_start:' || _org::text, 0));
  PERFORM public.close_stale_portal_bulk_jobs(_org);

  WITH w AS (
    SELECT DISTINCT ON (x.property_id, x.portal_key) x.property_id, x.portal_key, x.enabled, x.promoted
      FROM jsonb_to_recordset(coalesce(_accepted,'[]')) AS x(property_id uuid, portal_key text, enabled boolean, promoted boolean)
      JOIN public.properties pr ON pr.id = x.property_id AND pr.organization_id = _org
  ), m AS (
    SELECT w.*, p.id AS pending_id, p.job_id AS pending_job, p.enabled AS pending_enabled
      FROM w LEFT JOIN LATERAL (
        SELECT i.id, i.job_id, i.enabled
          FROM public.portal_bulk_items i
          JOIN public.portal_bulk_jobs j ON j.id = i.job_id AND j.organization_id = _org
         WHERE i.property_id = w.property_id AND i.portal_key = w.portal_key AND i.status IN ('queued','running')
         ORDER BY i.created_at DESC, i.id DESC LIMIT 1) p ON true
  )
  SELECT
    coalesce(jsonb_agg(jsonb_build_object('property_id', property_id, 'portal_key', portal_key, 'enabled', enabled, 'promoted', promoted))
             FILTER (WHERE pending_id IS NULL OR pending_enabled IS DISTINCT FROM enabled), '[]'::jsonb),
    count(*) FILTER (WHERE pending_id IS NOT NULL AND pending_enabled IS NOT DISTINCT FROM enabled),
    coalesce(array_agg(DISTINCT pending_job) FILTER (WHERE pending_id IS NOT NULL AND pending_enabled IS NOT DISTINCT FROM enabled), '{}'::uuid[])
  INTO _fresh, _linked, _linked_jobs FROM m;

  WITH gone AS (
    UPDATE public.portal_bulk_items i
       SET status = 'skipped', message = 'Înlocuită de o cerere mai nouă.', finished_at = now(), locked_until = NULL
      FROM jsonb_to_recordset(_fresh) AS f(property_id uuid, portal_key text, enabled boolean), public.portal_bulk_jobs j
     WHERE j.id = i.job_id AND j.organization_id = _org
       AND i.property_id = f.property_id AND i.portal_key = f.portal_key AND i.enabled IS DISTINCT FROM f.enabled
       AND i.status = 'queued' AND i.attempts = 0 AND (i.locked_until IS NULL OR i.locked_until < now())
    RETURNING i.job_id)
  SELECT count(*), coalesce(array_agg(DISTINCT job_id), '{}'::uuid[]) INTO _replaced, _old_jobs FROM gone;
  FOREACH _j IN ARRAY _old_jobs LOOP PERFORM public.portal_bulk_refresh_job(_j, false); END LOOP;

  _a := jsonb_array_length(_fresh);
  IF _a + _s = 0 AND _linked > 0 THEN
    RETURN jsonb_build_object('job_id', _linked_jobs[1], 'queued', 0, 'skipped', 0,
      'linked', _linked, 'linked_jobs', to_jsonb(_linked_jobs), 'replaced', _replaced);
  END IF;

  INSERT INTO public.portal_bulk_jobs (organization_id, requested_by, total, done, status, finished_at)
  VALUES (_org, _requested_by, _a + _s, _s, CASE WHEN _a = 0 THEN 'done' ELSE 'queued' END, CASE WHEN _a = 0 THEN now() END)
  RETURNING id INTO _job;
  INSERT INTO public.portal_bulk_items (job_id, property_id, portal_key, enabled, promoted)
  SELECT _job, x.property_id, x.portal_key, x.enabled, x.promoted
    FROM jsonb_to_recordset(_fresh) AS x(property_id uuid, portal_key text, enabled boolean, promoted boolean)
  ON CONFLICT (job_id, property_id, portal_key) DO NOTHING;
  INSERT INTO public.portal_bulk_items (job_id, property_id, portal_key, enabled, promoted, status, message, finished_at)
  SELECT _job, x.property_id, x.portal_key, x.enabled, x.promoted, 'skipped', x.message, now()
    FROM jsonb_to_recordset(coalesce(_skipped,'[]')) AS x(property_id uuid, portal_key text, enabled boolean, promoted boolean, message text)
    JOIN public.properties pr ON pr.id = x.property_id AND pr.organization_id = _org
  ON CONFLICT (job_id, property_id, portal_key) DO NOTHING;
  IF _a > 0 THEN PERFORM public.portal_bulk_arm(); END IF;
  RETURN jsonb_build_object('job_id', _job, 'queued', _a, 'skipped', _s,
    'linked', _linked, 'linked_jobs', to_jsonb(_linked_jobs), 'replaced', _replaced);
END; $$;

-- Rândul lucrătorului: câte un anunț de la fiecare agenție, pe rând. Un anunț aflat în lucru nu se ia a doua oară.
CREATE OR REPLACE FUNCTION public.portal_bulk_next(_limit integer)
RETURNS TABLE (job_id uuid, property_id uuid, organization_id uuid, requested_by uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH due AS (
    SELECT DISTINCT ON (i.property_id) i.job_id, i.property_id, j.organization_id, j.requested_by, i.created_at
      FROM public.portal_bulk_items i
      JOIN public.portal_bulk_jobs j ON j.id = i.job_id
     WHERE i.status IN ('queued','running')
       AND (i.locked_until IS NULL OR i.locked_until < now())
       AND (i.next_attempt_at IS NULL OR i.next_attempt_at <= now())
       AND j.requested_by IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.portal_bulk_items b
                        WHERE b.property_id = i.property_id AND b.status = 'running' AND b.locked_until > now())
     ORDER BY i.property_id, i.created_at, i.id
  ), ranked AS (
    SELECT d.*, row_number() OVER (PARTITION BY d.organization_id ORDER BY d.created_at, d.property_id) AS rn FROM due d
  )
  SELECT r.job_id, r.property_id, r.organization_id, r.requested_by
    FROM ranked r ORDER BY r.rn, r.created_at, r.property_id LIMIT greatest(_limit, 0);
$$;

-- Retragerea în lot de pe portalurile care citesc singure lista (feed și Partner API): bifa, jurnalul și curățarea
-- erorii, într-o singură tranzacție, fără apel extern. `_portals` = { cheie: nume afișat }.
CREATE OR REPLACE FUNCTION public.portal_bulk_withdraw_feed(_portals jsonb, _limit integer DEFAULT 2000)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _ids uuid[]; _n integer := 0; _changed integer := 0; _j uuid;
BEGIN
  _ids := ARRAY(
    SELECT d.id FROM (
      SELECT i.id, i.created_at, row_number() OVER (PARTITION BY j.organization_id ORDER BY i.created_at, i.id) AS rn
        FROM public.portal_bulk_items i
        JOIN public.portal_bulk_jobs j ON j.id = i.job_id
       WHERE i.status IN ('queued','running') AND i.enabled = false AND _portals ? i.portal_key
         AND (i.locked_until IS NULL OR i.locked_until < now())
         AND (i.next_attempt_at IS NULL OR i.next_attempt_at <= now())
         AND EXISTS (SELECT 1 FROM public.portal_connections c
                      WHERE c.organization_id = j.organization_id AND c.portal = i.portal_key AND c.activated)
    ) d ORDER BY d.rn, d.created_at, d.id LIMIT greatest(_limit, 0));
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

-- Progresul acțiunilor în grup pornite de un utilizator după `_since`: anunțuri gata și rezultatul pe portaluri.
CREATE OR REPLACE FUNCTION public.portal_bulk_activity(_org uuid, _user uuid, _since timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH it AS (
    SELECT i.property_id, i.portal_key, i.enabled, i.status, i.message, i.attempts, j.created_at AS job_created
      FROM public.portal_bulk_items i
      JOIN public.portal_bulk_jobs j ON j.id = i.job_id
     WHERE j.organization_id = _org AND j.requested_by = _user AND j.created_at > _since
  )
  SELECT jsonb_build_object(
    'latest', (SELECT max(job_created) FROM it),
    'directions', coalesce((SELECT jsonb_agg(d) FROM (
        SELECT enabled,
               count(DISTINCT property_id) AS total,
               count(DISTINCT property_id) FILTER (WHERE status IN ('queued','running')) AS pending,
               bool_or(status = 'running' OR attempts > 0 OR status IN ('ok','failed')) AS started
          FROM it GROUP BY enabled) d), '[]'::jsonb),
    'portals', coalesce((SELECT jsonb_agg(p) FROM (
        SELECT enabled, portal_key,
               count(*) FILTER (WHERE status = 'ok') AS ok,
               count(*) FILTER (WHERE status = 'failed') AS failed,
               count(*) FILTER (WHERE status = 'skipped') AS skipped,
               count(*) FILTER (WHERE status IN ('queued','running')) AS pending
          FROM it GROUP BY enabled, portal_key) p), '[]'::jsonb),
    'reasons', coalesce((SELECT jsonb_agg(r) FROM (
        SELECT enabled, portal_key, status, coalesce(message, '') AS message, count(*) AS count
          FROM it WHERE status IN ('failed','skipped')
         GROUP BY enabled, portal_key, status, coalesce(message, '')
         ORDER BY count(*) DESC, portal_key LIMIT 200) r), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.portal_bulk_refresh_job(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_portal_bulk_job(uuid, uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.portal_bulk_next(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.portal_bulk_withdraw_feed(jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.portal_bulk_activity(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_bulk_refresh_job(uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.start_portal_bulk_job(uuid, uuid, jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.portal_bulk_next(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.portal_bulk_withdraw_feed(jsonb, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.portal_bulk_activity(uuid, uuid, timestamptz) TO service_role;