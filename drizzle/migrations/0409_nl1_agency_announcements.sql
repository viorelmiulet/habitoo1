CREATE TABLE public.agency_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (category IN ('features','portals','maintenance','important')),
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  button_label text,
  button_url text,
  audience text NOT NULL DEFAULT 'admins' CHECK (audience IN ('admins','all_users')),
  organization_ids uuid[],
  in_app boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','sending','sent')),
  scheduled_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.agency_announcements.organization_ids IS 'NULL = toate agențiile eligibile';

CREATE TABLE public.agency_announcement_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.agency_announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed','skipped')),
  error text,
  retryable boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (announcement_id, user_id)
);
CREATE INDEX agency_announcement_recipients_status_idx ON public.agency_announcement_recipients (announcement_id, status);
CREATE INDEX agency_announcement_recipients_user_idx ON public.agency_announcement_recipients (user_id);

CREATE TABLE public.agency_announcement_subscriptions (
  user_id uuid PRIMARY KEY,
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  news_unsubscribed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_announcements TO authenticated;
GRANT SELECT ON public.agency_announcement_recipients, public.agency_announcement_subscriptions TO authenticated;
GRANT ALL ON public.agency_announcements, public.agency_announcement_recipients, public.agency_announcement_subscriptions TO service_role;

ALTER TABLE public.agency_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_announcement_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_announcement_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY agency_announcements_select ON public.agency_announcements FOR SELECT TO authenticated
  USING ((select public.is_superadmin()));
CREATE POLICY agency_announcements_insert ON public.agency_announcements FOR INSERT TO authenticated
  WITH CHECK ((select public.is_superadmin()) AND status = 'draft');
CREATE POLICY agency_announcements_update ON public.agency_announcements FOR UPDATE TO authenticated
  USING ((select public.is_superadmin()) AND status = 'draft')
  WITH CHECK ((select public.is_superadmin()) AND status = 'draft');
CREATE POLICY agency_announcements_delete ON public.agency_announcements FOR DELETE TO authenticated
  USING ((select public.is_superadmin()) AND status = 'draft');
CREATE POLICY agency_announcement_recipients_select ON public.agency_announcement_recipients FOR SELECT TO authenticated
  USING ((select public.is_superadmin()));
CREATE POLICY agency_announcement_subscriptions_select ON public.agency_announcement_subscriptions FOR SELECT TO authenticated
  USING ((select public.is_superadmin()));

-- Destinatarii unei comunicări: o singură regulă pentru previzualizare și pentru trimitere.
CREATE FUNCTION public.agency_announcement_audience(_audience text, _org_ids uuid[], _category text)
RETURNS TABLE(user_id uuid, organization_id uuid, email text, unsubscribed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT DISTINCT ON (lower(btrim(p.email)))
         p.id, o.id, lower(btrim(p.email)),
         (_category IN ('features','portals') AND s.news_unsubscribed_at IS NOT NULL)
    FROM public.organizations o
    JOIN public.profiles p ON p.organization_id = o.id
    LEFT JOIN public.agency_announcement_subscriptions s ON s.user_id = p.id
   WHERE o.is_demo IS NOT TRUE
     AND o.status IN ('active','trial')
     AND o.archived_at IS NULL
     AND p.is_active
     AND p.email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     AND (_org_ids IS NULL OR o.id = ANY(_org_ids))
     AND (_audience = 'all_users' OR EXISTS (
           SELECT 1 FROM public.user_roles r
            WHERE r.user_id = p.id AND r.role = 'agency_admin' AND r.organization_id = o.id))
   ORDER BY lower(btrim(p.email)), p.created_at, p.id
$$;

CREATE FUNCTION public.agency_announcement_preview(_audience text, _org_ids uuid[], _category text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _out jsonb;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'recipients', count(*) FILTER (WHERE NOT a.unsubscribed),
    'unsubscribed', count(*) FILTER (WHERE a.unsubscribed),
    'agencies', count(DISTINCT a.organization_id) FILTER (WHERE NOT a.unsubscribed))
    INTO _out FROM public.agency_announcement_audience(_audience, _org_ids, _category) a;
  RETURN _out;
END $$;

CREATE FUNCTION public.agency_announcement_finalize() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.agency_announcements a SET status = 'sent', finished_at = now(), updated_at = now()
   WHERE a.status = 'sending'
     AND NOT EXISTS (SELECT 1 FROM public.agency_announcement_recipients r
                      WHERE r.announcement_id = a.id AND r.status IN ('pending','sending'));
$$;

-- Pornește trimiterea: fixează destinatarii o singură dată, apoi lucrătorul îi ia pe rând.
CREATE FUNCTION public.agency_announcement_begin(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a public.agency_announcements;
BEGIN
  SELECT * INTO a FROM public.agency_announcements WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR a.status NOT IN ('draft','scheduled') THEN RETURN; END IF;
  IF btrim(a.subject) = '' OR btrim(a.body) = '' THEN
    RAISE EXCEPTION 'Comunicarea nu are subiect sau text.';
  END IF;
  INSERT INTO public.agency_announcement_recipients (announcement_id, user_id, organization_id, email, status, error)
  SELECT _id, x.user_id, x.organization_id, x.email,
         CASE WHEN x.unsubscribed THEN 'skipped' ELSE 'pending' END,
         CASE WHEN x.unsubscribed THEN 'Dezabonat de la noutăți' END
    FROM public.agency_announcement_audience(a.audience, a.organization_ids, a.category) x
  ON CONFLICT (announcement_id, user_id) DO NOTHING;
  INSERT INTO public.agency_announcement_subscriptions (user_id)
  SELECT r.user_id FROM public.agency_announcement_recipients r WHERE r.announcement_id = _id
  ON CONFLICT (user_id) DO NOTHING;
  IF a.in_app THEN
    INSERT INTO public.notifications (organization_id, user_id, type, title, body, link)
    SELECT r.organization_id, r.user_id, 'announcement', a.subject,
           CASE a.category WHEN 'features' THEN 'Funcții noi' WHEN 'portals' THEN 'Portaluri noi'
                           WHEN 'maintenance' THEN 'Mentenanță' ELSE 'Anunț important' END,
           '/app/comunicari/' || _id
      FROM public.agency_announcement_recipients r WHERE r.announcement_id = _id;
  END IF;
  UPDATE public.agency_announcements SET status = 'sending', started_at = now(), updated_at = now() WHERE id = _id;
  PERFORM public.agency_announcement_finalize();
END $$;

CREATE FUNCTION public.agency_announcement_counts(_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'total', count(*), 'pending', count(*) FILTER (WHERE status IN ('pending','sending')),
    'sent', count(*) FILTER (WHERE status = 'sent'), 'failed', count(*) FILTER (WHERE status = 'failed'),
    'skipped', count(*) FILTER (WHERE status = 'skipped'))
    FROM public.agency_announcement_recipients WHERE announcement_id = _id;
$$;

CREATE FUNCTION public.agency_announcement_send(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.agency_announcements WHERE id = _id AND status IN ('draft','scheduled')) THEN
    RAISE EXCEPTION 'Comunicarea a fost deja trimisă sau este în trimitere.';
  END IF;
  PERFORM public.agency_announcement_begin(_id);
  RETURN public.agency_announcement_counts(_id);
END $$;

-- _at NULL anulează programarea (înapoi la ciornă).
CREATE FUNCTION public.agency_announcement_schedule(_id uuid, _at timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a public.agency_announcements;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM public.agency_announcements WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR a.status NOT IN ('draft','scheduled') THEN
    RAISE EXCEPTION 'Comunicarea a fost deja trimisă sau este în trimitere.';
  END IF;
  IF _at IS NULL THEN
    UPDATE public.agency_announcements SET status = 'draft', scheduled_at = NULL, updated_at = now() WHERE id = _id;
    RETURN;
  END IF;
  IF _at <= now() THEN RAISE EXCEPTION 'Alege o dată și o oră din viitor.'; END IF;
  IF btrim(a.subject) = '' OR btrim(a.body) = '' THEN RAISE EXCEPTION 'Comunicarea nu are subiect sau text.'; END IF;
  UPDATE public.agency_announcements SET status = 'scheduled', scheduled_at = _at, updated_at = now() WHERE id = _id;
END $$;

-- Reia doar eșecurile sigure; o trimitere întreruptă (rezultat necunoscut) nu se reia.
CREATE FUNCTION public.agency_announcement_retry_failed(_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _n integer;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.agency_announcements WHERE id = _id AND status IN ('sending','sent') FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  UPDATE public.agency_announcement_recipients SET status = 'pending', error = NULL, updated_at = now()
   WHERE announcement_id = _id AND status = 'failed' AND retryable;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n > 0 THEN
    UPDATE public.agency_announcements SET status = 'sending', finished_at = NULL, updated_at = now() WHERE id = _id;
  END IF;
  RETURN _n;
END $$;

-- Lucrătorul ia destinatarii atomic; un destinatar luat nu mai poate fi luat a doua oară.
CREATE FUNCTION public.agency_announcement_claim(_limit integer DEFAULT 1)
RETURNS TABLE(recipient_id uuid, announcement_id uuid, email text, token text, category text, subject text, body text, button_label text, button_url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _due uuid;
BEGIN
  FOR _due IN SELECT a.id FROM public.agency_announcements a WHERE a.status = 'scheduled' AND a.scheduled_at <= now() LOOP
    PERFORM public.agency_announcement_begin(_due);
  END LOOP;
  UPDATE public.agency_announcement_recipients r
     SET status = 'failed', retryable = false, updated_at = now(),
         error = 'Trimitere întreruptă; rezultat necunoscut, nu se retrimite automat.'
   WHERE r.status = 'sending' AND r.claimed_at < now() - interval '10 minutes';
  UPDATE public.agency_announcement_recipients r
     SET status = 'skipped', error = 'Dezabonat de la noutăți', updated_at = now()
    FROM public.agency_announcements a, public.agency_announcement_subscriptions s
   WHERE r.status = 'pending' AND a.id = r.announcement_id AND a.status = 'sending'
     AND a.category IN ('features','portals')
     AND s.user_id = r.user_id AND s.news_unsubscribed_at IS NOT NULL;
  RETURN QUERY
  WITH picked AS (
    SELECT r.id FROM public.agency_announcement_recipients r
      JOIN public.agency_announcements a ON a.id = r.announcement_id
     WHERE a.status = 'sending' AND r.status = 'pending'
     ORDER BY r.created_at, r.id
     LIMIT greatest(1, least(coalesce(_limit, 1), 50))
     FOR UPDATE OF r SKIP LOCKED
  ), upd AS (
    UPDATE public.agency_announcement_recipients r
       SET status = 'sending', claimed_at = now(), attempts = r.attempts + 1, updated_at = now()
      FROM picked WHERE r.id = picked.id
    RETURNING r.id, r.announcement_id, r.user_id, r.email
  )
  SELECT u.id, u.announcement_id, u.email, s.token, a.category, a.subject, a.body, a.button_label, a.button_url
    FROM upd u
    JOIN public.agency_announcements a ON a.id = u.announcement_id
    LEFT JOIN public.agency_announcement_subscriptions s ON s.user_id = u.user_id;
  PERFORM public.agency_announcement_finalize();
END $$;

CREATE FUNCTION public.agency_announcement_result(_recipient_id uuid, _ok boolean, _error text DEFAULT NULL, _provider_id text DEFAULT NULL, _retryable boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.agency_announcement_recipients
     SET status = CASE WHEN _ok THEN 'sent' ELSE 'failed' END,
         sent_at = CASE WHEN _ok THEN now() END,
         error = CASE WHEN _ok THEN NULL ELSE left(coalesce(nullif(btrim(_error), ''), 'Trimiterea a eșuat.'), 500) END,
         retryable = (NOT _ok AND coalesce(_retryable, false)),
         provider_message_id = _provider_id, updated_at = now()
   WHERE id = _recipient_id AND status = 'sending';
  PERFORM public.agency_announcement_finalize();
END $$;

-- Dezabonare / reabonare cu codul privat din email (fără autentificare).
CREATE FUNCTION public.agency_announcement_unsubscribe(_token text, _subscribe boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _n integer;
BEGIN
  IF _token IS NULL OR _token !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  UPDATE public.agency_announcement_subscriptions
     SET news_unsubscribed_at = CASE WHEN _subscribe THEN NULL ELSE coalesce(news_unsubscribed_at, now()) END,
         updated_at = now()
   WHERE token = _token;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n > 0;
END $$;

CREATE FUNCTION public.agency_announcement_news_get() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.agency_announcement_subscriptions
                      WHERE user_id = auth.uid() AND news_unsubscribed_at IS NOT NULL);
$$;

CREATE FUNCTION public.agency_announcement_news_set(_enabled boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Autentificare necesară.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.agency_announcement_subscriptions (user_id, news_unsubscribed_at)
  VALUES (auth.uid(), CASE WHEN _enabled THEN NULL ELSE now() END)
  ON CONFLICT (user_id) DO UPDATE
    SET news_unsubscribed_at = CASE WHEN _enabled THEN NULL ELSE coalesce(public.agency_announcement_subscriptions.news_unsubscribed_at, now()) END,
        updated_at = now();
  RETURN _enabled;
END $$;

-- Textul complet pentru notificarea din CRM: doar destinatarul acelei comunicări (sau SuperAdmin).
CREATE FUNCTION public.agency_announcement_for_me(_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('category', a.category, 'subject', a.subject, 'body', a.body,
                            'button_label', a.button_label, 'button_url', a.button_url, 'sent_at', a.started_at)
    FROM public.agency_announcements a
   WHERE a.id = _id AND a.status IN ('sending','sent')
     AND (public.is_superadmin() OR (a.in_app AND EXISTS (
           SELECT 1 FROM public.agency_announcement_recipients r
            WHERE r.announcement_id = a.id AND r.user_id = auth.uid())));
$$;

REVOKE EXECUTE ON FUNCTION
  public.agency_announcement_audience(text, uuid[], text),
  public.agency_announcement_finalize(),
  public.agency_announcement_begin(uuid), public.agency_announcement_counts(uuid),
  public.agency_announcement_claim(integer), public.agency_announcement_result(uuid, boolean, text, text, boolean),
  public.agency_announcement_preview(text, uuid[], text), public.agency_announcement_send(uuid),
  public.agency_announcement_schedule(uuid, timestamptz), public.agency_announcement_retry_failed(uuid),
  public.agency_announcement_unsubscribe(text, boolean), public.agency_announcement_news_get(),
  public.agency_announcement_news_set(boolean), public.agency_announcement_for_me(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.agency_announcement_audience(text, uuid[], text),
  public.agency_announcement_finalize(),
  public.agency_announcement_begin(uuid), public.agency_announcement_counts(uuid),
  public.agency_announcement_claim(integer), public.agency_announcement_result(uuid, boolean, text, text, boolean),
  public.agency_announcement_unsubscribe(text, boolean)
  TO service_role;
GRANT EXECUTE ON FUNCTION
  public.agency_announcement_preview(text, uuid[], text), public.agency_announcement_send(uuid),
  public.agency_announcement_schedule(uuid, timestamptz), public.agency_announcement_retry_failed(uuid),
  public.agency_announcement_news_get(), public.agency_announcement_news_set(boolean),
  public.agency_announcement_for_me(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.agency_announcement_unsubscribe(text, boolean) TO anon, authenticated;