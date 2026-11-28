CREATE TABLE public.property_portal_texts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  portal_key text NOT NULL,
  title text,
  description text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, portal_key),
  CHECK (title IS NULL OR char_length(title) <= 500),
  CHECK (description IS NULL OR char_length(description) <= 20000)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_portal_texts TO authenticated;
GRANT ALL ON public.property_portal_texts TO service_role;
ALTER TABLE public.property_portal_texts ENABLE ROW LEVEL SECURITY;
CREATE POLICY property_portal_texts_read ON public.property_portal_texts FOR SELECT TO authenticated
  USING ((select public.is_superadmin()) OR EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = property_id AND p.deleted_at IS NULL AND p.organization_id = (select public.current_org())
      AND ((select public.is_org_admin()) OR p.assigned_to = (select auth.uid()))
  ));
CREATE POLICY property_portal_texts_insert ON public.property_portal_texts FOR INSERT TO authenticated
  WITH CHECK ((select public.is_superadmin()) OR (organization_id = (select public.current_org()) AND EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = property_id AND p.deleted_at IS NULL AND p.organization_id = organization_id
      AND ((select public.is_org_admin()) OR p.assigned_to = (select auth.uid()))
  )));
CREATE POLICY property_portal_texts_update ON public.property_portal_texts FOR UPDATE TO authenticated
  USING ((select public.is_superadmin()) OR (organization_id = (select public.current_org()) AND EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = property_id AND p.deleted_at IS NULL AND p.organization_id = organization_id
      AND ((select public.is_org_admin()) OR p.assigned_to = (select auth.uid()))
  )))
  WITH CHECK ((select public.is_superadmin()) OR (organization_id = (select public.current_org()) AND EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = property_id AND p.deleted_at IS NULL AND p.organization_id = organization_id
      AND ((select public.is_org_admin()) OR p.assigned_to = (select auth.uid()))
  )));
CREATE POLICY property_portal_texts_delete ON public.property_portal_texts FOR DELETE TO authenticated
  USING ((select public.is_superadmin()) OR (organization_id = (select public.current_org()) AND EXISTS (
    SELECT 1 FROM public.properties p
    WHERE p.id = property_id AND p.deleted_at IS NULL AND p.organization_id = organization_id
      AND ((select public.is_org_admin()) OR p.assigned_to = (select auth.uid()))
  )));
CREATE INDEX property_portal_texts_org_property_idx ON public.property_portal_texts (organization_id, property_id);
CREATE INDEX property_portal_texts_portal_idx ON public.property_portal_texts (portal_key, property_id);

CREATE FUNCTION public.save_property_portal_texts(_property uuid, _texts jsonb)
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
  SELECT coalesce(jsonb_agg(jsonb_build_object('portal_key', portal_key, 'title', title, 'description', description) ORDER BY portal_key), '[]'::jsonb)
    INTO old_rows FROM public.property_portal_texts WHERE property_id = _property;
  FOR x IN SELECT portal_key, nullif(btrim(title), '') AS title, nullif(btrim(description), '') AS description
    FROM jsonb_to_recordset(_texts) AS j(portal_key text, title text, description text)
  LOOP
    IF x.portal_key IS NULL OR btrim(x.portal_key) = '' OR char_length(x.portal_key) > 60 THEN RAISE EXCEPTION 'Portal invalid.'; END IF;
    IF char_length(coalesce(x.title, '')) > 500 OR char_length(coalesce(x.description, '')) > 20000 THEN RAISE EXCEPTION 'Text prea lung.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.portal_publications WHERE property_id = _property AND organization_id = p.organization_id AND portal_key = x.portal_key AND enabled) THEN
      RAISE EXCEPTION 'Portalul nu este selectat pentru acest anunț.';
    END IF;
    INSERT INTO public.property_portal_texts (organization_id, property_id, portal_key, title, description, created_by, updated_by)
      VALUES (p.organization_id, _property, x.portal_key, x.title, x.description, auth.uid(), auth.uid())
      ON CONFLICT (property_id, portal_key) DO UPDATE SET title = excluded.title, description = excluded.description, updated_by = auth.uid(), updated_at = now();
    IF EXISTS (SELECT 1 FROM public.portal_listings WHERE property_id = _property AND organization_id = p.organization_id AND portal_key = x.portal_key AND status IN ('published','in_feed')) THEN
      jobs := jobs || jsonb_build_array(jsonb_build_object('portal_key', x.portal_key, 'enabled', true));
    END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(jsonb_build_object('portal_key', portal_key, 'title', title, 'description', description) ORDER BY portal_key), '[]'::jsonb)
    INTO new_rows FROM public.property_portal_texts WHERE property_id = _property;
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, old_values, new_values, created_by)
    VALUES (p.organization_id, auth.uid(), 'property_portal_texts.saved', 'property', _property, old_rows, new_rows, auth.uid());
  IF jsonb_array_length(jobs) > 0 THEN queued := public.start_portal_publish_jobs(p.organization_id, _property, auth.uid(), public.is_superadmin(), true, jobs); END IF;
  RETURN queued;
END $$;
REVOKE ALL ON FUNCTION public.save_property_portal_texts(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_property_portal_texts(uuid, jsonb) TO authenticated, service_role;
COMMENT ON TABLE public.property_portal_texts IS 'Optional per-portal title/description overrides; blank fields inherit the general listing text.';