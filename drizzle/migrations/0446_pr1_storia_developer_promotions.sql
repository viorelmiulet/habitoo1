-- PR1 — Promovări OLX și Storia pe contul de dezvoltator (unitățile din ansambluri).
-- Tipurile permise și limitele folosesc modelul existent, cu portal_key = 'storia_developer':
--   promotion_service_settings (enabled = tip permis, agency_cap = totalul agenției) și
--   promotion_allocations (amount = numărul agentului, used = consumul celui care a apăsat).
-- Nimic din ce există nu își schimbă înțelesul; site-ul publicat nu citește tabelele noi.

-- 1. Setarea agenției: „Agenții pot promova din Habitoo”, oprită implicit.
CREATE TABLE public.storia_promotion_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  agents_can_promote boolean NOT NULL DEFAULT false,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.storia_promotion_settings TO authenticated;
GRANT ALL ON public.storia_promotion_settings TO service_role;
ALTER TABLE public.storia_promotion_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY storia_promotion_settings_read ON public.storia_promotion_settings FOR SELECT TO authenticated
  USING (public.is_superadmin() OR organization_id = public.current_org());
CREATE POLICY storia_promotion_settings_insert ON public.storia_promotion_settings FOR INSERT TO authenticated
  WITH CHECK (public.is_superadmin() OR (public.is_org_admin() AND organization_id = public.current_org()));
CREATE POLICY storia_promotion_settings_update ON public.storia_promotion_settings FOR UPDATE TO authenticated
  USING (public.is_superadmin() OR (public.is_org_admin() AND organization_id = public.current_org()))
  WITH CHECK (public.is_superadmin() OR (public.is_org_admin() AND organization_id = public.current_org()));
CREATE TRIGGER storia_promotion_settings_touch BEFORE UPDATE ON public.storia_promotion_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 2. Cererile de promovare (jurnalul: cine, când, ce tip, câte unități, rezultatul).
CREATE TABLE public.storia_promotion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL,
  promotion_code text NOT NULL,
  duration_days integer,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  total integer NOT NULL DEFAULT 0,
  skipped jsonb NOT NULL DEFAULT '[]'::jsonb,
  stop_reason text,
  stopped_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT storia_promotion_requests_status_check CHECK (status IN ('queued','running','done','stopped')),
  CONSTRAINT storia_promotion_requests_key UNIQUE (organization_id, requested_by, idempotency_key)
);
CREATE INDEX storia_promotion_requests_org_idx ON public.storia_promotion_requests (organization_id, created_at DESC);
GRANT SELECT ON public.storia_promotion_requests TO authenticated;
GRANT ALL ON public.storia_promotion_requests TO service_role;
ALTER TABLE public.storia_promotion_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY storia_promotion_requests_read ON public.storia_promotion_requests FOR SELECT TO authenticated
  USING (public.is_superadmin() OR (organization_id = public.current_org() AND (public.is_org_admin() OR requested_by = auth.uid())));

-- 3. Starea promovărilor pe unitate; rândurile cerute din Habitoo sunt și rândurile cozii.
CREATE TABLE public.storia_unit_promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL REFERENCES public.storia_development_units(id) ON DELETE CASCADE,
  property_id uuid NOT NULL,
  advert_uuid text NOT NULL,
  promotion_code text NOT NULL,
  duration_days integer,
  status text NOT NULL,
  request_id uuid REFERENCES public.storia_promotion_requests(id) ON DELETE SET NULL,
  requested_by uuid,
  counted boolean NOT NULL DEFAULT false,
  vas_uuid text,
  transaction_id text,
  started_at timestamptz,
  expires_at timestamptz,
  olx_url text,
  olx_id text,
  message text,
  attempts integer NOT NULL DEFAULT 0,
  retries integer NOT NULL DEFAULT 0,
  verify boolean NOT NULL DEFAULT false,
  not_before timestamptz,
  lease_until timestamptz,
  last_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT storia_unit_promotions_status_check CHECK (status IN ('queued','sending','requested','active','expired','removed','error','cancelled'))
);
-- Aceeași promovare în așteptare pe aceeași unitate există o singură dată.
CREATE UNIQUE INDEX storia_unit_promotions_waiting_key ON public.storia_unit_promotions (unit_id, promotion_code)
  WHERE status IN ('queued','sending','requested');
