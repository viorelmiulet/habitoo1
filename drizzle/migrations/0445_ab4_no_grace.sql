-- AB4 — fără cele 5 zile de după expirare. Accesul se oprește la expirarea abonamentului sau a perioadei
-- gratuite; verificarea rulează la 10 minute. Nimic nu se șterge și nicio dată de expirare nu se schimbă.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS subscription_grace_until timestamptz,
  ADD COLUMN IF NOT EXISTS subscription_expired_notice_for timestamptz,
  ADD COLUMN IF NOT EXISTS subscription_expired_email_for timestamptz;

COMMENT ON COLUMN public.organizations.subscription_grace_until IS
  'AB4: numai pentru agențiile aflate deja în cele 5 zile anunțate la migrare; până atunci contul rămâne funcțional. Nu se mai completează.';
COMMENT ON COLUMN public.organizations.subscription_expired_notice_for IS
  'AB4: termenul (subscription_expires_at) pentru care administratorii au primit notificarea de expirare; un termen nu notifică de două ori.';
COMMENT ON COLUMN public.organizations.subscription_expired_email_for IS
  'AB4: termenul (subscription_expires_at) pentru care a fost revendicat emailul de expirare; un termen nu trimite de două ori.';
COMMENT ON COLUMN public.organizations.subscription_grace_notified_at IS
  'DEPRECATED: regula veche cu 5 zile după expirare; înlocuit de subscription_expired_notice_for.';

-- Excepția: agențiile care sunt acum în cele 5 zile și au primit mesajul „Contul rămâne funcțional încă 5 zile”.
UPDATE public.organizations
   SET subscription_grace_until = subscription_expires_at + interval '5 days'
 WHERE subscription_expires_at IS NOT NULL
   AND archived_at IS NULL
   AND status = 'active'
   AND subscription_grace_notified_at IS NOT NULL
   AND now() >= subscription_expires_at
   AND now() < subscription_expires_at + interval '5 days';

-- Textul notificării de la expirare; același cu `expiredNotice` din src/lib/subscription-expiry.ts.
CREATE OR REPLACE FUNCTION public.subscription_expired_notice(_is_trial boolean, _expires timestamptz)
RETURNS TABLE (title text, body text)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT
    CASE WHEN coalesce(_is_trial, false) THEN 'Perioada gratuită s-a încheiat' ELSE 'Abonamentul a expirat' END,
    CASE WHEN coalesce(_is_trial, false) THEN 'Perioada gratuită a agenției s-a încheiat pe ' ELSE 'Abonamentul agenției a expirat pe ' END
      || to_char(_expires AT TIME ZONE 'Europe/Bucharest', 'DD.MM.YYYY')
      || '. Accesul este oprit, iar datele agenției sunt păstrate. Sună la 0767 941 512 pentru activare.';
$function$;

-- Numele rămâne cel vechi: codul publicat și jobul programat îl apelează așa.
CREATE OR REPLACE FUNCTION public.subscription_enforce_daily()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _org record;
  _suspended jsonb := '[]'::jsonb;
BEGIN
  FOR _org IN
    SELECT id, name, subscription_expires_at, is_trial, subscription_expired_notice_for
    FROM public.organizations
    WHERE subscription_expires_at IS NOT NULL
      AND archived_at IS NULL
      AND status = 'active'
      AND now() >= subscription_expires_at
      AND (subscription_grace_until IS NULL OR now() >= subscription_grace_until)
    FOR UPDATE
  LOOP
    UPDATE public.organizations
      SET status = 'suspended'::org_status,
          suspended_reason = CASE WHEN _org.is_trial THEN 'trial_expired' ELSE 'subscription_expired' END,
          subscription_expired_notice_for = _org.subscription_expires_at,
          updated_at = now()
      WHERE id = _org.id;

    -- O singură notificare pe termen expirat, oricât de des rulează verificarea.
    IF _org.subscription_expired_notice_for IS DISTINCT FROM _org.subscription_expires_at THEN
      INSERT INTO public.notifications (organization_id, user_id, type, title, body, link, created_by)
      SELECT _org.id, ur.user_id, 'subscription', n.title, n.body, '/abonament', NULL
      FROM (SELECT DISTINCT user_id FROM public.user_roles
             WHERE organization_id = _org.id AND role = 'agency_admin') ur
      CROSS JOIN public.subscription_expired_notice(_org.is_trial, _org.subscription_expires_at) n;
    END IF;

    INSERT INTO public.audit_logs (organization_id, action, entity, entity_id, new_values)
    VALUES (_org.id, 'organization.subscription_suspended', 'organizations', _org.id,
            jsonb_build_object('subscription_expires_at', _org.subscription_expires_at,
                               'is_trial', _org.is_trial));

    _suspended := _suspended || jsonb_build_object('id', _org.id, 'name', _org.name, 'is_trial', _org.is_trial);
  END LOOP;

  -- `grace` rămâne în răspuns, mereu gol: codul publicat trimitea din el emailul cu „încă 5 zile”.
  RETURN jsonb_build_object('suspended', _suspended, 'grace', '[]'::jsonb);
