-- NW4 — rezultatele newsletterului: livrare, apăsări pe buton și dezabonări. Numai adăugiri.
ALTER TABLE public.agency_announcement_recipients
  ADD COLUMN click_code text,
  ADD COLUMN delivered_at timestamptz,
  ADD COLUMN bounced_at timestamptz,
  ADD COLUMN complained_at timestamptz,
  ADD COLUMN clicked_at timestamptz,
  ADD COLUMN unsubscribed_at timestamptz;
COMMENT ON COLUMN public.agency_announcement_recipients.click_code IS 'NW4: cod privat, greu de ghicit, pentru linkul butonului; NULL = trimis înainte de NW4, fără rezultate';
COMMENT ON COLUMN public.agency_announcement_recipients.clicked_at IS 'NW4: prima apăsare a butonului; fără IP și fără browser';
-- Rândurile deja trimise rămân fără cod (rezultatele lor apar ca „–”); cele noi și cele încă netrimise primesc unul.
ALTER TABLE public.agency_announcement_recipients
  ALTER COLUMN click_code SET DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
UPDATE public.agency_announcement_recipients
   SET click_code = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 WHERE status = 'pending' AND click_code IS NULL;
CREATE UNIQUE INDEX agency_announcement_recipients_click_code_key
  ON public.agency_announcement_recipients (click_code) WHERE click_code IS NOT NULL;
CREATE INDEX agency_announcement_recipients_provider_idx
  ON public.agency_announcement_recipients (provider_message_id) WHERE provider_message_id IS NOT NULL;

-- Jurnalul evenimentelor de livrare: cheia evenimentului este unică, deci o retrimitere nu se aplică de două ori.
CREATE TABLE public.agency_announcement_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.agency_announcements(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.agency_announcement_recipients(id) ON DELETE CASCADE,
  event_key text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('delivered','failed','complained')),
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agency_announcement_events_announcement_idx ON public.agency_announcement_events (announcement_id);
CREATE INDEX agency_announcement_events_recipient_idx ON public.agency_announcement_events (recipient_id);
GRANT SELECT ON public.agency_announcement_events TO authenticated;
GRANT ALL ON public.agency_announcement_events TO service_role;
ALTER TABLE public.agency_announcement_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY agency_announcement_events_select ON public.agency_announcement_events FOR SELECT TO authenticated
  USING ((select public.is_superadmin()));

