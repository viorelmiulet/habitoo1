-- RZ5: administratorul agenției alege cine poate CREA contractul de rezervare.
-- Fără rând în `reservation_access_settings` = „Doar administratorii”. Scrierea trece numai prin `reservation_access_set`.
CREATE TABLE public.reservation_access_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'admins' CHECK (mode IN ('admins','selected','all')),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.reservation_access_agents (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  granted_by uuid,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id)
);
CREATE INDEX reservation_access_agents_user_idx ON public.reservation_access_agents (user_id);

GRANT SELECT ON public.reservation_access_settings TO authenticated;
GRANT SELECT ON public.reservation_access_agents TO authenticated;
GRANT ALL ON public.reservation_access_settings TO service_role;
GRANT ALL ON public.reservation_access_agents TO service_role;
ALTER TABLE public.reservation_access_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservation_access_agents ENABLE ROW LEVEL SECURITY;
CREATE POLICY reservation_access_settings_read ON public.reservation_access_settings FOR SELECT TO authenticated
  USING (organization_id = (select public.current_org()) AND (select public.is_org_admin()));
CREATE POLICY reservation_access_agents_read ON public.reservation_access_agents FOR SELECT TO authenticated
  USING (organization_id = (select public.current_org()) AND (select public.is_org_admin()));

-- Regula, într-un singur loc: administratorii mereu; agentul activ al agenției după opțiunea aleasă.
CREATE FUNCTION public.reservation_can_create() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.is_org_admin() OR EXISTS (
    SELECT 1
      FROM public.profiles p
     WHERE p.id = auth.uid()
       AND p.organization_id = public.current_org()
       AND p.is_active
       AND CASE coalesce((SELECT s.mode FROM public.reservation_access_settings s WHERE s.organization_id = p.organization_id), 'admins')
             WHEN 'all' THEN true
             WHEN 'selected' THEN EXISTS (SELECT 1 FROM public.reservation_access_agents a WHERE a.organization_id = p.organization_id AND a.user_id = p.id)
             ELSE false
           END
  );
$$;
REVOKE ALL ON FUNCTION public.reservation_can_create() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reservation_can_create() TO authenticated, service_role;

-- Ce vede cardul din Setări: opțiunea și agenții activi ai agenției, cu bifa lor. Numai administratorul agenției.
CREATE FUNCTION public.reservation_access_get() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _org uuid := public.current_org();
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL OR _org IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
     WHERE ur.user_id = _uid AND ur.role = 'agency_admin'::public.app_role AND ur.organization_id = _org
  ) THEN
    RAISE EXCEPTION 'Doar administratorul agenției poate alege cine folosește contractul de rezervare.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'mode', coalesce((SELECT s.mode FROM public.reservation_access_settings s WHERE s.organization_id = _org), 'admins'),
    'agents', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', p.id,
               'name', coalesce(nullif(btrim(p.full_name), ''), p.email, 'Agent fără nume'),
               'selected', EXISTS (SELECT 1 FROM public.reservation_access_agents a WHERE a.organization_id = _org AND a.user_id = p.id))
             ORDER BY lower(coalesce(nullif(btrim(p.full_name), ''), p.email, '')), p.id)
        FROM public.profiles p
       WHERE p.organization_id = _org AND p.is_active
         AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.organization_id = _org AND r.role = 'agent'::public.app_role)
         AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id
                            AND (r.role = 'superadmin'::public.app_role OR (r.organization_id = _org AND r.role = 'agency_admin'::public.app_role)))
    ), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.reservation_access_get() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reservation_access_get() TO authenticated, service_role;

