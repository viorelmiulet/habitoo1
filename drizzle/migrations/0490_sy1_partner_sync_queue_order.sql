-- SY1 — queue order: the size comes from the ticked listings (known before the first complete sync), and a pair
-- that is started but never marked counts as a recent error, so an agency that stops the worker goes last.

CREATE OR REPLACE FUNCTION public.partner_api_sync_queue_peek(_limit integer)
RETURNS TABLE (organization_id uuid, done text[], size integer, waiting_seconds integer, recent_error boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  UPDATE public.partner_api_sync_queue q SET cycle_version = q.version, done = '{}' WHERE q.cycle_version IS NULL;
  RETURN QUERY
  SELECT q.organization_id, q.done,
         (SELECT count(*)::integer FROM public.portal_publications pp
           WHERE pp.organization_id = q.organization_id AND pp.enabled
             AND pp.portal_key IN (SELECT slug FROM public.dynamic_feed_portals WHERE active AND integration_mode IN ('api','both'))),
         GREATEST(0, extract(epoch FROM now() - q.requested_at))::integer,
         COALESCE(q.last_error_at > now() - interval '10 minutes', false)
    FROM public.partner_api_sync_queue q
   ORDER BY 5, 3, q.requested_at, q.organization_id
   LIMIT GREATEST(1, LEAST(_limit, 1000));
END $function$;

-- Before every pair: keeps the reservation (false = another run holds it) and notes that work on the agency started.
CREATE FUNCTION public.partner_api_sync_queue_begin(_org uuid, _holder uuid, _seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NOT public.partner_api_sync_lease_renew(_holder, _seconds) THEN RETURN false; END IF;
  UPDATE public.partner_api_sync_queue SET attempts = attempts + 1, last_error_at = now() WHERE organization_id = _org;
  RETURN true;
END $function$;

-- A processed portal clears the note written by _begin.
CREATE OR REPLACE FUNCTION public.partner_api_sync_queue_mark(_org uuid, _portal text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  UPDATE public.partner_api_sync_queue
     SET done = CASE WHEN _portal = ANY(done) THEN done ELSE array_append(done, _portal) END, last_error_at = NULL
   WHERE organization_id = _org AND cycle_version IS NOT NULL;
$function$;

REVOKE ALL ON FUNCTION public.partner_api_sync_queue_peek(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_queue_begin(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_queue_mark(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_api_sync_queue_peek(integer), public.partner_api_sync_queue_begin(uuid, uuid, integer),
  public.partner_api_sync_queue_mark(uuid, text) TO service_role;