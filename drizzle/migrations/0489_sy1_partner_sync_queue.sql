-- SY1 — Partner API sync: a request is never lost, an interrupted run resumes, the full pass advances in pieces.
-- Additive only. No listing, agency, selection or activation row is changed.

ALTER TABLE public.partner_api_sync_queue
  ADD COLUMN version bigint NOT NULL DEFAULT 1,
  ADD COLUMN cycle_version bigint,
  ADD COLUMN done text[] NOT NULL DEFAULT '{}',
  ADD COLUMN attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN last_error_at timestamptz;
COMMENT ON COLUMN public.partner_api_sync_queue.version IS 'SY1 — grows with every change request; a cycle that ends on an older version starts again.';
COMMENT ON COLUMN public.partner_api_sync_queue.cycle_version IS 'SY1 — version at the start of the cycle in progress; NULL = no cycle started.';
COMMENT ON COLUMN public.partner_api_sync_queue.done IS 'SY1 — portals already processed in the cycle in progress.';

CREATE TABLE public.partner_api_sync_progress (
  organization_id uuid PRIMARY KEY,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_complete_at timestamptz,
  listings integer NOT NULL DEFAULT 0 CHECK (listings >= 0),
  alerted_at timestamptz
);
COMMENT ON TABLE public.partner_api_sync_progress IS 'SY1 — when each agency was last synchronized completely for the Partner API, its size (for ordering) and whether the stale warning was sent. No listing data.';
REVOKE ALL ON public.partner_api_sync_progress FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.partner_api_sync_progress TO service_role;
ALTER TABLE public.partner_api_sync_progress ENABLE ROW LEVEL SECURITY;

-- Row triggers: same rule as before, plus the version, so a change during a cycle is never lost.
CREATE OR REPLACE FUNCTION public.partner_api_enqueue_from_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _org uuid;
BEGIN
  IF current_setting('app.property_clone',true)='on' THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.dynamic_feed_portals WHERE active AND integration_mode IN('api','both')) THEN RETURN NULL; END IF;
  _org:=COALESCE(to_jsonb(NEW)->>'organization_id',to_jsonb(OLD)->>'organization_id')::uuid;
  IF _org IS NOT NULL THEN
    INSERT INTO public.partner_api_sync_queue(organization_id) VALUES(_org)
    ON CONFLICT(organization_id) DO UPDATE SET requested_at=LEAST(partner_api_sync_queue.requested_at,now()), version=partner_api_sync_queue.version+1;
  END IF;
  IF TG_OP='UPDATE' AND (to_jsonb(OLD)->>'organization_id') IS DISTINCT FROM(to_jsonb(NEW)->>'organization_id') AND (to_jsonb(OLD)->>'organization_id') IS NOT NULL THEN
    INSERT INTO public.partner_api_sync_queue(organization_id) VALUES((to_jsonb(OLD)->>'organization_id')::uuid)
    ON CONFLICT(organization_id) DO UPDATE SET version=partner_api_sync_queue.version+1;
  END IF;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.partner_api_enqueue_sync(_orgs uuid[])
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  INSERT INTO public.partner_api_sync_queue (organization_id) SELECT DISTINCT unnest(_orgs)
  ON CONFLICT (organization_id) DO UPDATE SET version = partner_api_sync_queue.version + 1;
$function$;

COMMENT ON FUNCTION public.partner_api_take_sync_queue(integer) IS 'DEPRECATED (SY1): removed agencies before the work; replaced by partner_api_sync_queue_peek / _mark / _finish.';

-- Full pass in pieces: agencies not synchronized completely for _every_seconds enter the same queue.
CREATE FUNCTION public.partner_api_sync_queue_due(_every_seconds integer, _skip uuid[] DEFAULT '{}')
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _added integer;
BEGIN
  INSERT INTO public.partner_api_sync_progress (organization_id)
  SELECT s.organization_id FROM (
    SELECT c.organization_id FROM public.portal_connections c
     WHERE c.portal IN (SELECT slug FROM public.dynamic_feed_portals WHERE active AND integration_mode IN ('api','both'))
    UNION SELECT a.organization_id FROM public.partner_api_agency_state a
  ) s WHERE s.organization_id IS NOT NULL AND NOT (s.organization_id = ANY(_skip))
  ON CONFLICT DO NOTHING;
  INSERT INTO public.partner_api_sync_queue (organization_id)
  SELECT p.organization_id FROM public.partner_api_sync_progress p
   WHERE NOT (p.organization_id = ANY(_skip))
     AND COALESCE(p.last_complete_at, '-infinity') < now() - make_interval(secs => GREATEST(_every_seconds, 60))
     AND p.organization_id IN (
       SELECT c.organization_id FROM public.portal_connections c
        WHERE c.portal IN (SELECT slug FROM public.dynamic_feed_portals WHERE active AND integration_mode IN ('api','both'))
       UNION SELECT a.organization_id FROM public.partner_api_agency_state a)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS _added = ROW_COUNT;
  RETURN _added;
END $function$;