-- Salvarea: opțiunea și, când este dată, lista agenților aleși. Fiecare schimbare ajunge în jurnal.
CREATE FUNCTION public.reservation_access_set(_mode text, _agents uuid[] DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _org uuid := public.current_org();
  _uid uuid := auth.uid();
  _old text;
  _agent uuid;
BEGIN
  IF _uid IS NULL OR _org IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
     WHERE ur.user_id = _uid AND ur.role = 'agency_admin'::public.app_role AND ur.organization_id = _org
  ) THEN
    RAISE EXCEPTION 'Doar administratorul agenției poate alege cine folosește contractul de rezervare.' USING ERRCODE = '42501';
  END IF;
  IF _mode IS NULL OR _mode NOT IN ('admins','selected','all') THEN
    RAISE EXCEPTION 'Opțiunea aleasă nu este validă.' USING ERRCODE = '22023';
  END IF;
  IF _agents IS NOT NULL AND EXISTS (
    SELECT 1 FROM unnest(_agents) AS picked(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM public.profiles p
        WHERE p.id = picked.id AND p.organization_id = _org AND p.is_active
          AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.organization_id = _org AND r.role = 'agent'::public.app_role))
  ) THEN
    RAISE EXCEPTION 'Un agent ales nu mai este activ în agenție. Reîncarcă pagina și încearcă din nou.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.reservation_access_settings (organization_id, updated_by) VALUES (_org, _uid)
  ON CONFLICT (organization_id) DO NOTHING;
  SELECT s.mode INTO _old FROM public.reservation_access_settings s WHERE s.organization_id = _org FOR UPDATE;

  IF _old IS DISTINCT FROM _mode THEN
    UPDATE public.reservation_access_settings SET mode = _mode, updated_by = _uid, updated_at = now() WHERE organization_id = _org;
    INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
    VALUES (_org, _uid, 'reservation_access.mode_changed', 'reservation_access', _org,
            jsonb_build_object('mode', _old), jsonb_build_object('mode', _mode), _uid);
  END IF;

  IF _agents IS NOT NULL THEN
    FOR _agent IN
      DELETE FROM public.reservation_access_agents a
       WHERE a.organization_id = _org AND NOT (a.user_id = ANY (_agents)) RETURNING a.user_id
    LOOP
      INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
      VALUES (_org, _uid, 'reservation_access.agent_removed', 'reservation_access', _agent,
              jsonb_build_object('selected', true), jsonb_build_object('selected', false, 'mode', _mode), _uid);
    END LOOP;
    FOR _agent IN
      INSERT INTO public.reservation_access_agents (organization_id, user_id, granted_by)
      SELECT DISTINCT _org, picked.id, _uid FROM unnest(_agents) AS picked(id)
      ON CONFLICT (organization_id, user_id) DO NOTHING RETURNING user_id
    LOOP
      INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
      VALUES (_org, _uid, 'reservation_access.agent_added', 'reservation_access', _agent,
              jsonb_build_object('selected', false), jsonb_build_object('selected', true, 'mode', _mode), _uid);
    END LOOP;
  END IF;

  RETURN public.reservation_access_get();
END $$;
REVOKE ALL ON FUNCTION public.reservation_access_set(text, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reservation_access_set(text, uuid[]) TO authenticated, service_role;

-- Agentul dezactivat sau scos din agenție iese din lista celor aleși; reactivarea nu îl pune la loc.
CREATE FUNCTION public.reservation_access_profile_cleanup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  WITH gone AS (
    DELETE FROM public.reservation_access_agents a
     WHERE a.user_id = NEW.id AND (NOT NEW.is_active OR a.organization_id IS DISTINCT FROM NEW.organization_id)
    RETURNING a.organization_id, a.user_id
  )
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
  SELECT gone.organization_id, auth.uid(), 'reservation_access.agent_removed', 'reservation_access', gone.user_id,
         jsonb_build_object('selected', true),
         jsonb_build_object('selected', false, 'reason', CASE WHEN NEW.is_active THEN 'left_agency' ELSE 'deactivated' END),
         auth.uid()
    FROM gone;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.reservation_access_profile_cleanup() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reservation_access_profile_cleanup AFTER UPDATE OF is_active, organization_id ON public.profiles
  FOR EACH ROW WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.organization_id IS DISTINCT FROM NEW.organization_id)
  EXECUTE FUNCTION public.reservation_access_profile_cleanup();