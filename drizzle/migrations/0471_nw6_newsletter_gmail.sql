-- NW6 — newsletterul pleacă prin Gmail-ul platformei: oprire la refuzul contului, limită zilnică împreună cu outreach,
-- „Livrate” fără cifră (Gmail nu confirmă livrarea). Numai adăugiri; starea destinatarilor existenți nu se schimbă.
ALTER TABLE public.agency_announcements
  ADD COLUMN IF NOT EXISTS send_hold text,
  ADD COLUMN IF NOT EXISTS send_hold_until timestamptz;
--> statement-breakpoint
ALTER TABLE public.agency_announcements DROP CONSTRAINT IF EXISTS agency_announcements_send_hold_check;
--> statement-breakpoint
ALTER TABLE public.agency_announcements ADD CONSTRAINT agency_announcements_send_hold_check
  CHECK (send_hold IS NULL OR send_hold IN ('auth','forbidden','config','quota','unavailable','daily_limit'));
--> statement-breakpoint
COMMENT ON COLUMN public.agency_announcements.send_hold IS 'NW6: de ce stă trimiterea (cont neconectat, fără drept, neconfigurat, limită). NULL = merge.';
--> statement-breakpoint
COMMENT ON COLUMN public.agency_announcements.send_hold_until IS 'NW6: când se reia singură trimiterea; NULL = numai la „Reia cei eșuați”.';
--> statement-breakpoint
ALTER TABLE public.agency_announcement_recipients ADD COLUMN IF NOT EXISTS channel text;
--> statement-breakpoint
COMMENT ON COLUMN public.agency_announcement_recipients.channel IS 'NW6: prin ce a plecat e-mailul (gmail). NULL = trimis înainte de NW6 sau netrimis.';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS agency_announcement_recipients_sent_at_idx ON public.agency_announcement_recipients (sent_at) WHERE sent_at IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS outreach_recipients_sent_at_idx ON public.outreach_recipients (sent_at) WHERE sent_at IS NOT NULL;
--> statement-breakpoint
-- Limita zilnică a contului Gmail al platformei, pentru newsletter și outreach împreună (sub cele 2.000 ale Google Workspace).
CREATE OR REPLACE FUNCTION public.workspace_gmail_daily_limit() RETURNS integer
 LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$ SELECT 1500 $$;