CREATE INDEX storia_unit_promotions_unit_idx ON public.storia_unit_promotions (unit_id, promotion_code, created_at DESC);
CREATE INDEX storia_unit_promotions_property_idx ON public.storia_unit_promotions (property_id);
CREATE INDEX storia_unit_promotions_org_idx ON public.storia_unit_promotions (organization_id, status);
CREATE INDEX storia_unit_promotions_request_idx ON public.storia_unit_promotions (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX storia_unit_promotions_queue_idx ON public.storia_unit_promotions (created_at) WHERE status IN ('queued','sending');
CREATE INDEX storia_unit_promotions_vas_idx ON public.storia_unit_promotions (vas_uuid) WHERE vas_uuid IS NOT NULL;
CREATE INDEX storia_unit_promotions_tx_idx ON public.storia_unit_promotions (transaction_id) WHERE transaction_id IS NOT NULL;
GRANT SELECT ON public.storia_unit_promotions TO authenticated;
GRANT ALL ON public.storia_unit_promotions TO service_role;
ALTER TABLE public.storia_unit_promotions ENABLE ROW LEVEL SECURITY;
-- Administratorul vede agenția; agentul numai unitățile lui (aceeași regulă ca la proprietăți).
CREATE POLICY storia_unit_promotions_read ON public.storia_unit_promotions FOR SELECT TO authenticated
  USING (public.is_superadmin() OR (organization_id = public.current_org() AND (public.is_org_admin()
    OR EXISTS (SELECT 1 FROM public.properties p WHERE p.id = storia_unit_promotions.property_id AND p.assigned_to = auth.uid()))));

-- 4. Reguli comune.
CREATE FUNCTION public.storia_promo_instant(_code text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT _code = 'bump' $$;

CREATE FUNCTION public.storia_promo_ts(_value text) RETURNS timestamptz LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN RETURN _value::timestamptz; EXCEPTION WHEN others THEN RETURN NULL; END $$;

-- Activă sau în așteptare: nu se trimite și nu se numără din nou. Reactualizarea („bump”) se încheie la aplicare.
CREATE FUNCTION public.storia_promo_open(_unit uuid, _code text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.storia_unit_promotions p WHERE p.unit_id = _unit AND p.promotion_code = _code
    AND (p.status IN ('queued','sending','requested')
      OR (p.status = 'active' AND NOT public.storia_promo_instant(_code) AND (p.expires_at IS NULL OR p.expires_at > now()))))
$$;

-- Consumul dat înapoi celui care a apăsat, o singură dată pe rând.
CREATE FUNCTION public.storia_promo_refund(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.storia_unit_promotions;
BEGIN
  UPDATE public.storia_unit_promotions SET counted = false, updated_at = now() WHERE id = _id AND counted RETURNING * INTO r;
  IF FOUND AND r.requested_by IS NOT NULL THEN
    PERFORM public.promotion_usage_add(r.organization_id, 'storia_developer', r.promotion_code, r.requested_by, -1);
  END IF;
END $$;

-- Închide cererea când nu mai are nimic de trimis și scrie rezultatul în jurnal.
CREATE FUNCTION public.storia_promo_finish(_request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.storia_promotion_requests; counts jsonb;
BEGIN
  IF _request IS NULL THEN RETURN; END IF;
  SELECT * INTO q FROM public.storia_promotion_requests WHERE id = _request FOR UPDATE;
  IF NOT FOUND OR q.finished_at IS NOT NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.storia_unit_promotions WHERE request_id = _request AND status IN ('queued','sending')) THEN RETURN; END IF;
  SELECT coalesce(jsonb_object_agg(status, n), '{}'::jsonb) INTO counts
    FROM (SELECT status, count(*) n FROM public.storia_unit_promotions WHERE request_id = _request GROUP BY status) s;
  UPDATE public.storia_promotion_requests SET status = CASE WHEN status = 'stopped' THEN 'stopped' ELSE 'done' END,
    finished_at = now(), updated_at = now() WHERE id = _request;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (q.organization_id, q.requested_by, 'storia_promotion.finished', 'storia_promotion_request', q.id,
    jsonb_build_object('promotion_code', q.promotion_code, 'units', q.total, 'skipped', jsonb_array_length(q.skipped),
      'result', counts, 'stopped', q.status = 'stopped', 'stop_reason', q.stop_reason));
END $$;

-- 5. Pornirea unei cereri: drepturi, poartă, limită și rezervare într-o singură tranzacție.
CREATE FUNCTION public.storia_promo_start(
  _actor uuid, _organization_id uuid, _code text, _duration integer, _unit_ids uuid[], _key text, _label text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  is_admin boolean; existing public.storia_promotion_requests; ids uuid[]; rid uuid;
  skipped jsonb := '[]'::jsonb; accepted uuid[] := '{}'; n integer; reason text; x record;
  cap integer; total_used integer; own_amount integer; own_used integer; own_left integer; agency_left integer;
BEGIN
  IF _actor IS NULL OR _organization_id IS NULL THEN RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE = '42501'; END IF;
  is_admin := EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor
    AND (role = 'superadmin' OR (role = 'agency_admin' AND organization_id = _organization_id)));
  IF NOT is_admin THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _actor AND organization_id = _organization_id AND is_active IS NOT FALSE) THEN
      RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE = '42501';
    END IF;
    IF NOT coalesce((SELECT agents_can_promote FROM public.storia_promotion_settings WHERE organization_id = _organization_id), false) THEN
      RAISE EXCEPTION 'Promovarea din Habitoo nu este pornită pentru agenți. Cere administratorului agenției.' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF _code IS NULL OR btrim(_code) = '' OR _key IS NULL OR length(btrim(_key)) < 8 THEN RAISE EXCEPTION 'Cerere invalidă.'; END IF;
  IF _duration IS NOT NULL AND _duration < 1 THEN RAISE EXCEPTION 'Durata promovării nu este validă.'; END IF;

  -- Cererile pentru același tip din aceeași agenție se fac pe rând: limita nu poate fi depășită de două cereri simultane.
  PERFORM pg_advisory_xact_lock(hashtextextended('storia_promo:' || _organization_id::text || ':' || _code, 0));

  -- Apăsarea dublă: aceeași cheie întoarce cererea deja creată.
  SELECT * INTO existing FROM public.storia_promotion_requests
    WHERE organization_id = _organization_id AND requested_by = _actor AND idempotency_key = _key;
  IF FOUND THEN
    RETURN jsonb_build_object('requestId', existing.id, 'duplicate', true, 'total', existing.total, 'skipped', existing.skipped, 'status', existing.status);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.promotion_service_settings WHERE organization_id = _organization_id
      AND portal_key = 'storia_developer' AND service_key = _code AND enabled) THEN
    RAISE EXCEPTION 'Acest tip de promovare nu este permis în agenție.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.portal_connections WHERE organization_id = _organization_id
      AND portal = 'storia_developer' AND status = 'connected') THEN
    RAISE EXCEPTION 'Contul de dezvoltator Storia nu este conectat. Conectează-l din Integrări.';
  END IF;

  SELECT array_agg(v ORDER BY first) INTO ids FROM (SELECT v, min(o) first FROM unnest(_unit_ids) WITH ORDINALITY t(v, o) WHERE v IS NOT NULL GROUP BY v) d;
  IF coalesce(cardinality(ids), 0) < 1 THEN RAISE EXCEPTION 'Alege cel puțin o unitate.'; END IF;
  IF cardinality(ids) > 500 THEN RAISE EXCEPTION 'O cerere poate avea cel mult 500 de unități.'; END IF;

  -- Poarta pe unitate: cele care nu îndeplinesc condițiile sunt sărite, cu motivul.
  FOR x IN
    SELECT t.v AS id, t.o, u.id AS unit_id, u.status, u.external_uuid, u.property_id, p.assigned_to, p.deleted_at, p.id AS pid
      FROM unnest(ids) WITH ORDINALITY t(v, o)
      LEFT JOIN public.storia_development_units u ON u.id = t.v AND u.organization_id = _organization_id
      LEFT JOIN public.properties p ON p.id = u.property_id AND p.organization_id = _organization_id
     ORDER BY t.o
  LOOP
    reason := CASE
      WHEN x.unit_id IS NULL OR x.pid IS NULL THEN 'Unitatea nu a fost găsită.'
      WHEN x.deleted_at IS NOT NULL THEN 'Unitatea a fost ștearsă.'
      WHEN NOT is_admin AND x.assigned_to IS DISTINCT FROM _actor THEN 'Poți promova numai unitățile la care ești agentul responsabil.'
      WHEN x.status <> 'published' OR x.external_uuid IS NULL THEN 'Unitatea nu este publicată pe Storia.'
      WHEN public.storia_promo_open(x.unit_id, _code) THEN 'Promovarea este deja activă sau în așteptare pe această unitate.'
      ELSE NULL END;
    IF reason IS NULL THEN accepted := accepted || x.id;
    ELSE skipped := skipped || jsonb_build_object('unitId', x.id, 'reason', reason); END IF;
  END LOOP;
  n := cardinality(accepted);

  -- Limita: totalul agenției pentru toți; numărul agentului numai pentru agent. Gol = nelimitat, 0 = nimic.
  IF n > 0 THEN
    SELECT agency_cap INTO cap FROM public.promotion_service_settings
      WHERE organization_id = _organization_id AND portal_key = 'storia_developer' AND service_key = _code;
    SELECT coalesce(sum(used), 0) INTO total_used FROM public.promotion_allocations
      WHERE organization_id = _organization_id AND portal_key = 'storia_developer' AND service_key = _code;
    IF NOT is_admin THEN
      SELECT amount, used INTO own_amount, own_used FROM public.promotion_allocations
        WHERE organization_id = _organization_id AND portal_key = 'storia_developer' AND service_key = _code AND user_id = _actor;
      IF own_amount IS NOT NULL THEN
        own_left := greatest(own_amount - coalesce(own_used, 0), 0);
        IF own_amount = 0 THEN
          RAISE EXCEPTION 'Nu ai promovări % alocate. Cere administratorului agenției.', _label USING ERRCODE = 'P0001';
        ELSIF n > own_left THEN
          RAISE EXCEPTION 'Mai ai % promovări % disponibile, iar cererea are % unități. Nu s-a trimis nimic.', own_left, _label, n USING ERRCODE = 'P0001';
        END IF;
      END IF;
    END IF;
    IF cap IS NOT NULL THEN
      agency_left := greatest(cap - total_used, 0);
      IF n > agency_left THEN
        RAISE EXCEPTION 'Agenția mai are % promovări % disponibile, iar cererea are % unități. Nu s-a trimis nimic.', agency_left, _label, n USING ERRCODE = 'P0001';
      END IF;
    END IF;
    PERFORM public.promotion_usage_add(_organization_id, 'storia_developer', _code, _actor, n);
  END IF;

  INSERT INTO public.storia_promotion_requests (organization_id, requested_by, promotion_code, duration_days, idempotency_key, status, total, skipped, finished_at)
  VALUES (_organization_id, _actor, _code, _duration, _key, CASE WHEN n > 0 THEN 'queued' ELSE 'done' END, n, skipped, CASE WHEN n > 0 THEN NULL ELSE now() END)
  RETURNING id INTO rid;
  INSERT INTO public.storia_unit_promotions (organization_id, unit_id, property_id, advert_uuid, promotion_code, duration_days, status, request_id, requested_by, counted, created_at)
  SELECT _organization_id, u.id, u.property_id, lower(u.external_uuid), _code, _duration, 'queued', rid, _actor, true, now() + (t.o * interval '1 microsecond')
    FROM unnest(accepted) WITH ORDINALITY t(v, o) JOIN public.storia_development_units u ON u.id = t.v;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (_organization_id, _actor, 'storia_promotion.requested', 'storia_promotion_request', rid,
    jsonb_build_object('promotion_code', _code, 'duration_days', _duration, 'units', n, 'skipped', jsonb_array_length(skipped)));
  IF n > 0 THEN PERFORM public.portal_publish_arm(); END IF;
  RETURN jsonb_build_object('requestId', rid, 'duplicate', false, 'total', n, 'skipped', skipped, 'status', CASE WHEN n > 0 THEN 'queued' ELSE 'done' END);