END;
$function$;

-- Agențiile cărora li se trimite acum emailul de expirare. Revendicarea se face înaintea trimiterii, deci un
-- termen expirat primește cel mult un email. Termenele expirate de mai mult de 3 zile nu mai primesc nimic.
CREATE OR REPLACE FUNCTION public.subscription_expired_email_claim()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH claimed AS (
    UPDATE public.organizations
       SET subscription_expired_email_for = subscription_expires_at
     WHERE subscription_expires_at IS NOT NULL
       AND subscription_expired_notice_for = subscription_expires_at
       AND subscription_expired_email_for IS DISTINCT FROM subscription_expires_at
       AND archived_at IS NULL
       AND status = 'suspended'
       AND suspended_reason IN ('subscription_expired', 'trial_expired')
       AND subscription_expires_at > now() - interval '3 days'
    RETURNING id, name, subscription_expires_at, is_trial
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'expires_at', subscription_expires_at, 'is_trial', is_trial)), '[]'::jsonb)
  FROM claimed;
$function$;
REVOKE ALL ON FUNCTION public.subscription_expired_email_claim() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscription_expired_email_claim() TO service_role;

-- Verificarea programată: oprește accesul în bază, apoi cheamă ruta numai pentru emailurile de expirare.
-- O rulare fără nimic de făcut nu lasă rând în jurnal.
CREATE OR REPLACE FUNCTION public.subscription_cron_tick()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _res jsonb;
  _run uuid;
  _pending boolean;
BEGIN
  BEGIN
    _res := public.subscription_enforce_daily();
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO public.subscription_cron_runs (ok, result, error)
    VALUES (false, '{}'::jsonb, SQLERRM)
    RETURNING id INTO _run;
    RETURN jsonb_build_object('ok', false, 'run_id', _run, 'error', SQLERRM);
  END;
  IF jsonb_array_length(coalesce(_res -> 'suspended', '[]'::jsonb)) > 0 THEN
    INSERT INTO public.subscription_cron_runs (ok, result)
    VALUES (true, _res)
    RETURNING id INTO _run;
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.organizations
     WHERE subscription_expires_at IS NOT NULL
       AND subscription_expired_notice_for = subscription_expires_at
       AND subscription_expired_email_for IS DISTINCT FROM subscription_expires_at
       AND archived_at IS NULL
       AND status = 'suspended'
       AND suspended_reason IN ('subscription_expired', 'trial_expired')
       AND subscription_expires_at > now() - interval '3 days'
  ) INTO _pending;
  IF _pending THEN
    PERFORM net.http_post(
      url := 'https://crm.habitoo.ro/api/public/cron/subscriptions',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-nonce', public.cron_nonce_issue('subscriptions')),
      body := jsonb_build_object('emailsOnly', true, 'expired', true),
      timeout_milliseconds := 60000);
  END IF;
  RETURN _res || jsonb_build_object('ok', true, 'run_id', _run, 'emails_pending', _pending);
END;
$function$;
REVOKE ALL ON FUNCTION public.subscription_cron_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscription_cron_tick() TO service_role;

-- Ce arată ecranul de blocare și operațiile pentru telefon: motivul, data expirării și dacă cel care întreabă
-- este administratorul agenției. Rândul agenției nu se mai vede prin RLS după oprirea accesului.
CREATE OR REPLACE FUNCTION public.org_access_block_info()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'reason', CASE
      WHEN o.archived_at IS NOT NULL THEN 'archived'
      WHEN o.status = 'suspended' AND o.suspended_reason = 'trial_expired' THEN 'trial_expired'
      WHEN o.status = 'suspended' AND o.suspended_reason = 'subscription_expired' THEN 'expired'
      WHEN o.status = 'suspended' THEN 'suspended'
      WHEN o.status = 'cancelled' THEN 'cancelled'
      WHEN o.status = 'pending_approval' THEN 'pending_approval'
      ELSE NULL END,
    'expires_at', CASE WHEN o.archived_at IS NULL AND o.status = 'suspended'
                        AND o.suspended_reason IN ('subscription_expired', 'trial_expired')
                       THEN o.subscription_expires_at ELSE NULL END,
    'is_admin', EXISTS (SELECT 1 FROM public.user_roles ur
                         WHERE ur.user_id = p.id AND ur.organization_id = o.id AND ur.role = 'agency_admin'))
  FROM public.profiles p
  JOIN public.organizations o ON o.id = p.organization_id
  WHERE p.id = auth.uid();
$function$;
REVOKE ALL ON FUNCTION public.org_access_block_info() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.org_access_block_info() TO authenticated, service_role;
