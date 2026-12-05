-- Enqueueing publication jobs takes its row locks in one fixed order: the property
-- first, then the publications it writes ordered by portal_key, then the jobs
-- ordered by portal_key. Concurrent enqueues for the same property therefore queue
-- behind the property row instead of interleaving their per-portal inserts.
-- A portal whose job is already active gets no duplicate: a running job is marked
-- (contact_update_requested_by) so the queue claim resends the listing once it ends;
-- a queued job reads the current data when it starts.
CREATE OR REPLACE FUNCTION public.start_portal_publish_jobs(_org uuid, _property uuid, _actor uuid, _superadmin boolean, _sync_existing boolean, _jobs jsonb, _deselect_now boolean DEFAULT false)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _keys text[]; _off text[]; _covered text[];
BEGIN
  PERFORM 1 FROM public.properties WHERE id = _property AND organization_id = _org FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'property not in organization'; END IF;
  PERFORM 1 FROM public.portal_publications pp
   WHERE pp.organization_id = _org AND pp.property_id = _property
     AND pp.portal_key IN (SELECT x.portal_key FROM jsonb_to_recordset(coalesce(_jobs,'[]')) AS x(portal_key text, enabled boolean) WHERE NOT x.enabled)
   ORDER BY pp.portal_key FOR NO KEY UPDATE OF pp;
  PERFORM public.close_stale_portal_publish_jobs(_org);
  WITH ins AS (
    INSERT INTO public.portal_publish_jobs (organization_id, property_id, portal_key, enabled, promoted, imobiliare_promotions, imobiliare_mode, sync_existing, requested_by, superadmin, ofera_intent)
    SELECT _org, _property, x.portal_key, x.enabled, x.promoted, x.imobiliare_promotions, x.imobiliare_mode, _sync_existing, _actor, _superadmin, CASE WHEN x.portal_key = 'ofera' THEN x.ofera_intent ELSE NULL END
    FROM jsonb_to_recordset(coalesce(_jobs,'[]')) AS x(portal_key text, enabled boolean, promoted boolean, imobiliare_promotions jsonb, imobiliare_mode text, ofera_intent text)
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
       AND coalesce(x.imobiliare_promotions, '{}'::jsonb) = '{}'::jsonb AND x.ofera_intent IS NULL
       AND NOT (j.portal_key = ANY(_keys))
     ORDER BY j.portal_key FOR UPDATE OF j),
  marked AS (
    UPDATE public.portal_publish_jobs j SET contact_update_requested_by = _actor
      FROM busy WHERE j.id = busy.id AND busy.status = 'running' RETURNING j.id)
  SELECT coalesce(array_agg(busy.portal_key), '{}') INTO _covered FROM busy, (SELECT count(*) FROM marked) m;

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
  RETURN _keys || _covered;
END; $$;
REVOKE ALL ON FUNCTION public.start_portal_publish_jobs(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_portal_publish_jobs(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) TO service_role;