-- Reads the queue without removing anything and starts a cycle where none is in progress.
-- Order: agencies without a recent error first, then the smallest, then the oldest request.
CREATE FUNCTION public.partner_api_sync_queue_peek(_limit integer)
RETURNS TABLE (organization_id uuid, done text[], size integer, waiting_seconds integer, recent_error boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  UPDATE public.partner_api_sync_queue q SET cycle_version = q.version, done = '{}' WHERE q.cycle_version IS NULL;
  RETURN QUERY
  SELECT q.organization_id, q.done, COALESCE(p.listings, 0),
         GREATEST(0, extract(epoch FROM now() - q.requested_at))::integer,
         COALESCE(q.last_error_at > now() - interval '10 minutes', false)
    FROM public.partner_api_sync_queue q LEFT JOIN public.partner_api_sync_progress p ON p.organization_id = q.organization_id
   ORDER BY 5, 3, q.requested_at, q.organization_id
   LIMIT GREATEST(1, LEAST(_limit, 1000));
END $function$;

CREATE FUNCTION public.partner_api_sync_queue_mark(_org uuid, _portal text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  UPDATE public.partner_api_sync_queue SET done = array_append(done, _portal)
   WHERE organization_id = _org AND cycle_version IS NOT NULL AND NOT (_portal = ANY(done));
$function$;

CREATE FUNCTION public.partner_api_sync_queue_fail(_org uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  UPDATE public.partner_api_sync_queue SET attempts = attempts + 1, last_error_at = now() WHERE organization_id = _org;
$function$;

-- The agency leaves the queue only when every portal given was processed in this cycle and no change arrived meanwhile.
-- 'done' = removed, 'again' = complete but changed meanwhile (a new cycle follows), 'pending' = portals left, 'missing' = not queued.
CREATE FUNCTION public.partner_api_sync_queue_finish(_org uuid, _portals text[], _record boolean DEFAULT true)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE q public.partner_api_sync_queue;
BEGIN
  SELECT * INTO q FROM public.partner_api_sync_queue WHERE organization_id = _org FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF NOT _record THEN
    DELETE FROM public.partner_api_sync_queue WHERE organization_id = _org;
    RETURN 'done';
  END IF;
  IF q.cycle_version IS NULL OR NOT (q.done @> _portals) THEN RETURN 'pending'; END IF;
  INSERT INTO public.partner_api_sync_progress AS p (organization_id, last_complete_at, listings)
  VALUES (_org, now(), COALESCE((SELECT max(x.c) FROM (SELECT count(*)::integer AS c FROM public.partner_api_listing_state s
                                  WHERE s.organization_id = _org AND s.visible GROUP BY s.portal) x), 0))
  ON CONFLICT (organization_id) DO UPDATE SET last_complete_at = now(), listings = EXCLUDED.listings, alerted_at = NULL;
  IF q.version = q.cycle_version THEN
    DELETE FROM public.partner_api_sync_queue WHERE organization_id = _org;
    RETURN 'done';
  END IF;
  UPDATE public.partner_api_sync_queue SET cycle_version = NULL, done = '{}', requested_at = now(), attempts = 0, last_error_at = NULL
   WHERE organization_id = _org;
  RETURN 'again';
END $function$;

-- The holder keeps the reservation alive while it works; false = another run holds it now.
CREATE FUNCTION public.partner_api_sync_lease_renew(_holder uuid, _seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _ok boolean;
BEGIN
  UPDATE public.partner_api_sync_lease SET expires_at = now() + make_interval(secs => GREATEST(30, LEAST(_seconds, 900)))
   WHERE id = 1 AND holder = _holder RETURNING true INTO _ok;
  RETURN COALESCE(_ok, false);
END $function$;

-- One notification per incident: an active agency not synchronized completely for _minutes is claimed once
-- (alerted_at), and the claim is cleared by the next complete synchronization. Only the number of agencies is written.
CREATE FUNCTION public.partner_api_sync_stale_alert(_minutes integer DEFAULT 60)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _n integer;
BEGIN
  WITH claimed AS (
    UPDATE public.partner_api_sync_progress p SET alerted_at = now()
     WHERE p.alerted_at IS NULL
       AND COALESCE(p.last_complete_at, p.first_seen_at) < now() - make_interval(mins => GREATEST(_minutes, 1))
       AND EXISTS (SELECT 1 FROM public.portal_connections c JOIN public.organizations o ON o.id = c.organization_id
                    WHERE c.organization_id = p.organization_id AND c.activated AND o.archived_at IS NULL
                      AND c.portal IN (SELECT slug FROM public.dynamic_feed_portals WHERE active AND integration_mode IN ('api','both')))
    RETURNING 1)
  SELECT count(*)::integer INTO _n FROM claimed;
  IF _n > 0 THEN
    INSERT INTO public.notifications (organization_id, user_id, type, title, body, link)
    SELECT NULL, r.user_id, 'warning', 'Sincronizarea Partner API a rămas în urmă',
           CASE WHEN _n = 1 THEN 'O agenție activă nu a fost sincronizată complet de peste ' || _minutes || ' de minute.'
                ELSE _n || CASE WHEN _n % 100 = 0 OR _n % 100 >= 20 THEN ' de' ELSE '' END
                     || ' agenții active nu au fost sincronizate complet de peste ' || _minutes || ' de minute.' END
           || ' Portalurile conectate prin Partner API pot primi date vechi până la următoarea sincronizare reușită.',
           '/superadmin/portaluri-api'
      FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'superadmin') r;
  END IF;
  RETURN _n;
END $function$;

REVOKE ALL ON FUNCTION public.partner_api_enqueue_from_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_enqueue_sync(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_queue_due(integer, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_queue_peek(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_queue_mark(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_queue_fail(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_queue_finish(uuid, text[], boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_lease_renew(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_api_sync_stale_alert(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_api_enqueue_sync(uuid[]), public.partner_api_sync_queue_due(integer, uuid[]),
  public.partner_api_sync_queue_peek(integer), public.partner_api_sync_queue_mark(uuid, text), public.partner_api_sync_queue_fail(uuid),
  public.partner_api_sync_queue_finish(uuid, text[], boolean), public.partner_api_sync_lease_renew(uuid, integer),
  public.partner_api_sync_stale_alert(integer) TO service_role;