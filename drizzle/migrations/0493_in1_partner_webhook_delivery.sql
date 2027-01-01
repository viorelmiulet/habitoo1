-- IN1: livrare paralelă a webhook-urilor (cel mult 5 pe portal, ordine păstrată pe entitate) și curățarea incidentului din 1 ianuarie 2027.
ALTER TABLE public.partner_api_webhook_queue DROP CONSTRAINT partner_api_webhook_queue_status_check;
ALTER TABLE public.partner_api_webhook_queue ADD CONSTRAINT partner_api_webhook_queue_status_check CHECK (status = ANY (ARRAY['queued'::text, 'delivered'::text, 'cancelled'::text, 'suppressed'::text]));
ALTER TABLE public.partner_api_webhook_queue ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 0;
-- Entitatea evenimentului; fără entitate (agenție, test) evenimentul este barieră: pleacă singur, în ordinea lui.
ALTER TABLE public.partner_api_webhook_queue ADD COLUMN IF NOT EXISTS entity text GENERATED ALWAYS AS (COALESCE(event->'data'->>'listing_id', event->'data'->>'development_id', event->'data'->>'agent_id')) STORED;
CREATE INDEX IF NOT EXISTS partner_webhook_queue_entity ON public.partner_api_webhook_queue(portal, environment, generation, entity, seq) WHERE status = 'queued';

CREATE FUNCTION public.partner_webhook_claim_batch(_owner uuid, _limit integer DEFAULT 5, _portal text DEFAULT NULL, _environment text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; busy integer; free integer; barrier bigint; result jsonb := '[]'::jsonb; part jsonb;
BEGIN
  FOR c IN SELECT w.* FROM partner_api_webhooks w JOIN dynamic_feed_portals p ON p.slug = w.portal
           WHERE w.status = 'active' AND p.active AND p.integration_mode IN ('api','both')
             AND (_portal IS NULL OR w.portal = _portal) AND (_environment IS NULL OR w.environment = _environment)
           ORDER BY w.portal, w.environment LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('partner-webhook-claim:' || c.portal || ':' || c.environment, 0));
    SELECT count(*) INTO busy FROM partner_api_webhook_queue x
      WHERE x.portal = c.portal AND x.environment = c.environment AND x.status = 'queued' AND x.leased_until > now();
    -- Cel mult 5 livrări simultane pe portal; după eșecuri repetate, câte una, ca o adresă căzută să nu fie bombardată.
    free := LEAST(GREATEST(COALESCE(_limit, 5), 1), 5, CASE WHEN c.consecutive_failures >= 5 THEN 1 ELSE 5 END) - busy;
    IF free <= 0 THEN CONTINUE; END IF;
    SELECT min(x.seq) INTO barrier FROM partner_api_webhook_queue x
      WHERE x.portal = c.portal AND x.environment = c.environment AND x.generation = c.generation AND x.status = 'queued' AND x.entity IS NULL;
    WITH picked AS (
      SELECT x.id FROM partner_api_webhook_queue x
      WHERE x.portal = c.portal AND x.environment = c.environment AND x.generation = c.generation AND x.status = 'queued'
        AND x.available_at <= now() AND (x.leased_until IS NULL OR x.leased_until <= now())
        AND (barrier IS NULL OR x.seq <= barrier)
        AND NOT EXISTS (SELECT 1 FROM partner_api_webhook_queue e
                        WHERE e.portal = x.portal AND e.environment = x.environment AND e.generation = x.generation AND e.status = 'queued' AND e.seq < x.seq
                          AND (x.entity IS NULL OR e.entity = x.entity))
      ORDER BY x.priority DESC, x.seq LIMIT free FOR UPDATE OF x SKIP LOCKED),
    upd AS (
      UPDATE partner_api_webhook_queue q SET owner = _owner, leased_until = now() + interval '60 seconds', attempt = q.attempt + 1
      FROM picked WHERE q.id = picked.id
      RETURNING q.id, q.portal, q.environment, q.generation, q.event, q.seq, q.created_at, q.attempt, q.priority)
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id, 'portal', u.portal, 'environment', u.environment, 'generation', u.generation, 'event', u.event,
             'seq', u.seq, 'created_at', u.created_at, 'attempt', u.attempt, 'url', c.url, 'secret_encrypted', c.secret_encrypted) ORDER BY u.priority DESC, u.seq), '[]'::jsonb)
      INTO part FROM upd u;
    result := result || part;
  END LOOP;
  RETURN result;
