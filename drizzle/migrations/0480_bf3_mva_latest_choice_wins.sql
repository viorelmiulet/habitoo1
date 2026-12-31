-- BF3: mvaimobiliare follows the BF2 rule. Only the three BF2 functions are replaced
-- (same signatures, SECURITY DEFINER, search_path and grants); no table or data change.
-- The mva mechanism (request_mva_withdrawal, mva_withdraw_idstr, mva_sync_id, its triggers) is reused, not replaced.

CREATE OR REPLACE FUNCTION public.start_portal_publish_jobs_detailed(_org uuid, _property uuid, _actor uuid, _superadmin boolean, _sync_existing boolean, _jobs jsonb, _deselect_now boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _keys text[] := '{}'; _off text[] := '{}'; _covered text[] := '{}'; _busy text[] := '{}';
        _replaced text[] := '{}'; _later_off text[] := '{}'; _later_on text[] := '{}';
        _converted text[] := '{}'; _conv_off text[] := '{}'; _eligible boolean; _wid uuid; _generic boolean; r record;
BEGIN
  SELECT (p.deleted_at IS NULL AND p.publish_status = 'published' AND p.status IN ('active','reserved','negotiation') AND p.development_withdrawn_at IS NULL)
    INTO _eligible FROM public.properties p WHERE p.id = _property AND p.organization_id = _org FOR NO KEY UPDATE;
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
       AND (j.enabled IS DISTINCT FROM x.enabled OR j.next_choice_enabled IS NOT NULL)
     ORDER BY j.portal_key FOR UPDATE OF j
  LOOP
    _generic := true;
    IF r.portal_key = 'mvaimobiliare' THEN
      IF NOT r.wanted AND r.job_enabled THEN
        -- Untick over an active publication: the mva mechanism owns the withdrawal (saved idstr, sync order).
        _wid := public.request_mva_withdrawal(_org, _property, _actor);
        IF r.status = 'queued' AND _wid IS NOT NULL THEN
          -- The queued job became the withdrawal in place.
          _converted := _converted || r.portal_key; _conv_off := _conv_off || r.portal_key; _generic := false;
        END IF;
      ELSIF r.wanted AND NOT r.job_enabled AND r.status = 'queued' THEN
        -- Tick over a queued withdrawal: the same row becomes the publication again, keeping its place in the sync.
        UPDATE public.portal_publish_jobs SET enabled = true, operation = 'apply', sync_existing = _sync_existing, promoted = r.promoted,
               attempts = 0, next_attempt_at = now(), requested_by = _actor, superadmin = _superadmin, mva_withdraw_requested_at = NULL
         WHERE id = r.id;
        _converted := _converted || r.portal_key; _generic := false;
      ELSIF r.wanted AND r.job_enabled THEN
        -- Tick again over the running publication the agent had unticked.
        IF NOT coalesce(_eligible, false) THEN
          -- A listing that may no longer be published keeps its pending withdrawal.
          _generic := false;
        ELSE
          UPDATE public.portal_publish_jobs SET mva_withdraw_requested_at = NULL WHERE id = r.id;
        END IF;
      END IF;
    END IF;
    CONTINUE WHEN NOT _generic;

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
       AND NOT (j.portal_key = ANY(_keys)) AND NOT (j.portal_key = ANY(_converted))
     ORDER BY j.portal_key FOR UPDATE OF j),
  marked AS (
    UPDATE public.portal_publish_jobs j SET contact_update_requested_by = _actor
      FROM busy WHERE j.id = busy.id AND busy.status = 'running' RETURNING j.id)
  SELECT coalesce(array_agg(busy.portal_key), '{}') INTO _busy FROM busy, (SELECT count(*) FROM marked) m;
  _covered := _covered || _busy;

  -- The untick is saved now even when the withdrawal has to wait for the running publication;
  -- mvaimobiliare is always saved here, as before.
  _off := _off || _conv_off || CASE WHEN _deselect_now THEN _later_off
                                    ELSE ARRAY(SELECT k FROM unnest(_later_off) k WHERE k = 'mvaimobiliare') END;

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

  IF cardinality(_keys) > 0 OR cardinality(_converted) > 0 THEN PERFORM public.portal_publish_arm(); END IF;
  RETURN jsonb_build_object('queued', to_jsonb(_keys || _converted), 'covered', to_jsonb(_covered), 'later_off', to_jsonb(_later_off), 'later_on', to_jsonb(_later_on));
