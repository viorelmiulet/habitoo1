-- Deselection is persisted in the same transaction that queues the withdrawal job.
-- _deselect_now defaults to false so callers that still send six arguments keep the
-- previous behaviour; mvaimobiliare always deselects here because its worker skips
-- a withdrawal while the publication is still enabled.
DROP FUNCTION public.start_portal_publish_jobs(uuid, uuid, uuid, boolean, boolean, jsonb);

CREATE FUNCTION public.start_portal_publish_jobs(_org uuid, _property uuid, _actor uuid, _superadmin boolean, _sync_existing boolean, _jobs jsonb, _deselect_now boolean DEFAULT false)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _keys text[]; _off text[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.properties WHERE id = _property AND organization_id = _org) THEN RAISE EXCEPTION 'property not in organization'; END IF;
  PERFORM public.close_stale_portal_publish_jobs(_org);
  WITH ins AS (
    INSERT INTO public.portal_publish_jobs (organization_id, property_id, portal_key, enabled, promoted, imobiliare_promotions, imobiliare_mode, sync_existing, requested_by, superadmin, ofera_intent)
    SELECT _org, _property, x.portal_key, x.enabled, x.promoted, x.imobiliare_promotions, x.imobiliare_mode, _sync_existing, _actor, _superadmin, CASE WHEN x.portal_key = 'ofera' THEN x.ofera_intent ELSE NULL END
    FROM jsonb_to_recordset(coalesce(_jobs,'[]')) AS x(portal_key text, enabled boolean, promoted boolean, imobiliare_promotions jsonb, imobiliare_mode text, ofera_intent text)
    ON CONFLICT (property_id, portal_key) WHERE status IN ('queued','running') DO NOTHING RETURNING portal_key, enabled)
  SELECT coalesce(array_agg(portal_key), '{}'),
         coalesce(array_agg(portal_key) FILTER (WHERE NOT enabled AND (_deselect_now OR portal_key = 'mvaimobiliare')), '{}')
  INTO _keys, _off FROM ins;

  IF cardinality(_off) > 0 THEN
    WITH upd AS (
      UPDATE public.portal_publications pp
      SET enabled = false, status = 'disabled', withdrawn_at = now(), promoted = false, updated_by = _actor
      WHERE pp.organization_id = _org AND pp.property_id = _property AND pp.portal_key = ANY(_off) AND pp.enabled
      RETURNING pp.portal_key)
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
    SELECT _org, _actor, 'portal.selection_disabled', 'portal_publications', _property,
           jsonb_build_object('portal', portal_key, 'selected', true), jsonb_build_object('portal', portal_key, 'selected', false), _actor
    FROM upd WHERE portal_key = 'mvaimobiliare';
  END IF;

  IF cardinality(_keys) > 0 THEN PERFORM public.portal_publish_arm(); END IF;
  RETURN _keys;
END; $$;
REVOKE ALL ON FUNCTION public.start_portal_publish_jobs(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_portal_publish_jobs(uuid, uuid, uuid, boolean, boolean, jsonb, boolean) TO service_role;