END $$;

-- 6. Oprirea: rândurile netrimise își dau consumul înapoi.
CREATE FUNCTION public.storia_promo_stop(_actor uuid, _request uuid, _reason text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.storia_promotion_requests; r record; n integer := 0;
BEGIN
  SELECT * INTO q FROM public.storia_promotion_requests WHERE id = _request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cererea nu a fost găsită.'; END IF;
  -- _actor NULL = oprire făcută de lucrător (refuzul Storia).
  IF _actor IS NOT NULL AND q.requested_by <> _actor AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor
      AND (role = 'superadmin' OR (role = 'agency_admin' AND organization_id = q.organization_id))) THEN
    RAISE EXCEPTION 'Cererea nu a fost găsită.' USING ERRCODE = '42501';
  END IF;
  IF q.status NOT IN ('queued','running') THEN RETURN jsonb_build_object('requestId', q.id, 'status', q.status, 'cancelled', 0); END IF;
  FOR r IN UPDATE public.storia_unit_promotions SET status = 'cancelled', message = coalesce(_reason, 'Oprită înainte de trimitere.'),
      not_before = NULL, lease_until = NULL, updated_at = now() WHERE request_id = _request AND status = 'queued' RETURNING id
  LOOP PERFORM public.storia_promo_refund(r.id); n := n + 1; END LOOP;
  UPDATE public.storia_promotion_requests SET status = 'stopped', stop_reason = coalesce(_reason, 'Oprită de utilizator.'),
    stopped_by = _actor, updated_at = now() WHERE id = _request;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (q.organization_id, _actor, 'storia_promotion.stopped', 'storia_promotion_request', q.id,
    jsonb_build_object('promotion_code', q.promotion_code, 'not_sent', n, 'reason', coalesce(_reason, 'Oprită de utilizator.')));
  PERFORM public.storia_promo_finish(_request);
  RETURN jsonb_build_object('requestId', q.id, 'status', 'stopped', 'cancelled', n);