END; $$;
REVOKE ALL ON FUNCTION public.start_portal_publish_jobs_detailed(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_portal_publish_jobs_detailed(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.portal_publish_next_choice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE wanted boolean := NEW.next_choice_enabled; opts jsonb := coalesce(NEW.next_choice_job, '{}'::jsonb);
        mva boolean := NEW.portal_key = 'mvaimobiliare'; mva_owned boolean; ref text;
BEGIN
  IF wanted IS NULL OR OLD.status <> 'running' THEN RETURN NEW; END IF;
  -- The mva mechanism already holds this withdrawal: it queues it itself, exactly once.
  mva_owned := mva AND NOT wanted AND NEW.enabled AND NEW.mva_withdraw_requested_at IS NOT NULL;
  IF TG_WHEN = 'BEFORE' THEN
    IF NEW.status = 'queued' THEN
      IF mva_owned THEN
        -- Its retry trigger turns this row into the withdrawal; nothing may follow it a second time.
        NEW.next_choice_enabled := NULL; NEW.next_choice_by := NULL; NEW.next_choice_at := NULL; NEW.next_choice_job := NULL;
      ELSIF mva AND wanted AND NEW.enabled AND NEW.mva_sync_id IS NOT NULL THEN
        -- A synchronization publication keeps its retry and its place; the newer publication follows when it ends.
        NULL;
      ELSE
        NEW.status := 'done'; NEW.cancelled_at := now(); NEW.locked_at := NULL; NEW.claim_token := NULL; NEW.finished_at := now();
        NEW.result_ok := false; NEW.result_action := 'cancelled'; NEW.result_message := 'Înlocuit de o alegere mai nouă.';
        NEW.contact_update_requested_by := NULL; NEW.followup_at := NULL;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IN ('done','error') AND NOT mva_owned THEN
    BEGIN
      IF mva AND NOT wanted THEN
        SELECT l.external_id INTO ref FROM public.portal_listings l
         WHERE l.organization_id = NEW.organization_id AND l.property_id = NEW.property_id AND l.portal = 'mvaimobiliare';
        ref := coalesce(ref, NEW.mva_withdraw_idstr);
      END IF;
      INSERT INTO public.portal_publish_jobs (organization_id, property_id, portal_key, enabled, promoted, imobiliare_promotions, imobiliare_mode, sync_existing, requested_by, superadmin, ofera_intent, mva_withdraw_idstr)
      VALUES (NEW.organization_id, NEW.property_id, NEW.portal_key, wanted,
        CASE WHEN wanted THEN (opts->>'promoted')::boolean END,
        CASE WHEN wanted AND jsonb_typeof(opts->'imobiliare_promotions') = 'object' THEN opts->'imobiliare_promotions' END,
        CASE WHEN wanted THEN opts->>'imobiliare_mode' END,
        coalesce((opts->>'sync_existing')::boolean, true),
        coalesce(NEW.next_choice_by, NEW.requested_by),
        coalesce((opts->>'superadmin')::boolean, NEW.superadmin),
        CASE WHEN wanted AND NEW.portal_key = 'ofera' THEN opts->>'ofera_intent' END,
        ref)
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

-- The guard now also covers mvaimobiliare. Only re-enabling is held back; a withdrawal is never blocked.
CREATE OR REPLACE FUNCTION public.portal_publication_keep_newer_choice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.portal_publish_jobs j
     WHERE j.property_id = NEW.property_id AND j.portal_key = NEW.portal_key
       AND j.status = 'running' AND j.next_choice_enabled = false) THEN
    NEW.enabled := false; NEW.status := OLD.status; NEW.withdrawn_at := OLD.withdrawn_at;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.portal_publication_keep_newer_choice() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_publication_keep_newer_choice() TO service_role;