END $$;

-- Apelul vechi, câte un mesaj: aceeași regulă, ca nicio cale să nu ocolească ordinea sau limita.
CREATE OR REPLACE FUNCTION public.partner_webhook_claim(_owner uuid, _portal text DEFAULT NULL, _environment text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rows jsonb; c record; BEGIN
  FOR c IN SELECT w.portal, w.environment FROM partner_api_webhooks w
           WHERE w.status = 'active' AND (_portal IS NULL OR w.portal = _portal) AND (_environment IS NULL OR w.environment = _environment)
           ORDER BY w.portal, w.environment LOOP
    rows := public.partner_webhook_claim_batch(_owner, 1, c.portal, c.environment);
    IF jsonb_array_length(rows) > 0 THEN RETURN rows->0; END IF;
  END LOOP;
  RETURN NULL;
END $$;

-- Curățarea unui incident de retrageri false. Nu atinge partner_api_events (deci nici /changes), nu șterge nimic.
-- _apply = false doar numără. Rândurile aflate chiar acum în livrare nu sunt atinse.
CREATE FUNCTION public.partner_webhook_incident_cleanup(_portals text[], _w_from timestamptz, _w_to timestamptz, _u_from timestamptz, _u_to timestamptz, _apply boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result jsonb;
BEGIN
  IF _apply THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('partner-webhook-claim:' || w.portal || ':live', 0))
      FROM partner_api_webhooks w WHERE w.portal = ANY(_portals) AND w.environment = 'live' ORDER BY w.portal;
  END IF;
  CREATE TEMP TABLE _in1 ON COMMIT DROP AS
  WITH w AS (
    SELECT q.id, q.portal, q.seq, q.entity, q.status, q.event->>'type' AS type,
      (q.status = 'queued' AND (q.leased_until IS NULL OR q.leased_until <= now())) AS idle,
      (q.status = 'queued' AND q.attempt = 0 AND NOT EXISTS (SELECT 1 FROM partner_api_webhook_deliveries d WHERE d.portal = q.portal AND d.environment = q.environment AND d.seq = q.seq)) AS never_sent,
      CASE WHEN q.event->>'type' = 'listing.withdrawn'
        THEN EXISTS (SELECT 1 FROM partner_api_listing_state s WHERE s.portal = q.portal AND s.property_id::text = q.entity AND s.visible)
        ELSE EXISTS (SELECT 1 FROM partner_api_development_state s WHERE s.portal = q.portal AND s.development_id::text = q.entity AND s.visible) END AS visible_now
    FROM partner_api_webhook_queue q
    WHERE q.portal = ANY(_portals) AND q.environment = 'live' AND q.status IN ('queued','delivered') AND q.entity IS NOT NULL
      AND q.event->>'type' IN ('listing.withdrawn','development.withdrawn')
      AND (q.event->>'occurred_at')::timestamptz >= _w_from AND (q.event->>'occurred_at')::timestamptz < _w_to),
  pair AS (
    SELECT w.*, u.id AS u_id,
      (u.id IS NOT NULL AND u.attempt = 0 AND (u.leased_until IS NULL OR u.leased_until <= now())) AS u_idle,
      -- Repunerea este primul eveniment al entității după retragere.
      (u.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM partner_api_events e WHERE e.portal = w.portal AND e.entity_id::text = w.entity AND e.seq > w.seq AND e.seq < u.seq)) AS u_next,
      -- Conținut neschimbat: nimic atins în anunț sau în fotografii de la ultimul eveniment trimis înaintea incidentului.
      (w.type = 'listing.withdrawn' AND EXISTS (
         SELECT 1 FROM properties p, LATERAL (SELECT COALESCE(
             (SELECT max(e.occurred_at) FROM partner_api_events e WHERE e.portal = w.portal AND e.entity_type = 'listing' AND e.entity_id::text = w.entity AND e.seq < w.seq),
             (SELECT s.first_visible_at FROM partner_api_listing_state s WHERE s.portal = w.portal AND s.property_id::text = w.entity)) AS t0) t
         WHERE p.id::text = w.entity AND t.t0 IS NOT NULL AND p.updated_at <= t.t0
           AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.property_id = p.id AND GREATEST(i.created_at, i.updated_at) > t.t0))) AS unchanged
    FROM w LEFT JOIN LATERAL (
      SELECT x.id, x.attempt, x.leased_until, x.seq FROM partner_api_webhook_queue x
      WHERE x.portal = w.portal AND x.environment = 'live' AND x.status = 'queued' AND x.entity = w.entity AND x.seq > w.seq
        AND x.event->>'type' = replace(w.type, 'withdrawn', 'upserted')
        AND (x.event->>'occurred_at')::timestamptz >= _u_from AND (x.event->>'occurred_at')::timestamptz < _u_to
      ORDER BY x.seq LIMIT 1) u ON true)
  SELECT pair.*,
    (status = 'queued' AND idle AND visible_now) AS stop_w,
    (status = 'queued' AND idle AND visible_now AND never_sent AND u_idle AND u_next AND unchanged) AS stop_u,
    (u_id IS NOT NULL AND u_idle AND NOT (status = 'queued' AND idle AND visible_now AND never_sent AND u_next AND unchanged)
       AND (status = 'delivered' OR (status = 'queued' AND idle AND visible_now AND NOT never_sent))) AS prio_u
  FROM pair;
  SELECT COALESCE(jsonb_object_agg(portal, r), '{}'::jsonb) INTO result FROM (
    SELECT portal, jsonb_build_object(
      'retrageri_in_interval', count(*), 'retrageri_deja_livrate', count(*) FILTER (WHERE status = 'delivered'),
      'retrageri_oprite', count(*) FILTER (WHERE stop_w), 'retrageri_pastrate', count(*) FILTER (WHERE status = 'queued' AND NOT stop_w),
      'repuneri_oprite', count(*) FILTER (WHERE stop_u), 'repuneri_cu_prioritate', count(*) FILTER (WHERE prio_u),
      'repuneri_pastrate_normal', count(*) FILTER (WHERE u_id IS NOT NULL AND NOT stop_u AND NOT prio_u)) AS r
    FROM _in1 GROUP BY portal) x;
  IF _apply THEN
    UPDATE partner_api_webhook_queue q SET status = 'suppressed', owner = NULL, leased_until = NULL
      FROM _in1 t WHERE q.id = t.id AND t.stop_w AND q.status = 'queued' AND (q.leased_until IS NULL OR q.leased_until <= now());
    UPDATE partner_api_webhook_queue q SET status = 'suppressed', owner = NULL, leased_until = NULL
      FROM _in1 t WHERE q.id = t.u_id AND t.stop_u AND q.status = 'queued' AND q.attempt = 0
        AND EXISTS (SELECT 1 FROM partner_api_webhook_queue w WHERE w.id = t.id AND w.status = 'suppressed');
    UPDATE partner_api_webhook_queue q SET priority = 10 FROM _in1 t WHERE q.id = t.u_id AND t.prio_u AND q.status = 'queued';
  END IF;
  DROP TABLE _in1;
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.partner_webhook_claim_batch(uuid, integer, text, text), public.partner_webhook_claim(uuid, text, text),
  public.partner_webhook_incident_cleanup(text[], timestamptz, timestamptz, timestamptz, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_webhook_claim_batch(uuid, integer, text, text), public.partner_webhook_claim(uuid, text, text),
  public.partner_webhook_incident_cleanup(text[], timestamptz, timestamptz, timestamptz, timestamptz, boolean) TO service_role;