END $$;

-- 7. Lucrătorul: preia un rând, după ce verifică din nou unitatea, tipul și contul.
CREATE FUNCTION public.storia_promo_claim() RETURNS SETOF public.storia_unit_promotions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.storia_unit_promotions; s record; reason text; u record; guard integer := 0;
BEGIN
  -- O trimitere întreruptă este un răspuns neclar: se citește întâi starea de la Storia.
  FOR s IN SELECT p.id, p.request_id, q.status AS request_status FROM public.storia_unit_promotions p
      LEFT JOIN public.storia_promotion_requests q ON q.id = p.request_id
     WHERE p.status = 'sending' AND p.lease_until < now() FOR UPDATE OF p SKIP LOCKED
  LOOP
    IF s.request_status IN ('queued','running') THEN
      UPDATE public.storia_unit_promotions SET status = 'queued', verify = true, attempts = attempts + 1, lease_until = NULL, not_before = NULL, updated_at = now() WHERE id = s.id;
    ELSE
      UPDATE public.storia_unit_promotions SET status = 'error', lease_until = NULL, updated_at = now(),
        message = 'Trimitere întreruptă; verifică promovarea în contul Storia.' WHERE id = s.id;
      PERFORM public.storia_promo_finish(s.request_id);
    END IF;
  END LOOP;
  LOOP
    guard := guard + 1; EXIT WHEN guard > 200;
    SELECT p.* INTO r FROM public.storia_unit_promotions p JOIN public.storia_promotion_requests q ON q.id = p.request_id
     WHERE p.status = 'queued' AND q.status IN ('queued','running') AND (p.not_before IS NULL OR p.not_before <= now())
     ORDER BY q.created_at, p.created_at, p.id FOR UPDATE OF p SKIP LOCKED LIMIT 1;
    EXIT WHEN NOT FOUND;
    SELECT status, external_uuid INTO u FROM public.storia_development_units WHERE id = r.unit_id;
    reason := CASE
      WHEN u IS NULL OR u.status <> 'published' OR u.external_uuid IS NULL OR lower(u.external_uuid) <> r.advert_uuid THEN 'Unitatea nu mai este publicată pe Storia.'
      WHEN NOT EXISTS (SELECT 1 FROM public.promotion_service_settings WHERE organization_id = r.organization_id
          AND portal_key = 'storia_developer' AND service_key = r.promotion_code AND enabled) THEN 'Tipul de promovare nu mai este permis în agenție.'
      WHEN NOT EXISTS (SELECT 1 FROM public.portal_connections WHERE organization_id = r.organization_id
          AND portal = 'storia_developer' AND status = 'connected') THEN 'Contul de dezvoltator Storia nu mai este conectat.'
      ELSE NULL END;
    IF reason IS NOT NULL THEN
      UPDATE public.storia_unit_promotions SET status = 'cancelled', message = reason, updated_at = now() WHERE id = r.id;
      PERFORM public.storia_promo_refund(r.id);
      PERFORM public.storia_promo_finish(r.request_id);
      CONTINUE;
    END IF;
    UPDATE public.storia_promotion_requests SET status = 'running', updated_at = now() WHERE id = r.request_id AND status = 'queued';
    RETURN QUERY UPDATE public.storia_unit_promotions SET status = 'sending', lease_until = now() + interval '3 minutes', updated_at = now()
      WHERE id = r.id RETURNING *;
    RETURN;
  END LOOP;
