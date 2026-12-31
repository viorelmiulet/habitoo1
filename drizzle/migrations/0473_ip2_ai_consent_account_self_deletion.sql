-- IP2 — acordul pentru AI din aplicația de telefon și ștergerea contului cerută din aplicație.
-- Aditiv: două tabele noi, funcții noi și `current_org()` cu o condiție în plus. Nicio dată existentă nu se schimbă.

-- 1. Acordul pentru AI: un rând pe utilizator, cu versiunea textului acceptat și data.
CREATE TABLE public.ai_consents (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  version text NOT NULL,
  accepted_at timestamptz,
  withdrawn_at timestamptz,
  source text NOT NULL DEFAULT 'phone_app',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_consents TO authenticated;
GRANT ALL ON public.ai_consents TO service_role;
ALTER TABLE public.ai_consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read their own AI consent" ON public.ai_consents
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_superadmin());

-- Singura scriere: cel conectat își dă sau își retrage propriul acord. Fiecare schimbare rămâne în jurnal.
CREATE OR REPLACE FUNCTION public.ai_consent_set(_version text, _accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _org uuid; _row public.ai_consents;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Conectează-te din nou.' USING ERRCODE = '42501'; END IF;
  IF _version IS NULL OR length(btrim(_version)) = 0 OR length(_version) > 60 THEN
    RAISE EXCEPTION 'Versiunea textului lipsește.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.ai_consents AS c (user_id, version, accepted_at, withdrawn_at, updated_at)
  VALUES (_uid, _version, CASE WHEN _accept THEN now() END, CASE WHEN _accept THEN NULL ELSE now() END, now())
  ON CONFLICT (user_id) DO UPDATE
    SET version = CASE WHEN _accept THEN excluded.version ELSE c.version END,
        accepted_at = CASE WHEN _accept THEN now() ELSE c.accepted_at END,
        withdrawn_at = CASE WHEN _accept THEN NULL ELSE now() END,
        updated_at = now()
  RETURNING * INTO _row;
  SELECT organization_id INTO _org FROM public.profiles WHERE id = _uid;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (_org, _uid, CASE WHEN _accept THEN 'ai_consent.accepted' ELSE 'ai_consent.withdrawn' END, 'ai_consents', _uid,
          jsonb_build_object('version', _row.version, 'source', 'phone_app'));
  RETURN jsonb_build_object('version', _row.version, 'accepted_at', _row.accepted_at, 'withdrawn_at', _row.withdrawn_at);
END $$;
REVOKE ALL ON FUNCTION public.ai_consent_set(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_consent_set(text, boolean) TO authenticated;

-- 2. Cererile de ștergere a contului făcute din aplicație.
CREATE TABLE public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  organization_id uuid,
  kind text NOT NULL CHECK (kind IN ('agent','sole_admin')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','executing','done','cancelled','failed')),
  source text NOT NULL DEFAULT 'phone_app',
  full_name text,
  email text,
  agency_name text,
  previous_org_status text,
  previous_suspended_reason text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  execute_after timestamptz NOT NULL,
  deadline_at timestamptz NOT NULL,
  job_id uuid,
  confirm_email_at timestamptz,
  final_email_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_note text,
  finished_at timestamptz,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX account_deletion_requests_one_open ON public.account_deletion_requests (user_id) WHERE status IN ('pending','executing');
CREATE INDEX account_deletion_requests_due ON public.account_deletion_requests (status, execute_after);
GRANT SELECT ON public.account_deletion_requests TO authenticated;
GRANT ALL ON public.account_deletion_requests TO service_role;
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Superadmins and the owner read deletion requests" ON public.account_deletion_requests
  FOR SELECT TO authenticated USING (public.is_superadmin() OR user_id = auth.uid());

-- Singurul administrator activ al agenției lui?
CREATE OR REPLACE FUNCTION public.account_self_deletion_kind(_user uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _org uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role = 'superadmin') THEN RETURN 'platform_admin'; END IF;
  SELECT organization_id INTO _org FROM public.profiles WHERE id = _user;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF _org IS NULL THEN RETURN 'agent'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role = 'agency_admin' AND organization_id = _org) THEN
    RETURN 'agent';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
     WHERE r.role = 'agency_admin' AND r.organization_id = _org AND r.user_id <> _user
       AND p.organization_id = _org AND p.is_active
  ) THEN RETURN 'agent'; END IF;
  RETURN 'sole_admin';
END $$;
REVOKE ALL ON FUNCTION public.account_self_deletion_kind(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_self_deletion_kind(uuid) TO service_role;

-- Administratorul activ care preia datele unui agent: cel mai vechi, altul decât cel care pleacă.
CREATE OR REPLACE FUNCTION public.account_self_deletion_heir(_user uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id FROM public.profiles me
    JOIN public.user_roles r ON r.organization_id = me.organization_id AND r.role = 'agency_admin' AND r.user_id <> me.id
    JOIN public.profiles p ON p.id = r.user_id AND p.organization_id = me.organization_id AND p.is_active
   WHERE me.id = _user
     AND NOT EXISTS (SELECT 1 FROM public.account_deletion_requests q WHERE q.user_id = p.id AND q.status IN ('pending','executing'))
   ORDER BY p.created_at, p.id LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.account_self_deletion_heir(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_self_deletion_heir(uuid) TO service_role;

-- Deschide cererea: într-o singură tranzacție o scrie, închide contul și, la singurul administrator, oprește agenția.
-- Nu șterge și nu mută nimic. Aceeași cerere trimisă din nou întoarce cererea deja deschisă.
CREATE OR REPLACE FUNCTION public.account_self_deletion_open(_id uuid, _user uuid, _kind text, _execute_days integer, _deadline_days integer)
RETURNS public.account_deletion_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _row public.account_deletion_requests; _profile public.profiles; _real text; _org public.organizations;
BEGIN
  SELECT * INTO _profile FROM public.profiles WHERE id = _user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SELF_DELETE:missing' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO _row FROM public.account_deletion_requests WHERE user_id = _user AND status IN ('pending','executing');
  IF FOUND THEN RETURN _row; END IF;
  _real := public.account_self_deletion_kind(_user);
  IF _real = 'platform_admin' THEN RAISE EXCEPTION 'SELF_DELETE:platform_admin' USING ERRCODE = 'P0001'; END IF;
  IF _real IS DISTINCT FROM _kind THEN RAISE EXCEPTION 'SELF_DELETE:changed' USING ERRCODE = 'P0001'; END IF;
  IF _real = 'agent' AND _profile.organization_id IS NOT NULL AND public.account_self_deletion_heir(_user) IS NULL THEN
    RAISE EXCEPTION 'SELF_DELETE:no_admin' USING ERRCODE = 'P0001';
  END IF;
  IF _profile.organization_id IS NOT NULL THEN
    SELECT * INTO _org FROM public.organizations WHERE id = _profile.organization_id FOR UPDATE;
  END IF;

  INSERT INTO public.account_deletion_requests
    (id, user_id, organization_id, kind, full_name, email, agency_name, previous_org_status, previous_suspended_reason, execute_after, deadline_at)
  VALUES (_id, _user, _profile.organization_id, _real, _profile.full_name, _profile.email, _org.name,
          CASE WHEN _real = 'sole_admin' THEN _org.status::text END, CASE WHEN _real = 'sole_admin' THEN _org.suspended_reason END,
          now() + make_interval(days => _execute_days), now() + make_interval(days => _deadline_days))
  RETURNING * INTO _row;

  UPDATE public.profiles SET is_active = false, updated_at = now() WHERE id = _user;
  IF _real = 'sole_admin' AND _org.status NOT IN ('suspended','cancelled') THEN
    UPDATE public.organizations SET status = 'suspended', suspended_reason = 'account_deletion_requested' WHERE id = _org.id;
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
  VALUES (_profile.organization_id, _user, 'account.self_deletion_requested', 'profiles', _user,
          jsonb_build_object('request_id', _row.id, 'kind', _real, 'source', 'phone_app', 'execute_after', _row.execute_after, 'deadline_at', _row.deadline_at), _user);
  RETURN _row;
END $$;
REVOKE ALL ON FUNCTION public.account_self_deletion_open(uuid, uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_self_deletion_open(uuid, uuid, text, integer, integer) TO service_role;

-- Anularea de către echipa Habitoo, la cererea omului: contul redevine activ, agenția oprită de cerere repornește.
CREATE OR REPLACE FUNCTION public.account_self_deletion_cancel(_id uuid, _actor uuid, _note text)
RETURNS public.account_deletion_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.account_deletion_requests;
BEGIN
  IF _actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'superadmin') THEN
    RAISE EXCEPTION 'Acces refuzat: doar un superadmin poate anula cererea.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO _row FROM public.account_deletion_requests WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cererea nu există.' USING ERRCODE = 'P0002'; END IF;
  IF _row.status NOT IN ('pending','failed') THEN
    RAISE EXCEPTION 'Cererea nu mai poate fi anulată: ștergerea a început sau s-a încheiat.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.account_deletion_requests
     SET status = 'cancelled', cancelled_at = now(), cancelled_by = _actor, cancel_note = nullif(btrim(coalesce(_note, '')), ''), updated_at = now()
   WHERE id = _id RETURNING * INTO _row;
  UPDATE public.profiles SET is_active = true, updated_at = now() WHERE id = _row.user_id;
  IF _row.kind = 'sole_admin' AND _row.organization_id IS NOT NULL THEN
    UPDATE public.organizations
       SET status = coalesce(_row.previous_org_status, 'active')::public.org_status, suspended_reason = _row.previous_suspended_reason
     WHERE id = _row.organization_id AND status = 'suspended' AND suspended_reason = 'account_deletion_requested';
  END IF;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
  VALUES (_row.organization_id, _actor, 'account.self_deletion_cancelled', 'profiles', _row.user_id,
          jsonb_build_object('request_id', _row.id, 'kind', _row.kind), _actor);
  RETURN _row;
END $$;
REVOKE ALL ON FUNCTION public.account_self_deletion_cancel(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_self_deletion_cancel(uuid, uuid, text) TO service_role;

-- Ia în lucru o cerere ajunsă la termen: numai conturi de agent, numai cereri în așteptare, numai după termen.
-- O cerere anulată între timp nu mai este găsită. Contractele agentului trec la administratorul care preia.
CREATE OR REPLACE FUNCTION public.account_self_deletion_claim(_id uuid, _heir uuid)
RETURNS public.account_deletion_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.account_deletion_requests;
BEGIN
  UPDATE public.account_deletion_requests
     SET status = 'executing', updated_at = now()
   WHERE id = _id AND status = 'pending' AND kind = 'agent' AND source = 'phone_app' AND execute_after <= now()
  RETURNING * INTO _row;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF _heir IS NOT NULL THEN
    UPDATE public.contracts SET assigned_to = _heir WHERE assigned_to = _row.user_id AND organization_id = _row.organization_id;
  END IF;
  RETURN _row;
END $$;
REVOKE ALL ON FUNCTION public.account_self_deletion_claim(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_self_deletion_claim(uuid, uuid) TO service_role;

-- 3. Accesul se închide imediat: cât timp cererea este deschisă, contul nu mai are agenție pentru nicio regulă de acces,
-- nici cu o sesiune încă valabilă pe alt dispozitiv.
CREATE OR REPLACE FUNCTION public.current_org()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT p.organization_id
  FROM public.profiles p
  JOIN public.organizations o ON o.id = p.organization_id
  WHERE p.id = auth.uid()
    AND o.status NOT IN ('suspended','cancelled','pending_approval')
    AND o.archived_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.account_deletion_requests r
       WHERE r.user_id = p.id AND r.status IN ('pending','executing')
    );
$function$;