--> statement-breakpoint
-- Câte e-mailuri au plecat din contul platformei în ultimele 24 de ore și când se eliberează primul loc.
CREATE OR REPLACE FUNCTION public.workspace_gmail_usage() RETURNS TABLE(used integer, frees_at timestamptz)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT count(*)::integer, min(x.t) + interval '24 hours'
    FROM (SELECT o.sent_at AS t FROM public.outreach_recipients o WHERE o.sent_at > now() - interval '24 hours'
          UNION ALL
          SELECT r.sent_at FROM public.agency_announcement_recipients r WHERE r.status = 'sent' AND r.sent_at > now() - interval '24 hours') x
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.agency_announcement_claim(_limit integer DEFAULT 1)
 RETURNS TABLE(recipient_id uuid, announcement_id uuid, email text, token text, category text, subject text, body text, button_label text, button_url text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _due uuid; _used integer; _frees timestamptz; _room integer;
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
  -- NW6 — o pauză cu termen (limită) se ridică singură la termen; una fără termen numai la „Reia cei eșuați”.
  UPDATE public.agency_announcements a SET send_hold = NULL, send_hold_until = NULL, updated_at = now()
   WHERE a.status = 'sending' AND a.send_hold IS NOT NULL AND a.send_hold_until IS NOT NULL AND a.send_hold_until <= now();
  -- NW6 — limita zilnică a contului Gmail, împreună cu outreach: la limită nu se ia nimeni, iar trimiterea continuă a doua zi.
  SELECT u.used, u.frees_at INTO _used, _frees FROM public.workspace_gmail_usage() u;
  _room := public.workspace_gmail_daily_limit() - coalesce(_used, 0);
  IF _room <= 0 THEN
    UPDATE public.agency_announcements a
       SET send_hold = 'daily_limit', send_hold_until = coalesce(_frees, now() + interval '24 hours'), updated_at = now()
     WHERE a.status = 'sending' AND a.send_hold IS NULL
       AND EXISTS (SELECT 1 FROM public.agency_announcement_recipients r WHERE r.announcement_id = a.id AND r.status = 'pending');
    PERFORM public.agency_announcement_finalize();
    RETURN;
  END IF;
  RETURN QUERY
  WITH picked AS (
    SELECT r.id FROM public.agency_announcement_recipients r
      JOIN public.agency_announcements a ON a.id = r.announcement_id
     WHERE a.status = 'sending' AND a.send_hold IS NULL AND r.status = 'pending'
     ORDER BY r.created_at, r.id
     LIMIT greatest(1, least(coalesce(_limit, 1), 50, _room))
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
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.agency_announcement_result(_recipient_id uuid, _ok boolean, _error text DEFAULT NULL::text, _provider_id text DEFAULT NULL::text, _retryable boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.agency_announcement_recipients
     SET status = CASE WHEN _ok THEN 'sent' ELSE 'failed' END,
         sent_at = CASE WHEN _ok THEN now() END,
         error = CASE WHEN _ok THEN NULL ELSE left(coalesce(nullif(btrim(_error), ''), 'Trimiterea a eșuat.'), 500) END,
         retryable = (NOT _ok AND coalesce(_retryable, false)),
         channel = CASE WHEN _ok THEN 'gmail' ELSE channel END,
         provider_message_id = _provider_id, updated_at = now()
   WHERE id = _recipient_id AND status = 'sending';
  PERFORM public.agency_announcement_finalize();
END $function$;
--> statement-breakpoint
-- NW6 — oprește trimiterea newsletterului din care face parte destinatarul. Refuzul contului (auth, forbidden, config)
-- ține până la „Reia cei eșuați”; limita (quota) și contul care nu răspunde (unavailable) pun destinatarul înapoi
-- în așteptare și trimiterea continuă singură, a doua zi, respectiv peste o oră.
CREATE OR REPLACE FUNCTION public.agency_announcement_hold(_recipient_id uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _aid uuid;
BEGIN
  IF _reason NOT IN ('auth','forbidden','config','quota','unavailable') THEN RAISE EXCEPTION 'Motiv necunoscut.'; END IF;
  SELECT r.announcement_id INTO _aid FROM public.agency_announcement_recipients r WHERE r.id = _recipient_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF _reason IN ('quota','unavailable') THEN
    -- Sigur neplecat (429 sau contul nu a putut fi verificat înainte de trimitere): destinatarul așteaptă, fără să fie socotit eșuat.
    UPDATE public.agency_announcement_recipients SET status = 'pending', claimed_at = NULL, updated_at = now()
     WHERE id = _recipient_id AND status = 'sending';
  END IF;
  UPDATE public.agency_announcements
     SET send_hold = _reason, send_hold_until = CASE _reason WHEN 'quota' THEN now() + interval '24 hours' WHEN 'unavailable' THEN now() + interval '1 hour' END, updated_at = now()
   WHERE id = _aid AND status IN ('sending','sent');
END $function$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.agency_announcement_hold(uuid, text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.agency_announcement_hold(uuid, text) TO service_role;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.workspace_gmail_usage() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.workspace_gmail_usage() TO service_role;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.agency_announcement_retry_failed(_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _n integer; _held boolean; _waiting integer;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  SELECT a.send_hold IS NOT NULL INTO _held FROM public.agency_announcements a WHERE a.id = _id AND a.status IN ('sending','sent') FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  UPDATE public.agency_announcement_recipients SET status = 'pending', error = NULL, updated_at = now()
   WHERE announcement_id = _id AND status = 'failed' AND retryable;
  GET DIAGNOSTICS _n = ROW_COUNT;
  -- NW6 — reluarea ridică și oprirea; cei rămași în așteptare pleacă odată cu cei reluați.
  SELECT count(*) INTO _waiting FROM public.agency_announcement_recipients WHERE announcement_id = _id AND status = 'pending';
  IF _n > 0 OR (_held AND _waiting > 0) THEN
    UPDATE public.agency_announcements SET status = 'sending', finished_at = NULL, send_hold = NULL, send_hold_until = NULL, updated_at = now() WHERE id = _id;
  END IF;
  RETURN CASE WHEN _held THEN _waiting ELSE _n END;
END $function$;
--> statement-breakpoint
-- NW6 — „Livrate” rămâne fără cifră când e-mailurile au plecat prin Gmail, care nu confirmă livrarea.
CREATE OR REPLACE FUNCTION public.agency_announcement_results(_id uuid)
 RETURNS TABLE(organization_id uuid, agency text, recipients integer, accepted integer, pending integer, skipped integer, failed integer, delivered integer, clicked integer, clicked_at timestamp with time zone, unsubscribed integer, complained integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _tracked boolean; _button boolean; _confirmed boolean;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Acces permis exclusiv Superadminului.' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(bool_or(r.click_code IS NOT NULL OR r.delivered_at IS NOT NULL OR r.bounced_at IS NOT NULL OR r.complained_at IS NOT NULL), false),
         coalesce(bool_or(r.status = 'sent' AND r.channel IS NULL), false)
    INTO _tracked, _confirmed FROM public.agency_announcement_recipients r WHERE r.announcement_id = _id;
  SELECT coalesce(a.sections @> '[{"type":"buton"}]'::jsonb, false) INTO _button FROM public.agency_announcements a WHERE a.id = _id;
  RETURN QUERY
  SELECT r.organization_id, coalesce(o.name, '—')::text,
         count(*)::integer,
         (count(*) FILTER (WHERE r.status = 'sent'))::integer,
         (count(*) FILTER (WHERE r.status IN ('pending','sending')))::integer,
         (count(*) FILTER (WHERE r.status = 'skipped'))::integer,
         (count(*) FILTER (WHERE r.status = 'failed' OR r.bounced_at IS NOT NULL))::integer,
         CASE WHEN _tracked AND _confirmed THEN (count(*) FILTER (WHERE r.delivered_at IS NOT NULL AND r.bounced_at IS NULL))::integer END,
         CASE WHEN _tracked AND coalesce(_button, false) THEN (count(*) FILTER (WHERE r.clicked_at IS NOT NULL))::integer END,
         min(r.clicked_at),
         CASE WHEN _tracked THEN (count(*) FILTER (WHERE r.unsubscribed_at IS NOT NULL))::integer END,
         (count(*) FILTER (WHERE r.complained_at IS NOT NULL))::integer
    FROM public.agency_announcement_recipients r
    LEFT JOIN public.organizations o ON o.id = r.organization_id
   WHERE r.announcement_id = _id
   GROUP BY r.organization_id, o.name
   ORDER BY lower(coalesce(o.name, '')), r.organization_id;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.agency_announcement_results_list()
 RETURNS TABLE(id uuid, category text, subject text, status text, scheduled_at timestamp with time zone, started_at timestamp with time zone, created_at timestamp with time zone, total integer, accepted integer, failed integer, delivered integer, clicked_agencies integer, unsubscribed integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
           bool_or(r.click_code IS NOT NULL OR r.delivered_at IS NOT NULL OR r.bounced_at IS NOT NULL OR r.complained_at IS NOT NULL) AS tracked,
           coalesce(bool_or(r.status = 'sent' AND r.channel IS NULL), false) AS confirmed
      FROM public.agency_announcement_recipients r GROUP BY r.announcement_id)
  SELECT a.id, a.category, a.subject, a.status, a.scheduled_at, a.started_at, a.created_at,
         coalesce(g.total, 0)::integer, coalesce(g.accepted, 0)::integer, coalesce(g.failed, 0)::integer,
         CASE WHEN a.status IN ('sending','sent') AND g.tracked AND g.confirmed THEN g.delivered::integer END,
         CASE WHEN a.status IN ('sending','sent') AND g.tracked AND a.sections @> '[{"type":"buton"}]'::jsonb THEN g.clicked::integer END,
         CASE WHEN a.status IN ('sending','sent') AND g.tracked AND (a.category IN ('features','portals') OR g.unsubscribed > 0) THEN g.unsubscribed::integer END
    FROM public.agency_announcements a
    LEFT JOIN agg g ON g.aid = a.id
   ORDER BY a.created_at DESC, a.id
   LIMIT 200;
END $function$;
