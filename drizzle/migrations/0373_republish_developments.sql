ALTER TABLE public.portal_republish_batches ADD COLUMN IF NOT EXISTS developments_total integer NOT NULL DEFAULT 0;
ALTER TABLE public.storia_development_jobs ADD COLUMN IF NOT EXISTS republish_batch_id uuid REFERENCES public.portal_republish_batches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS storia_development_jobs_republish_batch_idx ON public.storia_development_jobs (republish_batch_id) WHERE republish_batch_id IS NOT NULL;

DROP FUNCTION IF EXISTS public.start_portal_republish_batch(uuid, uuid, text, text[], text, text, boolean, boolean, jsonb, jsonb, text);

CREATE FUNCTION public.start_portal_republish_batch(_org uuid, _requested_by uuid, _scope text, _portal_keys text[], _kind text, _operation text, _superadmin boolean, _sync_existing boolean, _skipped_items jsonb, _pairs jsonb, _busy_message text, _developments uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _batch uuid; _total integer; _inserted integer; _busy jsonb; _dev integer := 0;
BEGIN
  IF _operation NOT IN ('republish','imoradar') THEN RAISE EXCEPTION 'invalid operation'; END IF;
  PERFORM public.close_stale_republish_batches(_org);
  IF EXISTS (SELECT 1 FROM public.portal_republish_batches WHERE organization_id = _org AND status = 'running') THEN
    RAISE EXCEPTION 'republish_running' USING ERRCODE = '23505';
  END IF;
  _total := jsonb_array_length(coalesce(_pairs,'[]')) + jsonb_array_length(coalesce(_skipped_items,'[]'));
  INSERT INTO public.portal_republish_batches (organization_id, requested_by, scope, kind, portal_keys, total, skipped, skipped_items)
  VALUES (_org, _requested_by, _scope, _kind, coalesce(_portal_keys,'{}'), _total,
          jsonb_array_length(coalesce(_skipped_items,'[]')), coalesce(_skipped_items,'[]'))
  RETURNING id INTO _batch;

  -- Developments first: only active, already published and still selected parents are refreshed.
  IF _operation = 'republish' AND coalesce(array_length(_developments, 1), 0) > 0 THEN
    WITH dev AS (
      INSERT INTO public.storia_development_jobs (development_id, organization_id, operation, requested_by, republish_batch_id)
      SELECT d.id, d.organization_id, 'publish', _requested_by, _batch
        FROM public.developments d
        JOIN public.development_portal_publications pp ON pp.development_id = d.id AND pp.portal = 'storia'
             AND pp.status = 'published' AND pp.desired_active AND pp.external_uuid IS NOT NULL
        JOIN public.development_portal_selections s ON s.development_id = d.id AND s.portal_key = 'storia' AND s.enabled
       WHERE d.id = ANY(_developments) AND d.organization_id = _org AND d.deleted_at IS NULL AND d.status = 'active'
      ON CONFLICT DO NOTHING
      RETURNING 1
    )
    SELECT count(*) INTO _dev FROM dev;
    UPDATE public.portal_republish_batches SET developments_total = _dev WHERE id = _batch;
  END IF;

  WITH src AS (
    SELECT DISTINCT ON (p.property_id, p.portal_key) p.property_id, p.portal_key, p.next_attempt_at
      FROM jsonb_to_recordset(coalesce(_pairs,'[]')) AS p(property_id uuid, portal_key text, next_attempt_at timestamptz)
      JOIN public.properties pr ON pr.id = p.property_id AND pr.organization_id = _org
     ORDER BY p.property_id, p.portal_key, p.next_attempt_at
  ), ins AS (
    INSERT INTO public.portal_publish_jobs (organization_id, property_id, portal_key, enabled, promoted, sync_existing,
      requested_by, superadmin, operation, republish_batch_id, next_attempt_at)
    SELECT _org, property_id, portal_key, true, NULL, _sync_existing, _requested_by, _superadmin, _operation, _batch, next_attempt_at FROM src
    ON CONFLICT (property_id, portal_key) WHERE status IN ('queued','running') DO NOTHING
    RETURNING property_id, portal_key
  )
  SELECT (SELECT count(*) FROM ins),
         coalesce((SELECT jsonb_agg(jsonb_build_object('propertyId', p.property_id, 'portalId', p.portal_key, 'message', _busy_message))
                     FROM jsonb_to_recordset(coalesce(_pairs,'[]')) AS p(property_id uuid, portal_key text)
                    WHERE NOT EXISTS (SELECT 1 FROM ins WHERE ins.property_id = p.property_id AND ins.portal_key = p.portal_key)), '[]')
    INTO _inserted, _busy;

  IF jsonb_array_length(_busy) > 0 THEN
    UPDATE public.portal_republish_batches SET skipped = skipped + jsonb_array_length(_busy), skipped_items = skipped_items || _busy WHERE id = _batch;
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (_org, _requested_by, CASE WHEN _kind = 'imoradar' THEN 'imoradar_backfill_started' ELSE 'portal_republish_started' END,
          'portal_republish_batch', _batch,
          jsonb_build_object('scope', _scope, 'portals', to_jsonb(coalesce(_portal_keys,'{}')), 'queued', _inserted, 'developments', _dev));

  IF _inserted > 0 OR _dev > 0 THEN
    PERFORM public.portal_publish_arm();
  ELSE
    UPDATE public.portal_republish_batches SET status = 'done', finished_at = now() WHERE id = _batch;
  END IF;
  RETURN jsonb_build_object('batch_id', _batch, 'queued', _inserted, 'busy', jsonb_array_length(_busy), 'developments', _dev);
END; $function$;

REVOKE ALL ON FUNCTION public.start_portal_republish_batch(uuid, uuid, text, text[], text, text, boolean, boolean, jsonb, jsonb, text, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_portal_republish_batch(uuid, uuid, text, text[], text, text, boolean, boolean, jsonb, jsonb, text, uuid[]) TO service_role;