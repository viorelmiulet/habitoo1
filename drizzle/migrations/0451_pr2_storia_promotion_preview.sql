-- PR2 — pasul de verificare al promovărilor pe contul de dezvoltator Storia.
-- Poarta pe unitate și limita ies din `storia_promo_start` în două funcții pe care le folosesc și pornirea, și verificarea:
-- ce arată ecranul înainte de apăsare este exact ce face pornirea. Nimic nu se scrie la verificare; nicio setare nu se schimbă.

-- 1. Poarta pe unitate: NULL = se poate promova; altfel motivul pentru care este sărită.
CREATE FUNCTION public.storia_promo_gate(_actor uuid, _organization_id uuid, _is_admin boolean, _code text, _ids uuid[])
RETURNS TABLE (id uuid, ord bigint, reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.v, t.o, CASE
      WHEN u.id IS NULL OR p.id IS NULL THEN 'Unitatea nu a fost găsită.'
      WHEN p.deleted_at IS NOT NULL THEN 'Unitatea a fost ștearsă.'
      WHEN NOT _is_admin AND p.assigned_to IS DISTINCT FROM _actor THEN 'Poți promova numai unitățile la care ești agentul responsabil.'
      WHEN u.status <> 'published' OR u.external_uuid IS NULL THEN 'Unitatea nu este publicată pe Storia.'
      WHEN public.storia_promo_open(u.id, _code) THEN 'Promovarea este deja activă sau în așteptare pe această unitate.'
      ELSE NULL END
    FROM unnest(_ids) WITH ORDINALITY t(v, o)
    LEFT JOIN public.storia_development_units u ON u.id = t.v AND u.organization_id = _organization_id
    LEFT JOIN public.properties p ON p.id = u.property_id AND p.organization_id = _organization_id
   ORDER BY t.o
$$;

-- 2. Limita: totalul agenției pentru toți; numărul agentului numai pentru agent. Gol = nelimitat, 0 = nimic.
--    `refusal` = textul cu care se refuză o cerere de _n unități (NULL = încape).
CREATE FUNCTION public.storia_promo_limit(_actor uuid, _organization_id uuid, _is_admin boolean, _code text, _label text, _n integer)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE cap integer; total_used integer; own_amount integer; own_used integer; own_left integer; agency_left integer; refusal text;
BEGIN
  SELECT agency_cap INTO cap FROM public.promotion_service_settings
    WHERE organization_id = _organization_id AND portal_key = 'storia_developer' AND service_key = _code;
  SELECT coalesce(sum(used), 0) INTO total_used FROM public.promotion_allocations
    WHERE organization_id = _organization_id AND portal_key = 'storia_developer' AND service_key = _code;
  IF NOT _is_admin THEN
    SELECT amount, used INTO own_amount, own_used FROM public.promotion_allocations
      WHERE organization_id = _organization_id AND portal_key = 'storia_developer' AND service_key = _code AND user_id = _actor;
    IF own_amount IS NOT NULL THEN
      own_left := greatest(own_amount - coalesce(own_used, 0), 0);
      IF own_amount = 0 THEN
        refusal := format('Nu ai promovări %s alocate. Cere administratorului agenției.', _label);
      ELSIF _n > own_left THEN
        refusal := format('Mai ai %s promovări %s disponibile, iar cererea are %s unități. Nu s-a trimis nimic.', own_left, _label, _n);
      END IF;
    END IF;
  END IF;
  IF cap IS NOT NULL THEN
    agency_left := greatest(cap - total_used, 0);
    IF refusal IS NULL AND _n > agency_left THEN
      refusal := format('Agenția mai are %s promovări %s disponibile, iar cererea are %s unități. Nu s-a trimis nimic.', agency_left, _label, _n);
    END IF;
  END IF;
  RETURN jsonb_build_object('ownLeft', own_left, 'agencyLeft', agency_left, 'refusal', refusal);
END $$;

-- 3. Pornirea: aceleași verificări și aceleași texte ca până acum, prin cele două funcții de mai sus.
CREATE OR REPLACE FUNCTION public.storia_promo_start(
  _actor uuid, _organization_id uuid, _code text, _duration integer, _unit_ids uuid[], _key text, _label text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  is_admin boolean; existing public.storia_promotion_requests; ids uuid[]; rid uuid;
  skipped jsonb := '[]'::jsonb; accepted uuid[] := '{}'; n integer; x record; lim jsonb;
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
  FOR x IN SELECT g.id, g.reason FROM public.storia_promo_gate(_actor, _organization_id, is_admin, _code, ids) g ORDER BY g.ord
  LOOP
    IF x.reason IS NULL THEN accepted := accepted || x.id;
    ELSE skipped := skipped || jsonb_build_object('unitId', x.id, 'reason', x.reason); END IF;
  END LOOP;
  n := cardinality(accepted);

  IF n > 0 THEN
    lim := public.storia_promo_limit(_actor, _organization_id, is_admin, _code, _label, n);
    IF lim->>'refusal' IS NOT NULL THEN RAISE EXCEPTION '%', lim->>'refusal' USING ERRCODE = 'P0001'; END IF;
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

-- 4. Verificarea dinaintea pornirii: câte anunțuri s-ar promova, care se sar și de ce, câte promovări rămân după.
--    `blocked` = motivul pentru care pornirea ar fi refuzată acum (același text ca la pornire). Nu scrie nimic.
CREATE FUNCTION public.storia_promo_preview(_actor uuid, _organization_id uuid, _code text, _unit_ids uuid[], _label text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE is_admin boolean; ids uuid[]; skipped jsonb := '[]'::jsonb; accepted uuid[] := '{}'; n integer; x record; lim jsonb; blocked text; own_left integer; agency_left integer; left_now integer;
BEGIN
  IF _actor IS NULL OR _organization_id IS NULL THEN RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE = '42501'; END IF;
  is_admin := EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor
    AND (role = 'superadmin' OR (role = 'agency_admin' AND organization_id = _organization_id)));
  IF NOT is_admin AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _actor AND organization_id = _organization_id AND is_active IS NOT FALSE) THEN
    RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE = '42501';
  END IF;
  IF _code IS NULL OR btrim(_code) = '' THEN RAISE EXCEPTION 'Cerere invalidă.'; END IF;
  SELECT array_agg(v ORDER BY first) INTO ids FROM (SELECT v, min(o) first FROM unnest(_unit_ids) WITH ORDINALITY t(v, o) WHERE v IS NOT NULL GROUP BY v) d;
  IF coalesce(cardinality(ids), 0) < 1 THEN RAISE EXCEPTION 'Alege cel puțin o unitate.'; END IF;
  IF cardinality(ids) > 500 THEN RAISE EXCEPTION 'O cerere poate avea cel mult 500 de unități.'; END IF;

  IF NOT is_admin AND NOT coalesce((SELECT agents_can_promote FROM public.storia_promotion_settings WHERE organization_id = _organization_id), false) THEN
    blocked := 'Promovarea din Habitoo nu este pornită pentru agenți. Cere administratorului agenției.';
  ELSIF NOT EXISTS (SELECT 1 FROM public.promotion_service_settings WHERE organization_id = _organization_id
      AND portal_key = 'storia_developer' AND service_key = _code AND enabled) THEN
    blocked := 'Acest tip de promovare nu este permis în agenție.';
  ELSIF NOT EXISTS (SELECT 1 FROM public.portal_connections WHERE organization_id = _organization_id
      AND portal = 'storia_developer' AND status = 'connected') THEN
    blocked := 'Contul de dezvoltator Storia nu este conectat. Conectează-l din Integrări.';
  END IF;

  FOR x IN SELECT g.id, g.reason FROM public.storia_promo_gate(_actor, _organization_id, is_admin, _code, ids) g ORDER BY g.ord
  LOOP
    IF x.reason IS NULL THEN accepted := accepted || x.id;
    ELSE skipped := skipped || jsonb_build_object('unitId', x.id, 'reason', x.reason); END IF;
  END LOOP;
  n := cardinality(accepted);

  lim := public.storia_promo_limit(_actor, _organization_id, is_admin, _code, _label, n);
  own_left := (lim->>'ownLeft')::integer; agency_left := (lim->>'agencyLeft')::integer;
  left_now := CASE WHEN own_left IS NULL THEN agency_left WHEN agency_left IS NULL THEN own_left ELSE least(own_left, agency_left) END;
  IF blocked IS NULL AND n > 0 THEN blocked := lim->>'refusal'; END IF;
  RETURN jsonb_build_object('total', n, 'accepted', to_jsonb(accepted), 'skipped', skipped, 'blocked', blocked,
    'remainingBefore', left_now, 'remainingAfter', CASE WHEN left_now IS NULL THEN NULL ELSE greatest(left_now - n, 0) END);
END $$;

REVOKE EXECUTE ON FUNCTION public.storia_promo_gate(uuid, uuid, boolean, text, uuid[]), public.storia_promo_limit(uuid, uuid, boolean, text, text, integer),
  public.storia_promo_preview(uuid, uuid, text, uuid[], text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storia_promo_gate(uuid, uuid, boolean, text, uuid[]), public.storia_promo_limit(uuid, uuid, boolean, text, text, integer),
  public.storia_promo_preview(uuid, uuid, text, uuid[], text) TO service_role;