END $$;

-- 8. Rezultatul unei trimiteri.
CREATE FUNCTION public.storia_promo_result(
  _id uuid, _outcome text, _vas_uuid text DEFAULT NULL, _transaction_id text DEFAULT NULL, _message text DEFAULT NULL, _delay_seconds integer DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.storia_unit_promotions; q record; failed text;
BEGIN
  SELECT * INTO r FROM public.storia_unit_promotions WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF _outcome = 'requested' THEN
    UPDATE public.storia_unit_promotions SET status = CASE WHEN status = 'sending' THEN 'requested' ELSE status END,
      vas_uuid = coalesce(vas_uuid, _vas_uuid), transaction_id = coalesce(_transaction_id, transaction_id),
      started_at = coalesce(started_at, now()), verify = false, lease_until = NULL, not_before = NULL, updated_at = now()
      WHERE id = _id RETURNING * INTO r;
    -- Eroarea raportată de Storia înaintea răspunsului la trimitere nu poartă anunțul: se leagă acum.
    IF r.status = 'requested' AND (r.vas_uuid IS NOT NULL OR r.transaction_id IS NOT NULL) THEN
      SELECT coalesce(e.parsed_payload->>'error_message', e.parsed_payload->'data'->>'detail') INTO failed
        FROM public.portal_webhook_events e
       WHERE e.portal = 'storia' AND e.received_at > r.created_at - interval '5 minutes'
         AND e.parsed_payload->>'event_type' = 'advert_vas_applied_error'
         AND (e.parsed_payload->>'object_id' = r.vas_uuid OR e.parsed_payload->>'transaction_id' = r.transaction_id)
       ORDER BY e.received_at DESC LIMIT 1;
      IF FOUND THEN
        UPDATE public.storia_unit_promotions SET status = 'error', message = left(coalesce(failed, 'Storia a raportat o eroare la aplicarea promovării.'), 500), updated_at = now() WHERE id = _id;
        PERFORM public.storia_promo_refund(_id);
      END IF;
    END IF;
  ELSIF _outcome IN ('refused','unconfirmed') THEN
    UPDATE public.storia_unit_promotions SET status = 'error', message = left(coalesce(_message, 'Storia a refuzat promovarea.'), 500),
      lease_until = NULL, not_before = NULL, updated_at = now() WHERE id = _id AND status IN ('sending','queued');
    IF FOUND THEN PERFORM public.storia_promo_refund(_id); END IF;
  ELSIF _outcome = 'unclear' THEN
    UPDATE public.storia_unit_promotions SET status = 'queued', verify = true, attempts = attempts + 1, lease_until = NULL,
      not_before = now() + make_interval(secs => coalesce(_delay_seconds, 20)), updated_at = now() WHERE id = _id AND status = 'sending';
  ELSIF _outcome = 'retry' THEN
    IF r.retries >= 10 THEN
      UPDATE public.storia_unit_promotions SET status = 'error', lease_until = NULL, not_before = NULL, updated_at = now(),
        message = left(coalesce(_message, 'Storia nu a răspuns la timp. Încearcă din nou mai târziu.'), 500) WHERE id = _id AND status = 'sending';
      -- După un răspuns neclar nu se dă consumul înapoi: promovarea poate fi aplicată.
      IF FOUND AND NOT r.verify THEN PERFORM public.storia_promo_refund(_id); END IF;
    ELSE
      UPDATE public.storia_unit_promotions SET status = 'queued', retries = retries + 1, lease_until = NULL,
        not_before = now() + make_interval(secs => least(greatest(coalesce(_delay_seconds, 60), 5), 900)), updated_at = now() WHERE id = _id AND status = 'sending';
    END IF;
  ELSIF _outcome = 'forbidden' THEN
    UPDATE public.storia_unit_promotions SET status = 'cancelled', message = _message, lease_until = NULL, not_before = NULL, updated_at = now()
      WHERE id = _id AND status = 'sending';
    IF FOUND THEN PERFORM public.storia_promo_refund(_id); END IF;
    -- Fără dreptul de promovare nu pleacă nimic din agenție: toate cererile ei deschise se opresc.
    FOR q IN SELECT id FROM public.storia_promotion_requests WHERE organization_id = r.organization_id AND status IN ('queued','running') ORDER BY created_at
    LOOP PERFORM public.storia_promo_stop(NULL, q.id, _message); END LOOP;
  ELSE
    RAISE EXCEPTION 'Rezultat necunoscut: %', _outcome;
  END IF;
  PERFORM public.storia_promo_finish(r.request_id);
  RETURN _outcome;
END $$;

-- 9. Evenimentele vas_lifecycle ale unităților din ansambluri. NULL = nu este o unitate de ansamblu (rămâne regula veche).
CREATE FUNCTION public.storia_promo_apply_event(
  _advert_uuid text, _code text, _event text, _vas_uuid text, _transaction_id text, _event_at timestamptz,
  _started_at timestamptz, _expires_at timestamptz, _olx_url text, _olx_id text, _message text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u public.storia_development_units; r public.storia_unit_promotions; has_row boolean := false; target text; at timestamptz := coalesce(_event_at, now());
BEGIN
  IF _event NOT IN ('applied','error','expired','removed') THEN RETURN NULL; END IF;
  IF _advert_uuid IS NOT NULL THEN
    SELECT * INTO u FROM public.storia_development_units WHERE external_uuid = lower(_advert_uuid) LIMIT 1;
    IF NOT FOUND THEN SELECT * INTO u FROM public.storia_development_units WHERE lower(external_uuid) = lower(_advert_uuid) LIMIT 1; END IF;
    IF u.id IS NULL OR _code IS NULL THEN RETURN NULL; END IF;
    IF _vas_uuid IS NOT NULL THEN
      SELECT * INTO r FROM public.storia_unit_promotions WHERE unit_id = u.id AND promotion_code = _code AND vas_uuid = _vas_uuid
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
      has_row := FOUND;
    END IF;
    IF NOT has_row THEN
      SELECT * INTO r FROM public.storia_unit_promotions WHERE unit_id = u.id AND promotion_code = _code
        AND status IN ('sending','requested','active') ORDER BY (status = 'active'), created_at DESC LIMIT 1 FOR UPDATE;
      has_row := FOUND;
    END IF;
  ELSIF _event = 'error' AND (_vas_uuid IS NOT NULL OR _transaction_id IS NOT NULL) THEN
    -- Eroarea nu poartă anunțul: se leagă după identificatorul promovării sau al cererii.
    SELECT * INTO r FROM public.storia_unit_promotions
     WHERE (vas_uuid = _vas_uuid OR transaction_id = _transaction_id OR vas_uuid = _transaction_id OR transaction_id = _vas_uuid)
     ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    has_row := true;
  ELSE
    RETURN NULL;
  END IF;

  target := CASE _event WHEN 'applied' THEN 'active' ELSE _event END;
  IF has_row AND r.last_event_at IS NOT NULL THEN
    IF at < r.last_event_at THEN RETURN 'promovare pe unitate de ansamblu: eveniment vechi ignorat'; END IF;
    IF at = r.last_event_at AND r.status = target THEN RETURN 'promovare pe unitate de ansamblu: eveniment deja aplicat'; END IF;
  END IF;

  IF NOT has_row THEN
    -- Promovare pornită în afara Habitoo (sau din evenimentele vechi): se arată, nu se numără.
    INSERT INTO public.storia_unit_promotions (organization_id, unit_id, property_id, advert_uuid, promotion_code, status, counted,
      vas_uuid, transaction_id, started_at, expires_at, olx_url, olx_id, message, last_event_at, created_at)
    VALUES (u.organization_id, u.id, u.property_id, lower(_advert_uuid), _code, target, false, _vas_uuid, NULL,
      coalesce(_started_at, CASE WHEN _event = 'applied' THEN at END), _expires_at, _olx_url, _olx_id,
      CASE WHEN _event = 'error' THEN left(_message, 500) END, at, coalesce(_started_at, at));
    RETURN format('promovare „%s” pe unitate de ansamblu: %s (neînregistrată până acum)', _code, target);
  END IF;

  IF _event = 'error' THEN
    IF r.status IN ('queued','sending','requested') THEN
      UPDATE public.storia_unit_promotions SET status = 'error', message = left(coalesce(_message, 'Storia a raportat o eroare la aplicarea promovării.'), 500),
        vas_uuid = coalesce(vas_uuid, _vas_uuid), last_event_at = at, lease_until = NULL, not_before = NULL, verify = false, updated_at = now() WHERE id = r.id;
      PERFORM public.storia_promo_refund(r.id);
      PERFORM public.storia_promo_finish(r.request_id);
    ELSE
      UPDATE public.storia_unit_promotions SET message = left(coalesce(_message, message), 500), last_event_at = at, updated_at = now() WHERE id = r.id;
    END IF;
    RETURN format('promovare „%s” pe unitate de ansamblu: eroare raportată de Storia', r.promotion_code);
  END IF;

  UPDATE public.storia_unit_promotions SET status = target,
    vas_uuid = coalesce(_vas_uuid, vas_uuid),
    started_at = coalesce(_started_at, started_at, CASE WHEN _event = 'applied' THEN at END),
    expires_at = coalesce(_expires_at, expires_at),
    olx_url = coalesce(_olx_url, olx_url), olx_id = coalesce(_olx_id, olx_id),
    message = NULL, verify = false, lease_until = NULL, not_before = NULL, last_event_at = at, updated_at = now()
    WHERE id = r.id;
  PERFORM public.storia_promo_finish(r.request_id);
  RETURN format('promovare „%s” pe unitate de ansamblu: %s', _code, target);
END $$;

-- 10. Resetarea consumului unui agent (numai administratorul agenției sau superadminul).
CREATE FUNCTION public.storia_promo_reset_usage(_actor uuid, _organization_id uuid, _user_id uuid, _code text DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF _actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor
      AND (role = 'superadmin' OR (role = 'agency_admin' AND organization_id = _organization_id))) THEN
    RAISE EXCEPTION 'Numai administratorul agenției poate reseta consumul.' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.promotion_usage', 'on', true);
  UPDATE public.promotion_allocations SET used = 0, updated_by = _actor
   WHERE organization_id = _organization_id AND portal_key = 'storia_developer' AND user_id = _user_id
     AND (_code IS NULL OR service_key = _code) AND used <> 0;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.promotion_usage', 'off', true);
  -- Rândurile în așteptare nu mai dau nimic înapoi peste zero: contorul a fost deja adus la zero.
  UPDATE public.storia_unit_promotions SET counted = false WHERE organization_id = _organization_id AND requested_by = _user_id
    AND counted AND (_code IS NULL OR promotion_code = _code);
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (_organization_id, _actor, 'storia_promotion.usage_reset', 'profile', _user_id, jsonb_build_object('promotion_code', _code, 'rows', n));
  RETURN n;
END $$;

REVOKE EXECUTE ON FUNCTION public.storia_promo_open(uuid, text), public.storia_promo_refund(uuid), public.storia_promo_finish(uuid),
  public.storia_promo_start(uuid, uuid, text, integer, uuid[], text, text), public.storia_promo_stop(uuid, uuid, text),
  public.storia_promo_claim(), public.storia_promo_result(uuid, text, text, text, text, integer),
  public.storia_promo_apply_event(text, text, text, text, text, timestamptz, timestamptz, timestamptz, text, text, text),
  public.storia_promo_reset_usage(uuid, uuid, uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storia_promo_open(uuid, text), public.storia_promo_refund(uuid), public.storia_promo_finish(uuid),
  public.storia_promo_start(uuid, uuid, text, integer, uuid[], text, text), public.storia_promo_stop(uuid, uuid, text),
  public.storia_promo_claim(), public.storia_promo_result(uuid, text, text, text, text, integer),
  public.storia_promo_apply_event(text, text, text, text, text, timestamptz, timestamptz, timestamptz, text, text, text),
  public.storia_promo_reset_usage(uuid, uuid, uuid, text) TO service_role;

-- 11. Lucrătorul portalurilor rămâne pornit cât există promovări de trimis (restul condițiilor, neschimbate).
CREATE OR REPLACE FUNCTION public.portal_publish_tick() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'cron' AS $function$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.portal_publish_jobs WHERE status IN ('queued','running') OR contact_update_requested_by IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.storia_development_jobs WHERE status IN ('queued','running'))
 AND NOT EXISTS(SELECT 1 FROM public.mva_initial_syncs WHERE phase NOT IN ('done','error'))
 AND NOT EXISTS(SELECT 1 FROM public.storia_unit_promotions WHERE status IN ('queued','sending'))
 THEN PERFORM cron.unschedule('portal-publish-worker');RETURN;END IF;
 PERFORM public.portal_publish_kick();END $function$;

-- 12. Starea din evenimentele deja primite (inclusiv exporturile OLX active și expirate). Nu numără nimic la consum.
DO $$
DECLARE e record; d jsonb; kind text;
BEGIN
  FOR e IN
    SELECT w.parsed_payload p, w.received_at
      FROM public.portal_webhook_events w
     WHERE w.portal = 'storia' AND w.parsed_payload->>'flow' IN ('vas_lifecycle','publish_vas')
       AND w.parsed_payload->'data'->>'advert_uuid' IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.storia_development_units u WHERE u.external_uuid = lower(w.parsed_payload->'data'->>'advert_uuid'))
     ORDER BY coalesce(public.storia_promo_ts(w.parsed_payload->'data'->>'updated_at'), w.received_at), w.received_at
  LOOP
    d := e.p->'data';
    kind := CASE
      WHEN e.p->>'event_type' LIKE '%applied_success' THEN 'applied'
      WHEN e.p->>'event_type' LIKE '%applied_error' THEN 'error'
      WHEN e.p->>'event_type' LIKE '%expired' THEN 'expired'
      WHEN e.p->>'event_type' LIKE '%removed' THEN 'removed'
      WHEN d->>'status' IN ('applied','expired','removed') THEN d->>'status'
      ELSE NULL END;
    CONTINUE WHEN kind IS NULL;
    PERFORM public.storia_promo_apply_event(
      d->>'advert_uuid', lower(coalesce(d->>'promotion_code', d->>'code')), kind, e.p->>'object_id', NULL,
      coalesce(public.storia_promo_ts(d->>'updated_at'), e.received_at),
      public.storia_promo_ts(d->>'created_at'), public.storia_promo_ts(d->>'expires_at'),
      CASE WHEN d->'custom_fields'->>'olx_url' ~* '^https://(www\.)?olx\.ro/' THEN d->'custom_fields'->>'olx_url' END,
      d->'custom_fields'->>'olx_id', e.p->>'error_message');
  END LOOP;
END $$;
