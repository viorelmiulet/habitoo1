-- DU1: cont dual (administrator de agenție + administrator de platformă), cu două spații pe sesiune.
-- Contul „dual” = rolul `superadmin` și o agenție pe profil. Pentru el, rolul `superadmin` contează numai în sesiunea
-- care a ales spațiul platformei (`workspace_sessions`); lipsa alegerii = spațiul agenției. Conturile cu un singur rol
-- (inclusiv superadminul fără agenție) primesc exact rezultatele de până acum. Nimic nu dă rolul cuiva.

CREATE TABLE public.workspace_sessions (
  session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  workspace text NOT NULL CHECK (workspace IN ('agency', 'platform')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workspace_sessions_user_idx ON public.workspace_sessions (user_id, updated_at DESC);
REVOKE ALL ON TABLE public.workspace_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.workspace_sessions TO service_role;
ALTER TABLE public.workspace_sessions ENABLE ROW LEVEL SECURITY;
-- Fără politici: tabela se citește și se scrie numai prin funcțiile de mai jos.

-- Sesiunea celui care cheamă, din tokenul verificat de server. O valoare care nu e uuid înseamnă „fără sesiune”.
CREATE FUNCTION public.workspace_session_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN v ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN v::uuid END
    FROM (SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id' AS v) s
$$;

-- Cont dual: are rolul de platformă și aparține unei agenții.
CREATE FUNCTION public.workspace_dual(_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role = 'superadmin')
     AND EXISTS (SELECT 1 FROM public.profiles WHERE id = _user AND organization_id IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.workspace_dual(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.workspace_dual(uuid) TO service_role;

-- Rolul de platformă al celui care cheamă, în sesiunea lui. Contul cu un singur rol: ca până acum.
CREATE OR REPLACE FUNCTION public.is_superadmin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'superadmin') THEN false
    WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND organization_id IS NOT NULL) THEN true
    ELSE EXISTS (SELECT 1 FROM public.workspace_sessions s
                  WHERE s.session_id = public.workspace_session_id() AND s.user_id = auth.uid() AND s.workspace = 'platform')
  END
$$;

-- Rolul altui cont rămâne ce este; rolul de platformă al celui care cheamă urmează spațiul sesiunii lui.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND (_role <> 'superadmin' OR auth.uid() IS NULL OR _user_id <> auth.uid() OR public.is_superadmin());
$$;

CREATE OR REPLACE FUNCTION public.is_org_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.is_superadmin() OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'agency_admin' AND organization_id = public.current_org()
  );
$$;

-- Spațiul celui care cheamă: NULL pentru contul cu un singur rol, altfel 'agency' sau 'platform'.
CREATE FUNCTION public.workspace_caller_space() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN auth.uid() IS NULL OR NOT public.workspace_dual(auth.uid()) THEN NULL
              WHEN public.is_superadmin() THEN 'platform' ELSE 'agency' END
$$;
REVOKE ALL ON FUNCTION public.workspace_caller_space() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workspace_caller_space() TO authenticated, service_role;

-- Pentru funcțiile care primesc actorul ca parametru. Cu cheia de serviciu, spațiul platformei al unui cont dual
-- trebuie spus de server (antetul `x-habitoo-space`), după ce acesta a verificat sesiunea; altfel este agenția.
CREATE FUNCTION public.platform_actor(_actor uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _actor IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'superadmin')
     AND (NOT public.workspace_dual(_actor)
          OR (_actor = auth.uid() AND public.is_superadmin())
          OR (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
              AND coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-habitoo-space', '') = 'platform'))
$$;
REVOKE ALL ON FUNCTION public.platform_actor(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_actor(uuid) TO service_role;

-- Pentru codul de server care lucrează cu cheia de serviciu: rolul de platformă al contului, în sesiunea dată.
CREATE FUNCTION public.platform_role_active(_user uuid, _session uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role = 'superadmin')
     AND (NOT public.workspace_dual(_user)
          OR EXISTS (SELECT 1 FROM public.workspace_sessions s
                      WHERE s.session_id = _session AND s.user_id = _user AND s.workspace = 'platform'))
$$;
REVOKE ALL ON FUNCTION public.platform_role_active(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_role_active(uuid, uuid) TO service_role;

-- Ce află interfața: dacă există butonul și în ce spațiu este sesiunea.
CREATE FUNCTION public.workspace_state() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'dual', auth.uid() IS NOT NULL AND public.workspace_dual(auth.uid()),
    'workspace', CASE WHEN public.is_superadmin() THEN 'platform' ELSE 'agency' END)
$$;
REVOKE ALL ON FUNCTION public.workspace_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workspace_state() TO authenticated, service_role;

-- Comutarea. Orice altceva decât 'platform' înseamnă agenția; un cont care nu e dual nu scrie nimic și nu câștigă nimic.
CREATE FUNCTION public.workspace_set(_workspace text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); sid uuid := public.workspace_session_id();
  target text := CASE WHEN _workspace = 'platform' THEN 'platform' ELSE 'agency' END;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE = '42501'; END IF;
  IF NOT public.workspace_dual(uid) THEN RETURN public.workspace_state(); END IF;
  IF sid IS NULL THEN RAISE EXCEPTION 'Sesiunea nu a putut fi recunoscută. Ieși din cont și intră din nou.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.workspace_sessions (session_id, user_id, workspace, updated_at) VALUES (sid, uid, target, now())
  ON CONFLICT (session_id) DO UPDATE SET user_id = excluded.user_id, workspace = excluded.workspace, updated_at = now();
  DELETE FROM public.workspace_sessions WHERE user_id = uid AND session_id <> sid AND updated_at < now() - interval '90 days';
  RETURN public.workspace_state();
END $$;
REVOKE ALL ON FUNCTION public.workspace_set(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workspace_set(text) TO authenticated, service_role;

-- Contul dual nu își vede rândul de platformă cât este în spațiul agenției: tot ce citește rolurile lui îl vede administrator de agenție.
ALTER POLICY roles_select ON public.user_roles USING (
  public.is_superadmin()
  OR ((user_id = auth.uid() OR organization_id = public.current_org())
      AND NOT (role = 'superadmin' AND user_id = auth.uid() AND (SELECT public.workspace_caller_space()) = 'agency'))
);

-- Clopoțelul contului dual: înștiințările platformei (legături /superadmin) numai în spațiul platformei, celelalte numai în al agenției.
CREATE POLICY notif_workspace_sel ON public.notifications AS RESTRICTIVE FOR SELECT TO authenticated USING (
  (SELECT public.workspace_caller_space()) IS NULL
  OR (coalesce(link, '') LIKE '/superadmin%') = ((SELECT public.workspace_caller_space()) = 'platform')
);
CREATE POLICY notif_workspace_upd ON public.notifications AS RESTRICTIVE FOR UPDATE TO authenticated USING (
  (SELECT public.workspace_caller_space()) IS NULL
  OR (coalesce(link, '') LIKE '/superadmin%') = ((SELECT public.workspace_caller_space()) = 'platform')
);

-- Jurnalul de audit reține spațiul în care s-a făcut acțiunea.
ALTER TABLE public.audit_logs ADD COLUMN workspace text CHECK (workspace IS NULL OR workspace IN ('agency', 'platform'));
COMMENT ON COLUMN public.audit_logs.workspace IS 'Spațiul în care a lucrat actorul: agency sau platform; gol la acțiunile fără actor.';

CREATE FUNCTION public.audit_workspace(_actor uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN _actor IS NULL THEN NULL
    WHEN NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'superadmin') THEN 'agency'
    WHEN NOT public.workspace_dual(_actor) THEN 'platform'
    WHEN _actor = auth.uid() THEN CASE WHEN public.is_superadmin() THEN 'platform' ELSE 'agency' END
    WHEN public.platform_actor(_actor) THEN 'platform'
    -- Scriere cu cheia de serviciu, fără spațiul spus de server: ultima alegere a contului, altfel agenția.
    ELSE coalesce((SELECT s.workspace FROM public.workspace_sessions s WHERE s.user_id = _actor ORDER BY s.updated_at DESC LIMIT 1), 'agency')
  END
$$;
REVOKE ALL ON FUNCTION public.audit_workspace(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_workspace(uuid) TO service_role;

CREATE FUNCTION public.audit_logs_set_workspace() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  -- Numai serverul (cheia de serviciu) poate spune el spațiul; altfel se calculează aici. O eroare nu oprește scrierea în jurnal.
  IF NEW.workspace IS NOT NULL
     AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role' THEN
    RETURN NEW;
  END IF;
  BEGIN
    NEW.workspace := public.audit_workspace(NEW.actor_id);
  EXCEPTION WHEN OTHERS THEN
    NEW.workspace := NULL;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.audit_logs_set_workspace() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER audit_logs_workspace BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_set_workspace();

-- Funcțiile care citeau rolul de platformă al actorului direct din tabelă: aceleași corpuri, cu rolul trecut prin `platform_actor`.
CREATE OR REPLACE FUNCTION public.storia_promo_preview(_actor uuid, _organization_id uuid, _code text, _unit_ids uuid[], _label text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE is_admin boolean; ids uuid[]; skipped jsonb := '[]'::jsonb; accepted uuid[] := '{}'; n integer; x record; lim jsonb; blocked text; own_left integer; agency_left integer; left_now integer;
BEGIN
  IF _actor IS NULL OR _organization_id IS NULL THEN RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE = '42501'; END IF;
  is_admin := EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor
    AND ((role = 'superadmin' AND public.platform_actor(_actor)) OR (role = 'agency_admin' AND organization_id = _organization_id)));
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
END $function$;

CREATE OR REPLACE FUNCTION public.storia_promo_start(_actor uuid, _organization_id uuid, _code text, _duration integer, _unit_ids uuid[], _key text, _label text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  is_admin boolean; existing public.storia_promotion_requests; ids uuid[]; rid uuid;
  skipped jsonb := '[]'::jsonb; accepted uuid[] := '{}'; n integer; x record; lim jsonb;
BEGIN
  IF _actor IS NULL OR _organization_id IS NULL THEN RAISE EXCEPTION 'Acces refuzat.' USING ERRCODE = '42501'; END IF;
  is_admin := EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor
    AND ((role = 'superadmin' AND public.platform_actor(_actor)) OR (role = 'agency_admin' AND organization_id = _organization_id)));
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
END $function$;

CREATE OR REPLACE FUNCTION public.storia_promo_stop(_actor uuid, _request uuid, _reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE q public.storia_promotion_requests; r record; n integer := 0;
BEGIN
  SELECT * INTO q FROM public.storia_promotion_requests WHERE id = _request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cererea nu a fost găsită.'; END IF;
  -- _actor NULL = oprire făcută de lucrător (refuzul Storia).
  IF _actor IS NOT NULL AND q.requested_by <> _actor AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor
      AND ((role = 'superadmin' AND public.platform_actor(_actor)) OR (role = 'agency_admin' AND organization_id = q.organization_id))) THEN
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
END $function$;

CREATE OR REPLACE FUNCTION public.storia_promo_reset_usage(_actor uuid, _organization_id uuid, _user_id uuid, _code text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  IF _actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor
      AND ((role = 'superadmin' AND public.platform_actor(_actor)) OR (role = 'agency_admin' AND organization_id = _organization_id))) THEN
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
END $function$;

CREATE OR REPLACE FUNCTION public.property_copy_actor_can_write(_actor uuid, _original uuid, _texts boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _actor IS NULL
      OR public.platform_actor(_actor)
      OR EXISTS (
           SELECT 1 FROM public.properties o
             JOIN public.profiles pr ON pr.id = _actor AND pr.organization_id = o.organization_id
             JOIN public.organizations org ON org.id = o.organization_id
                  AND org.status::text NOT IN ('suspended','cancelled','pending_approval') AND org.archived_at IS NULL
            WHERE o.id = _original AND o.deleted_at IS NULL
              AND (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _actor AND r.role::text = 'agency_admin' AND r.organization_id = o.organization_id)
                   OR o.assigned_to = _actor
                   OR (NOT coalesce(_texts, false) AND o.assigned_to IS NULL AND o.created_by = _actor)))
$function$;