ALTER TABLE public.property_portal_texts
  ADD COLUMN enabled boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.save_property_portal_texts(_property uuid, _texts jsonb)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p record;
  x record;
  queued text[] := '{}';
  jobs jsonb := '[]'::jsonb;
  old_rows jsonb;
  new_rows jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Neautentificat.' USING ERRCODE = '42501'; END IF;
  SELECT id, organization_id, assigned_to, deleted_at INTO p FROM public.properties WHERE id = _property FOR UPDATE;
  IF p.id IS NULL OR p.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Anunțul nu există.' USING ERRCODE = 'P0002'; END IF;
  IF NOT (public.is_superadmin() OR (p.organization_id = public.current_org() AND (public.is_org_admin() OR p.assigned_to = auth.uid()))) THEN
    RAISE EXCEPTION 'Nu ai dreptul să editezi textele acestui anunț.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_texts) <> 'array' OR jsonb_array_length(_texts) > 50 THEN RAISE EXCEPTION 'Lista textelor este invalidă.'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('portal_key', portal_key, 'title', title, 'description', description, 'enabled', enabled) ORDER BY portal_key), '[]'::jsonb)
    INTO old_rows FROM public.property_portal_texts WHERE property_id = _property;
  FOR x IN SELECT portal_key, nullif(btrim(title), '') AS title, nullif(btrim(description), '') AS description, coalesce(enabled, true) AS enabled
    FROM jsonb_to_recordset(_texts) AS j(portal_key text, title text, description text, enabled boolean)
  LOOP
    IF x.portal_key IS NULL OR btrim(x.portal_key) = '' OR char_length(x.portal_key) > 60 THEN RAISE EXCEPTION 'Portal invalid.'; END IF;
    IF char_length(coalesce(x.title, '')) > 500 OR char_length(coalesce(x.description, '')) > 20000 THEN RAISE EXCEPTION 'Text prea lung.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.portal_publications WHERE property_id = _property AND organization_id = p.organization_id AND portal_key = x.portal_key AND enabled) THEN
      RAISE EXCEPTION 'Portalul nu este selectat pentru acest anunț.';
    END IF;
    INSERT INTO public.property_portal_texts (organization_id, property_id, portal_key, title, description, enabled, created_by, updated_by)
      VALUES (p.organization_id, _property, x.portal_key, x.title, x.description, x.enabled, auth.uid(), auth.uid())
      ON CONFLICT (property_id, portal_key) DO UPDATE SET title = excluded.title, description = excluded.description, enabled = excluded.enabled, updated_by = auth.uid(), updated_at = now();
    IF EXISTS (SELECT 1 FROM public.portal_listings WHERE property_id = _property AND organization_id = p.organization_id AND portal_key = x.portal_key AND status IN ('published','in_feed')) THEN
      jobs := jobs || jsonb_build_array(jsonb_build_object('property_id', _property, 'portal_key', x.portal_key, 'next_attempt_at', to_jsonb(now())));
    END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(jsonb_build_object('portal_key', portal_key, 'title', title, 'description', description, 'enabled', enabled) ORDER BY portal_key), '[]'::jsonb)
    INTO new_rows FROM public.property_portal_texts WHERE property_id = _property;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
    VALUES (p.organization_id, auth.uid(), 'property_portal_texts.saved', 'property', _property, old_rows, new_rows, auth.uid());
  IF jsonb_array_length(jobs) > 0 THEN queued := public.start_portal_contact_updates(p.organization_id, auth.uid(), public.is_superadmin(), jobs); END IF;
  RETURN queued;
END $$;
REVOKE ALL ON FUNCTION public.save_property_portal_texts(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_property_portal_texts(uuid, jsonb) TO authenticated, service_role;

DO $migration$
DECLARE
  definition text;
  old_columns text := '(organization_id, property_id, portal_key, title, description, created_by, updated_by)';
  new_columns text := '(organization_id, property_id, portal_key, title, description, enabled, created_by, updated_by)';
  old_values text := 'SELECT d.organization_id, new_id, t.portal_key, t.title, t.description, uid, uid';
  new_values text := 'SELECT d.organization_id, new_id, t.portal_key, t.title, t.description, t.enabled, uid, uid';
BEGIN
  definition := pg_get_functiondef('public.clone_properties_to_development(uuid,uuid[])'::regprocedure);
  IF strpos(definition, old_columns) = 0 OR strpos(definition, old_values) = 0 THEN
    RAISE EXCEPTION 'Unexpected clone_properties_to_development definition; review portal text activation migration';
  END IF;
  definition := replace(replace(definition, old_columns, new_columns), old_values, new_values);
  EXECUTE definition;
END
$migration$;

COMMENT ON TABLE public.property_portal_texts IS 'Optional per-portal title/description overrides; enabled=false retains the saved text while publishing inherits the general listing text.';