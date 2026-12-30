-- TA4 — „Top acțiuni” la agenția foarte mare: trei funcții de citire separate și un index. Nimic nu scrie, nicio
-- politică de acces și nicio limită de timp nu se schimbă. Funcțiile vechi (home_active_properties,
-- home_publication_summary) rămân, pentru că site-ul publicat le folosește până la publicarea următoare.
--
-- De ce: funcțiile vechi rulau cu drepturile apelantului, iar politicile tabelelor cheamă current_org(), is_org_admin()
-- și is_superadmin() pentru fiecare rând. La 2.100 de anunțuri, 24.500 de poze și 15.800 de publicări, asta depășea
-- limita de 8 secunde a rolului. Funcțiile de mai jos aplică aceleași drepturi, evaluate o singură dată pe cerere:
--   - agenția este mereu current_org() a apelantului; cu alt _org nu întorc nimic;
--   - anunțuri și poze: administratorul agenției (sau superadminul din agenție) vede toate anunțurile agenției; agentul
--     numai pe cele atribuite lui și pe cele importate de el (ca în imported_properties_agency_read);
--   - publicări: toată agenția, ca în portal_listings_select.
-- Rulează ca SECURITY DEFINER cu search_path fix și nu pot fi chemate de anon sau PUBLIC.
SET LOCAL lock_timeout = '5s';

-- Anunțurile importate de un agent se caută după agenție și importator, nu rând cu rând.
CREATE INDEX IF NOT EXISTS private_listing_imports_org_importer_idx ON public.private_listing_imports (organization_id, imported_by, property_id);

-- Anunțurile active vizibile apelantului (ale agentului ales, dacă e dat), numai cu câmpurile folosite de regulile
-- din „Top acțiuni”. Din descriere ajung primele 300 de caractere fără spațiile de la început: regulile obligatorii
-- se uită doar dacă descrierea lipsește.
CREATE OR REPLACE FUNCTION public.home_brief_properties(_org uuid, _agent uuid DEFAULT NULL)
RETURNS json LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org uuid;
  v_all boolean;
BEGIN
  IF v_uid IS NULL THEN RETURN '[]'::json; END IF;
  v_org := public.current_org();
  IF v_org IS NULL OR _org IS DISTINCT FROM v_org THEN RETURN '[]'::json; END IF;
  v_all := public.is_org_admin();
  RETURN (
    SELECT COALESCE(json_agg(json_build_object(
      'id', p.id, 'assigned_to', p.assigned_to, 'owner_contact_id', p.owner_contact_id,
      'title', p.title, 'description', left(regexp_replace(p.description, '^\s+', ''), 300),
      'property_type', p.property_type, 'transaction_kind', p.transaction_kind, 'for_sale', p.for_sale, 'for_rent', p.for_rent,
      'status', p.status, 'publish_status', p.publish_status,
      'price', p.price, 'sale_price', p.sale_price, 'rent_price', p.rent_price, 'currency', p.currency,
      'surface', p.surface, 'usable_surface', p.usable_surface, 'built_surface', p.built_surface, 'land_surface', p.land_surface,
      'rooms', p.rooms, 'bathrooms', p.bathrooms, 'floor', p.floor, 'floor_label', p.floor_label, 'building_floors', p.building_floors,
      'build_year', p.build_year, 'heating', p.heating, 'heating_systems', p.heating_systems, 'layout', p.layout,
      'lat', p.lat, 'lng', p.lng, 'location_precise', p.location_precise, 'city', p.city, 'district', p.district,
      'created_at', p.created_at, 'updated_at', p.updated_at
    ) ORDER BY p.id), '[]'::json)
    FROM public.properties p
    WHERE p.organization_id = v_org AND p.status = 'active' AND p.deleted_at IS NULL AND p.archived_at IS NULL
      AND (_agent IS NULL OR p.assigned_to = _agent)
      AND (v_all OR p.assigned_to = v_uid OR p.id IN (
        SELECT i.property_id FROM public.private_listing_imports i WHERE i.organization_id = v_org AND i.imported_by = v_uid))
  );
END;
$$;

-- Id-urile anunțurilor active vizibile apelantului care nu au nicio poză. Singura regulă obligatorie care depinde de
-- poze este „Anunțul nu are nicio poză”.
CREATE OR REPLACE FUNCTION public.home_brief_properties_without_photos(_org uuid, _agent uuid DEFAULT NULL)
RETURNS json LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org uuid;
  v_all boolean;
BEGIN
  IF v_uid IS NULL THEN RETURN '[]'::json; END IF;
  v_org := public.current_org();
  IF v_org IS NULL OR _org IS DISTINCT FROM v_org THEN RETURN '[]'::json; END IF;
  v_all := public.is_org_admin();
  RETURN (
    SELECT COALESCE(json_agg(p.id ORDER BY p.id), '[]'::json)
    FROM public.properties p
    WHERE p.organization_id = v_org AND p.status = 'active' AND p.deleted_at IS NULL AND p.archived_at IS NULL
      AND (_agent IS NULL OR p.assigned_to = _agent)
      AND (v_all OR p.assigned_to = v_uid OR p.id IN (
        SELECT i.property_id FROM public.private_listing_imports i WHERE i.organization_id = v_org AND i.imported_by = v_uid))
      AND NOT EXISTS (SELECT 1 FROM public.property_images i WHERE i.organization_id = v_org AND i.property_id = p.id)
  );
END;
$$;

-- Pe anunț: prima dată de publicare (orice stare) și prima dată de publicare a unui anunț încă publicat, pentru
-- toată agenția apelantului.
CREATE OR REPLACE FUNCTION public.home_brief_publications(_org uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid;
BEGIN
  IF auth.uid() IS NULL THEN RETURN '[]'::jsonb; END IF;
  v_org := public.current_org();
  IF v_org IS NULL OR _org IS DISTINCT FROM v_org THEN RETURN '[]'::jsonb; END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_array(s.property_id, s.first_any, s.first_live)), '[]'::jsonb)
    FROM (
      SELECT l.property_id, min(l.published_at) AS first_any,
             min(l.published_at) FILTER (WHERE l.status IN ('published', 'in_feed')) AS first_live
      FROM public.portal_listings l
      WHERE l.organization_id = v_org AND l.published_at IS NOT NULL
      GROUP BY l.property_id
    ) s
  );
END;
$$;

REVOKE ALL ON FUNCTION public.home_brief_properties(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.home_brief_properties_without_photos(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.home_brief_publications(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.home_brief_properties(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.home_brief_properties_without_photos(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.home_brief_publications(uuid) TO authenticated, service_role;
