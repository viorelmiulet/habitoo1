-- BF2: the agent's latest choice wins over an active publication job.
-- Additive: four nullable columns, one new enqueue function (the old one becomes a wrapper
-- with the same signature, return type and grants), two queue triggers and one publication guard.
-- mvaimobiliare keeps its own mechanism (mva_withdraw_*) and is skipped everywhere below.

ALTER TABLE public.portal_publish_jobs
  ADD COLUMN IF NOT EXISTS next_choice_enabled boolean,
  ADD COLUMN IF NOT EXISTS next_choice_by uuid,
  ADD COLUMN IF NOT EXISTS next_choice_at timestamptz,
  ADD COLUMN IF NOT EXISTS next_choice_job jsonb;
COMMENT ON COLUMN public.portal_publish_jobs.next_choice_enabled IS 'BF2: the agent''s newer choice for this portal, made while this job was running; the follow-up job starts once when the job ends.';

CREATE OR REPLACE FUNCTION public.start_portal_publish_jobs_detailed(_org uuid, _property uuid, _actor uuid, _superadmin boolean, _sync_existing boolean, _jobs jsonb, _deselect_now boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _keys text[] := '{}'; _off text[] := '{}'; _covered text[] := '{}'; _busy text[] := '{}';
        _replaced text[] := '{}'; _later_off text[] := '{}'; _later_on text[] := '{}'; r record;
BEGIN
  PERFORM 1 FROM public.properties WHERE id = _property AND organization_id = _org FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'property not in organization'; END IF;
  PERFORM 1 FROM public.portal_publications pp
   WHERE pp.organization_id = _org AND pp.property_id = _property
     AND pp.portal_key IN (SELECT x.portal_key FROM jsonb_to_recordset(coalesce(_jobs,'[]')) AS x(portal_key text, enabled boolean) WHERE NOT x.enabled)
   ORDER BY pp.portal_key FOR NO KEY UPDATE OF pp;
  PERFORM public.close_stale_portal_publish_jobs(_org);

  -- A newer choice against an active job of the same listing and portal.
  FOR r IN
    SELECT j.id, j.portal_key, j.status, j.enabled AS job_enabled, x.enabled AS wanted,
           x.promoted, x.imobiliare_promotions, x.imobiliare_mode, x.ofera_intent
      FROM public.portal_publish_jobs j
      JOIN jsonb_to_recordset(coalesce(_jobs,'[]')) AS x(portal_key text, enabled boolean, promoted boolean, imobiliare_promotions jsonb, imobiliare_mode text, ofera_intent text) ON x.portal_key = j.portal_key
     WHERE j.property_id = _property AND j.status IN ('queued','running') AND j.cancelled_at IS NULL
       AND j.portal_key <> 'mvaimobiliare'
       AND (j.enabled IS DISTINCT FROM x.enabled OR j.next_choice_enabled IS NOT NULL)
     ORDER BY j.portal_key FOR UPDATE OF j
  LOOP
    IF r.status = 'queued' THEN
      -- Not started yet: closed without any portal call; the insert below queues the new choice.
      UPDATE public.portal_publish_jobs SET status = 'done', cancelled_at = now(), locked_at = NULL, claim_token = NULL, finished_at = now(),
             result_ok = false, result_action = 'cancelled', result_message = 'Înlocuit de o alegere mai nouă.',
             contact_update_requested_by = NULL, followup_at = NULL,
             next_choice_enabled = NULL, next_choice_by = NULL, next_choice_at = NULL, next_choice_job = NULL
       WHERE id = r.id;
      _replaced := _replaced || r.portal_key;
    ELSIF r.wanted = r.job_enabled AND NOT r.wanted THEN
      -- Back to the withdrawal that is already running: nothing follows it.
      UPDATE public.portal_publish_jobs SET next_choice_enabled = NULL, next_choice_by = NULL, next_choice_at = NULL, next_choice_job = NULL WHERE id = r.id;
      _covered := _covered || r.portal_key;
    ELSE
      UPDATE public.portal_publish_jobs SET next_choice_enabled = r.wanted, next_choice_by = _actor, next_choice_at = now(),
             next_choice_job = jsonb_build_object('superadmin', _superadmin, 'sync_existing', _sync_existing, 'promoted', r.promoted,
               'imobiliare_promotions', r.imobiliare_promotions, 'imobiliare_mode', r.imobiliare_mode, 'ofera_intent', r.ofera_intent)
       WHERE id = r.id;
      IF NOT r.wanted THEN _later_off := _later_off || r.portal_key;
      ELSIF r.job_enabled THEN _covered := _covered || r.portal_key;
      ELSE _later_on := _later_on || r.portal_key; END IF;
    END IF;
  END LOOP;

  WITH ins AS (
    INSERT INTO public.portal_publish_jobs (organization_id, property_id, portal_key, enabled, promoted, imobiliare_promotions, imobiliare_mode, sync_existing, requested_by, superadmin, ofera_intent)
    SELECT _org, _property, x.portal_key, x.enabled, x.promoted, x.imobiliare_promotions, x.imobiliare_mode, _sync_existing, _actor, _superadmin, CASE WHEN x.portal_key = 'ofera' THEN x.ofera_intent ELSE NULL END
    FROM jsonb_to_recordset(coalesce(_jobs,'[]')) AS x(portal_key text, enabled boolean, promoted boolean, imobiliare_promotions jsonb, imobiliare_mode text, ofera_intent text, only_if_active boolean)
    -- A repeated untick of an already unticked portal matters only when it replaced a queued publication.
    WHERE NOT coalesce(x.only_if_active, false) OR x.portal_key = ANY(_replaced)
    ORDER BY x.portal_key
    ON CONFLICT (property_id, portal_key) WHERE status IN ('queued','running') DO NOTHING RETURNING portal_key, enabled)
  SELECT coalesce(array_agg(portal_key), '{}'),
         coalesce(array_agg(portal_key) FILTER (WHERE NOT enabled AND (_deselect_now OR portal_key = 'mvaimobiliare')), '{}')
  INTO _keys, _off FROM ins;

  -- Same request as the active job (publish/update): no duplicate, resend after it ends.
  WITH busy AS (
    SELECT j.id, j.portal_key, j.status
      FROM public.portal_publish_jobs j
      JOIN jsonb_to_recordset(coalesce(_jobs,'[]')) AS x(portal_key text, enabled boolean, imobiliare_promotions jsonb, ofera_intent text) ON x.portal_key = j.portal_key
     WHERE j.property_id = _property AND j.status IN ('queued','running') AND j.cancelled_at IS NULL
       AND j.enabled AND x.enabled AND j.operation IN ('apply','update','republish')
       AND j.next_choice_enabled IS NULL
       AND coalesce(x.imobiliare_promotions, '{}'::jsonb) = '{}'::jsonb AND x.ofera_intent IS NULL
       AND NOT (j.portal_key = ANY(_keys))
     ORDER BY j.portal_key FOR UPDATE OF j),
  marked AS (
    UPDATE public.portal_publish_jobs j SET contact_update_requested_by = _actor
      FROM busy WHERE j.id = busy.id AND busy.status = 'running' RETURNING j.id)
  SELECT coalesce(array_agg(busy.portal_key), '{}') INTO _busy FROM busy, (SELECT count(*) FROM marked) m;
  _covered := _covered || _busy;

  -- The untick is saved now even when the withdrawal has to wait for the running publication.
  IF _deselect_now THEN _off := _off || _later_off; END IF;

  IF cardinality(_off) > 0 THEN
    WITH locked AS (
      SELECT pp.id FROM public.portal_publications pp
       WHERE pp.organization_id = _org AND pp.property_id = _property AND pp.portal_key = ANY(_off) AND pp.enabled
       ORDER BY pp.portal_key FOR NO KEY UPDATE OF pp),
    upd AS (
      UPDATE public.portal_publications pp
      SET enabled = false, status = 'disabled', withdrawn_at = now(), promoted = false, updated_by = _actor
      FROM locked WHERE pp.id = locked.id
      RETURNING pp.portal_key)
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
    SELECT _org, _actor, 'portal.selection_disabled', 'portal_publications', _property,
           jsonb_build_object('portal', portal_key, 'selected', true), jsonb_build_object('portal', portal_key, 'selected', false), _actor
    FROM upd WHERE portal_key = 'mvaimobiliare';
  END IF;

  IF cardinality(_keys) > 0 THEN PERFORM public.portal_publish_arm(); END IF;
  RETURN jsonb_build_object('queued', to_jsonb(_keys), 'covered', to_jsonb(_covered), 'later_off', to_jsonb(_later_off), 'later_on', to_jsonb(_later_on));
END; $$;
REVOKE ALL ON FUNCTION public.start_portal_publish_jobs_detailed(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_portal_publish_jobs_detailed(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) TO service_role;

-- Same signature, return type and grants as before: every accepted portal key.
CREATE OR REPLACE FUNCTION public.start_portal_publish_jobs(_org uuid, _property uuid, _actor uuid, _superadmin boolean, _sync_existing boolean, _jobs jsonb, _deselect_now boolean DEFAULT false)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d jsonb;
BEGIN
  d := public.start_portal_publish_jobs_detailed(_org, _property, _actor, _superadmin, _sync_existing, _jobs, _deselect_now);
  RETURN ARRAY(SELECT jsonb_array_elements_text((d->'queued') || (d->'covered') || (d->'later_off') || (d->'later_on')));
END; $$;
REVOKE ALL ON FUNCTION public.start_portal_publish_jobs(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_portal_publish_jobs(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) TO service_role;

-- When a running job carrying a newer choice leaves "running": a retry is closed instead of
-- repeated, and the newer choice is queued once, in the same transaction.
CREATE OR REPLACE FUNCTION public.portal_publish_next_choice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE wanted boolean := NEW.next_choice_enabled; opts jsonb := coalesce(NEW.next_choice_job, '{}'::jsonb);
BEGIN
  IF wanted IS NULL OR OLD.status <> 'running' OR NEW.portal_key = 'mvaimobiliare' THEN RETURN NEW; END IF;
  IF TG_WHEN = 'BEFORE' THEN
    IF NEW.status = 'queued' THEN
      NEW.status := 'done'; NEW.cancelled_at := now(); NEW.locked_at := NULL; NEW.claim_token := NULL; NEW.finished_at := now();
      NEW.result_ok := false; NEW.result_action := 'cancelled'; NEW.result_message := 'Înlocuit de o alegere mai nouă.';
      NEW.contact_update_requested_by := NULL; NEW.followup_at := NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IN ('done','error') THEN
    BEGIN
      INSERT INTO public.portal_publish_jobs (organization_id, property_id, portal_key, enabled, promoted, imobiliare_promotions, imobiliare_mode, sync_existing, requested_by, superadmin, ofera_intent)
      VALUES (NEW.organization_id, NEW.property_id, NEW.portal_key, wanted,
        CASE WHEN wanted THEN (opts->>'promoted')::boolean END,
        CASE WHEN wanted AND jsonb_typeof(opts->'imobiliare_promotions') = 'object' THEN opts->'imobiliare_promotions' END,
        CASE WHEN wanted THEN opts->>'imobiliare_mode' END,
        coalesce((opts->>'sync_existing')::boolean, true),
        coalesce(NEW.next_choice_by, NEW.requested_by),
        coalesce((opts->>'superadmin')::boolean, NEW.superadmin),
        CASE WHEN wanted AND NEW.portal_key = 'ofera' THEN opts->>'ofera_intent' END)
      ON CONFLICT (property_id, portal_key) WHERE status IN ('queued','running') DO NOTHING;
      PERFORM public.portal_publish_arm();
    EXCEPTION WHEN OTHERS THEN
      -- The finished job must still be saved; the refusal is visible in the database log.
      RAISE WARNING 'portal_publish_next_choice: follow-up not queued for % / %: %', NEW.property_id, NEW.portal_key, SQLERRM;
    END;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.portal_publish_next_choice() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_publish_next_choice() TO service_role;

DROP TRIGGER IF EXISTS bf2_next_choice_retry ON public.portal_publish_jobs;
CREATE TRIGGER bf2_next_choice_retry BEFORE UPDATE OF status ON public.portal_publish_jobs
  FOR EACH ROW EXECUTE FUNCTION public.portal_publish_next_choice();
DROP TRIGGER IF EXISTS bf2_next_choice_followup ON public.portal_publish_jobs;
CREATE TRIGGER bf2_next_choice_followup AFTER UPDATE OF status ON public.portal_publish_jobs
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.portal_publish_next_choice();

-- A publication that is still running must not tick the portal again after the agent unticked it.
-- Only re-enabling is held back; a withdrawal is never blocked.
CREATE OR REPLACE FUNCTION public.portal_publication_keep_newer_choice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.portal_key <> 'mvaimobiliare' AND EXISTS (
    SELECT 1 FROM public.portal_publish_jobs j
     WHERE j.property_id = NEW.property_id AND j.portal_key = NEW.portal_key
       AND j.status = 'running' AND j.next_choice_enabled = false) THEN
    NEW.enabled := false; NEW.status := OLD.status; NEW.withdrawn_at := OLD.withdrawn_at;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.portal_publication_keep_newer_choice() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_publication_keep_newer_choice() TO service_role;

DROP TRIGGER IF EXISTS bf2_keep_newer_choice ON public.portal_publications;
CREATE TRIGGER bf2_keep_newer_choice BEFORE UPDATE OF enabled ON public.portal_publications
  FOR EACH ROW WHEN (NEW.enabled AND NOT OLD.enabled) EXECUTE FUNCTION public.portal_publication_keep_newer_choice();