-- Un eveniment Mailgun pentru un e-mail de newsletter. Fiecare fel își scrie propriul moment,
-- deci ordinea în care sosesc evenimentele nu schimbă rezultatul.
CREATE FUNCTION public.agency_announcement_delivery_event(_provider_id text, _event_key text, _kind text, _at timestamptz DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; _n integer; _when timestamptz := coalesce(_at, now());
BEGIN
  IF _kind IS NULL OR _kind NOT IN ('delivered','failed','complained')
     OR coalesce(btrim(_provider_id), '') = '' OR coalesce(btrim(_event_key), '') = '' THEN
    RETURN 'ignored';
  END IF;
  SELECT x.id, x.announcement_id, x.user_id INTO r
    FROM public.agency_announcement_recipients x
   WHERE x.provider_message_id = btrim(_provider_id)
   ORDER BY x.created_at, x.id LIMIT 1;
  IF NOT FOUND THEN RETURN 'unmatched'; END IF;
  INSERT INTO public.agency_announcement_events (announcement_id, recipient_id, event_key, kind, occurred_at)
  VALUES (r.announcement_id, r.id, left(btrim(_event_key), 200), _kind, _when)
  ON CONFLICT (event_key) DO NOTHING;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n = 0 THEN RETURN 'duplicate'; END IF;
  UPDATE public.agency_announcement_recipients x
     SET delivered_at = CASE WHEN _kind = 'delivered' THEN least(coalesce(x.delivered_at, _when), _when) ELSE x.delivered_at END,
         bounced_at = CASE WHEN _kind = 'failed' THEN least(coalesce(x.bounced_at, _when), _when) ELSE x.bounced_at END,
         complained_at = CASE WHEN _kind = 'complained' THEN least(coalesce(x.complained_at, _when), _when) ELSE x.complained_at END,
         unsubscribed_at = CASE WHEN _kind = 'complained' THEN coalesce(x.unsubscribed_at, _when) ELSE x.unsubscribed_at END,
         updated_at = now()
   WHERE x.id = r.id;
  IF _kind = 'complained' THEN
    -- O plângere de spam dezabonează persoana de la noutăți.
    INSERT INTO public.agency_announcement_subscriptions (user_id, news_unsubscribed_at)
    VALUES (r.user_id, _when)
    ON CONFLICT (user_id) DO UPDATE
      SET news_unsubscribed_at = coalesce(public.agency_announcement_subscriptions.news_unsubscribed_at, EXCLUDED.news_unsubscribed_at),
          updated_at = now();
  END IF;
  RETURN _kind;
END $$;

-- Apăsarea butonului: adresa de destinație este numai cea salvată în newsletter.
-- Întoarce NULL pentru un cod necunoscut; numără o singură dată pe destinatar și doar când _count este adevărat.
CREATE FUNCTION public.agency_announcement_click(_code text, _index integer DEFAULT NULL, _count boolean DEFAULT true)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _rid uuid; _sections jsonb; _url text;
BEGIN
  IF _code IS NULL OR _code !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
  SELECT x.id, a.sections INTO _rid, _sections
    FROM public.agency_announcement_recipients x
    JOIN public.agency_announcements a ON a.id = x.announcement_id
   WHERE x.click_code = _code AND a.status IN ('sending','sent');
  IF NOT FOUND OR jsonb_typeof(_sections) IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
  SELECT s.value ->> 'url' INTO _url
    FROM jsonb_array_elements(_sections) WITH ORDINALITY AS s(value, n)
   WHERE s.value ->> 'type' = 'buton'
   ORDER BY (s.n - 1 = coalesce(_index, -1)) DESC, s.n
   LIMIT 1;
  IF _url IS NULL OR _url !~ '^https://[^[:space:]]+$' THEN RETURN NULL; END IF;
  IF coalesce(_count, false) THEN
    UPDATE public.agency_announcement_recipients SET clicked_at = now(), updated_at = now()
     WHERE id = _rid AND clicked_at IS NULL;
  END IF;
  RETURN _url;
END $$;

-- Dezabonarea pornită dintr-un newsletter se notează la acel newsletter (codul de dezabonare și cel al
-- destinatarului trebuie să fie ale aceleiași persoane). Reabonarea imediată o șterge.
CREATE FUNCTION public.agency_announcement_unsubscribe_from(_token text, _code text, _subscribe boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _n integer;
BEGIN
  IF _token IS NULL OR _token !~ '^[a-f0-9]{64}$' OR _code IS NULL OR _code !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  UPDATE public.agency_announcement_recipients x
     SET unsubscribed_at = CASE WHEN coalesce(_subscribe, false) THEN (CASE WHEN x.complained_at IS NULL THEN NULL ELSE x.unsubscribed_at END)
                                ELSE coalesce(x.unsubscribed_at, now()) END,
         updated_at = now()
    FROM public.agency_announcement_subscriptions s
   WHERE s.token = _token AND x.click_code = _code AND x.user_id = s.user_id;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n > 0;
END $$;

-- Lista cu rezultate. NULL = nu există date (ciornă, trimis înainte de NW4, fără buton), afișat ca „–”.
CREATE FUNCTION public.agency_announcement_results_list()
RETURNS TABLE(id uuid, category text, subject text, status text, scheduled_at timestamptz, started_at timestamptz, created_at timestamptz,
              total integer, accepted integer, failed integer, delivered integer, clicked_agencies integer, unsubscribed integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  WITH agg AS (
    SELECT r.announcement_id AS aid,
           count(*) AS total,
           count(*) FILTER (WHERE r.status = 'sent') AS accepted,
           count(*) FILTER (WHERE r.status = 'failed' OR r.bounced_at IS NOT NULL) AS failed,
           count(*) FILTER (WHERE r.delivered_at IS NOT NULL AND r.bounced_at IS NULL) AS delivered,
           count(DISTINCT r.organization_id) FILTER (WHERE r.clicked_at IS NOT NULL) AS clicked,
           count(*) FILTER (WHERE r.unsubscribed_at IS NOT NULL) AS unsubscribed,
           bool_or(r.click_code IS NOT NULL OR r.delivered_at IS NOT NULL OR r.bounced_at IS NOT NULL OR r.complained_at IS NOT NULL) AS tracked
      FROM public.agency_announcement_recipients r GROUP BY r.announcement_id)
  SELECT a.id, a.category, a.subject, a.status, a.scheduled_at, a.started_at, a.created_at,
         coalesce(g.total, 0)::integer, coalesce(g.accepted, 0)::integer, coalesce(g.failed, 0)::integer,
         CASE WHEN a.status IN ('sending','sent') AND g.tracked THEN g.delivered::integer END,
         CASE WHEN a.status IN ('sending','sent') AND g.tracked AND a.sections @> '[{"type":"buton"}]'::jsonb THEN g.clicked::integer END,
         CASE WHEN a.status IN ('sending','sent') AND g.tracked AND (a.category IN ('features','portals') OR g.unsubscribed > 0) THEN g.unsubscribed::integer END
    FROM public.agency_announcements a
    LEFT JOIN agg g ON g.aid = a.id
   ORDER BY a.created_at DESC, a.id
   LIMIT 200;
END $$;

-- Cele trei cifre de deasupra listei.
CREATE FUNCTION public.agency_announcement_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _total integer; _subscribed integer; _month integer; _last record; _clicked integer; _has boolean := false;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  SELECT count(DISTINCT x.organization_id), count(DISTINCT x.organization_id) FILTER (WHERE NOT x.unsubscribed)
    INTO _total, _subscribed
    FROM public.agency_announcement_audience('admins', NULL, 'features') x;
  SELECT count(*) INTO _month FROM public.agency_announcements a
   WHERE a.status IN ('sending','sent')
     AND a.started_at >= (date_trunc('month', now() AT TIME ZONE 'Europe/Bucharest') AT TIME ZONE 'Europe/Bucharest');
  SELECT a.id, a.subject, a.sections INTO _last FROM public.agency_announcements a
   WHERE a.status IN ('sending','sent') AND a.started_at IS NOT NULL
   ORDER BY a.started_at DESC, a.id LIMIT 1;
  IF FOUND AND _last.sections @> '[{"type":"buton"}]'::jsonb THEN
    SELECT count(DISTINCT r.organization_id) FILTER (WHERE r.clicked_at IS NOT NULL), coalesce(bool_or(r.click_code IS NOT NULL), false)
      INTO _clicked, _has
      FROM public.agency_announcement_recipients r WHERE r.announcement_id = _last.id;
  END IF;
  RETURN jsonb_build_object(
    'agencies_total', _total, 'agencies_subscribed', _subscribed, 'sent_this_month', _month,
    'last_subject', _last.subject, 'last_clicked_agencies', CASE WHEN _has THEN _clicked END);
END $$;

-- Rezultatele unui newsletter, pe agenție.
CREATE FUNCTION public.agency_announcement_results(_id uuid)
RETURNS TABLE(organization_id uuid, agency text, recipients integer, accepted integer, pending integer, skipped integer,
              failed integer, delivered integer, clicked integer, clicked_at timestamptz, unsubscribed integer, complained integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _tracked boolean; _button boolean;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(bool_or(r.click_code IS NOT NULL OR r.delivered_at IS NOT NULL OR r.bounced_at IS NOT NULL OR r.complained_at IS NOT NULL), false)
    INTO _tracked FROM public.agency_announcement_recipients r WHERE r.announcement_id = _id;
  SELECT coalesce(a.sections @> '[{"type":"buton"}]'::jsonb, false) INTO _button FROM public.agency_announcements a WHERE a.id = _id;
  RETURN QUERY
  SELECT r.organization_id, coalesce(o.name, '—')::text,
         count(*)::integer,
         (count(*) FILTER (WHERE r.status = 'sent'))::integer,
         (count(*) FILTER (WHERE r.status IN ('pending','sending')))::integer,
         (count(*) FILTER (WHERE r.status = 'skipped'))::integer,
         (count(*) FILTER (WHERE r.status = 'failed' OR r.bounced_at IS NOT NULL))::integer,
         CASE WHEN _tracked THEN (count(*) FILTER (WHERE r.delivered_at IS NOT NULL AND r.bounced_at IS NULL))::integer END,
         CASE WHEN _tracked AND coalesce(_button, false) THEN (count(*) FILTER (WHERE r.clicked_at IS NOT NULL))::integer END,
         min(r.clicked_at),
         CASE WHEN _tracked THEN (count(*) FILTER (WHERE r.unsubscribed_at IS NOT NULL))::integer END,
         (count(*) FILTER (WHERE r.complained_at IS NOT NULL))::integer
    FROM public.agency_announcement_recipients r
    LEFT JOIN public.organizations o ON o.id = r.organization_id
   WHERE r.announcement_id = _id
   GROUP BY r.organization_id, o.name
   ORDER BY lower(coalesce(o.name, '')), r.organization_id;
END $$;

REVOKE EXECUTE ON FUNCTION
  public.agency_announcement_delivery_event(text, text, text, timestamptz),
  public.agency_announcement_click(text, integer, boolean),
  public.agency_announcement_unsubscribe_from(text, text, boolean),
  public.agency_announcement_results_list(), public.agency_announcement_overview(), public.agency_announcement_results(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.agency_announcement_delivery_event(text, text, text, timestamptz),
  public.agency_announcement_click(text, integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.agency_announcement_unsubscribe_from(text, text, boolean) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.agency_announcement_results_list(), public.agency_announcement_overview(), public.agency_announcement_results(uuid)
  TO authenticated, service_role;
