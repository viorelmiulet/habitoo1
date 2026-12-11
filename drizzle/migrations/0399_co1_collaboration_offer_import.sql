-- CO1: importul unei oferte din Colaborare în portofoliul agentului (motorul; fără ecrane).
-- Anunțul importat este o copie independentă: listă explicită de câmpuri, locație doar la nivelul public al
-- originalului, poze publicabile copiate în fundal în fișiere proprii, niciodată oferit în Colaborare.

-- Marcajul rămâne pe anunț și pe clonele lui (clonarea copiază rândul): un import nu ajunge niciodată în Colaborare.
ALTER TABLE public.properties ADD COLUMN collaboration_imported boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.properties.collaboration_imported IS 'Anunț importat din Colaborare (sau clonă a unuia): nu poate fi oferit în Colaborare.';

CREATE TABLE public.collaboration_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id uuid NOT NULL UNIQUE REFERENCES public.properties(id) ON DELETE CASCADE,
  source_property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  source_organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  source_reference text,
  source_agency_name text,
  commission_percent numeric,
  terms text,
  imported_by uuid NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX collaboration_imports_org_source_idx ON public.collaboration_imports (organization_id, source_property_id);
CREATE INDEX collaboration_imports_source_idx ON public.collaboration_imports (source_property_id);
CREATE INDEX collaboration_imports_source_org_idx ON public.collaboration_imports (source_organization_id);
GRANT SELECT ON public.collaboration_imports TO authenticated;
GRANT ALL ON public.collaboration_imports TO service_role;
ALTER TABLE public.collaboration_imports ENABLE ROW LEVEL SECURITY;
-- Doar agenția care a importat își vede importurile; agenția proprietară află din notificare și din jurnal.
CREATE POLICY collaboration_imports_read ON public.collaboration_imports FOR SELECT TO authenticated
  USING (organization_id = public.current_org());
COMMENT ON TABLE public.collaboration_imports IS 'Legătura dintre un anunț importat din Colaborare și oferta de la momentul importului (comision și condiții afișate atunci).';

-- Pozele de copiat: instantaneu al pozelor publicabile de la import. Doar lucrătorul din server le citește.
CREATE TABLE public.collaboration_import_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id uuid NOT NULL REFERENCES public.collaboration_imports(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  position integer NOT NULL,
  source_path text NOT NULL,
  target_path text NOT NULL,
  is_floor_plan boolean NOT NULL DEFAULT false,
  alt text,
  width integer,
  height integer,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','copied','failed')),
  inserted_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX collaboration_import_images_import_idx ON public.collaboration_import_images (import_id, position);
CREATE INDEX collaboration_import_images_property_idx ON public.collaboration_import_images (property_id);
CREATE INDEX collaboration_import_images_org_idx ON public.collaboration_import_images (organization_id);
CREATE INDEX collaboration_import_images_pending_idx ON public.collaboration_import_images (next_attempt_at) WHERE status = 'pending';
GRANT ALL ON public.collaboration_import_images TO service_role;
ALTER TABLE public.collaboration_import_images ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.collaboration_import_images IS 'Coada pozelor unui import din Colaborare; fără acces pentru utilizatori (conține căile fișierelor agenției proprietare).';

-- Un anunț importat (sau o clonă a lui) nu intră în Colaborare pe nicio cale, iar marcajul nu poate fi scos.
CREATE FUNCTION public.properties_collaboration_import_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.collaboration_imported THEN NEW.collaboration_imported := true; END IF;
  IF NEW.collaboration_imported THEN
    IF NEW.collaboration IS TRUE THEN
      RAISE EXCEPTION 'Un anunț importat din Colaborare nu poate fi oferit în Colaborare.' USING ERRCODE = '22023';
    END IF;
    NEW.collaboration_opted_out := true;
  END IF;
  RETURN NEW;
END $$;
-- Numele îl așază înaintea activării automate (t_properties_auto_collaboration), care respectă collaboration_opted_out.
CREATE TRIGGER properties_collaboration_import_guard BEFORE INSERT OR UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.properties_collaboration_import_guard();

-- Importul: aceleași condiții ca la afișarea ofertei în Colaborare (src/lib/collaboration.functions.ts).
CREATE FUNCTION public.import_collaboration_offer(_property_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid(); org uuid; my_name text; my_agency text; my_collab boolean;
  s public.properties%rowtype; source_agency text; ex record;
  new_id uuid := gen_random_uuid(); ref text; imp uuid; photos integer; stamp timestamptz := now(); precise boolean;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Neautentificat.' USING ERRCODE = '42501'; END IF;
  org := public.current_org();
  SELECT full_name INTO my_name FROM public.profiles WHERE id = uid AND organization_id = org AND is_active IS TRUE;
  IF org IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'Nu ai acces la o agenție activă.' USING ERRCODE = '42501'; END IF;
  SELECT name, collaboration_enabled INTO my_agency, my_collab FROM public.organizations WHERE id = org;
  IF my_collab IS FALSE THEN
    RAISE EXCEPTION 'Agenția ta nu participă la Colaborare Habitoo. Activează opțiunea din Setări → Agenție.' USING ERRCODE = '42501';
  END IF;

  -- Un singur import activ al aceleiași oferte pe agenție.
  PERFORM pg_advisory_xact_lock(hashtextextended('collaboration-import:' || org::text || ':' || _property_id::text, 0));
  SELECT i.property_id, i.imported_by, i.imported_at, p.reference, pr.full_name INTO ex
    FROM public.collaboration_imports i
    JOIN public.properties p ON p.id = i.property_id AND p.deleted_at IS NULL
    LEFT JOIN public.profiles pr ON pr.id = i.imported_by
   WHERE i.organization_id = org AND i.source_property_id = _property_id
   ORDER BY i.imported_at LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('created', false, 'propertyId', ex.property_id, 'reference', ex.reference,
      'importedByName', coalesce(nullif(btrim(ex.full_name), ''), 'Un coleg'), 'importedByMe', ex.imported_by = uid,
      'importedAt', ex.imported_at, 'photos', 0);
  END IF;

  SELECT * INTO s FROM public.properties
   WHERE id = _property_id AND collaboration IS TRUE AND deleted_at IS NULL
     AND status IN ('active','reserved','negotiation') AND organization_id <> org;
  IF FOUND THEN
    SELECT name INTO source_agency FROM public.organizations
     WHERE id = s.organization_id AND collaboration_enabled IS NOT FALSE AND archived_at IS NULL AND status IN ('active','trial');
  END IF;
  IF s.id IS NULL OR NOT FOUND THEN
    RAISE EXCEPTION 'Oferta nu mai este disponibilă în Colaborare.' USING ERRCODE = 'P0002';
  END IF;

  ref := public.next_property_reference();
  precise := s.location_precise IS TRUE;
  -- Fără portal bifat implicit (nici site-ul agenției), ca la clonare.
  PERFORM set_config('app.property_clone', 'on', true);
  -- Lista explicită a câmpurilor copiate: un câmp nou din properties nu se copiază până nu e adăugat aici.
  INSERT INTO public.properties (
    id, organization_id, reference, assigned_to, created_by, updated_by, status, publish_status,
    collaboration, collaboration_opted_out, collaboration_imported,
    -- descriere și tip
    title, description, property_type, category, transaction_kind, market,
    -- prețuri
    price, currency, negotiable, vat_included, for_sale, for_rent, sale_price, sale_currency, rent_price, rent_currency,
    -- suprafețe, camere, etaj
    surface, usable_surface, built_surface, land_surface, total_usable_surface, balcony_surface, terrace_surface, garden_surface, street_frontage,
    rooms, bedrooms, bathrooms, kitchens, balconies, terraces, parking_spaces, garages,
    floor, floor_label, building_floors, recessed_floors, has_basement, has_semi_basement, has_ground_floor, has_attic, has_loft,
    -- caracteristici
    build_year, renovation_year, layout, comfort, destination, furnishing, heating, parking, balcony, orientation,
    construction_stage, building_type, building_structure, seismic_risk, finish_state, energy_class, flood_risk, land_classification,
    bathroom_window, open_kitchen, pet_friendly,
    -- dotări
    features, utilities, heating_systems, cooling_systems, insulation, wall_finishes, floor_finishes, windows, blinds, shutters,
    entry_door, interior_doors, additional_spaces, kitchen_features, metering, appliances, building_amenities, street_arrangement, views, misc_features,
    video_url, virtual_tour_url,
    -- locație la nivelul public al originalului
    county, city, district, county_siruta_code, uat_siruta_code, locality_siruta_code, location_precise,
    address, street, street_number, lat, lng, postal_code, postal_code_source
  ) VALUES (
    new_id, org, ref, uid, uid, uid, 'active', 'unpublished',
    false, true, true,
    s.title, s.description, s.property_type, s.category, s.transaction_kind, s.market,
    s.price, s.currency, s.negotiable, s.vat_included, s.for_sale, s.for_rent, s.sale_price, s.sale_currency, s.rent_price, s.rent_currency,
    s.surface, s.usable_surface, s.built_surface, s.land_surface, s.total_usable_surface, s.balcony_surface, s.terrace_surface, s.garden_surface, s.street_frontage,
    s.rooms, s.bedrooms, s.bathrooms, s.kitchens, s.balconies, s.terraces, s.parking_spaces, s.garages,
    s.floor, s.floor_label, s.building_floors, s.recessed_floors, s.has_basement, s.has_semi_basement, s.has_ground_floor, s.has_attic, s.has_loft,
    s.build_year, s.renovation_year, s.layout, s.comfort, s.destination, s.furnishing, s.heating, s.parking, s.balcony, s.orientation,
    s.construction_stage, s.building_type, s.building_structure, s.seismic_risk, s.finish_state, s.energy_class, s.flood_risk, s.land_classification,
    s.bathroom_window, s.open_kitchen, s.pet_friendly,
    s.features, s.utilities, s.heating_systems, s.cooling_systems, s.insulation, s.wall_finishes, s.floor_finishes, s.windows, s.blinds, s.shutters,
    s.entry_door, s.interior_doors, s.additional_spaces, s.kitchen_features, s.metering, s.appliances, s.building_amenities, s.street_arrangement, s.views, s.misc_features,
    s.video_url, s.virtual_tour_url,
    s.county, s.city, s.district, s.county_siruta_code, s.uat_siruta_code, s.locality_siruta_code, precise,
    CASE WHEN precise THEN s.address END, CASE WHEN precise THEN s.street END, CASE WHEN precise THEN s.street_number END,
    CASE WHEN precise THEN s.lat END, CASE WHEN precise THEN s.lng END,
    CASE WHEN precise THEN s.postal_code END, CASE WHEN precise THEN s.postal_code_source END
  );
  PERFORM set_config('app.property_clone', 'off', true);

  INSERT INTO public.collaboration_imports (organization_id, property_id, source_property_id, source_organization_id,
      source_reference, source_agency_name, commission_percent, terms, imported_by, imported_at)
    VALUES (org, new_id, s.id, s.organization_id, s.reference, source_agency, s.collab_commission_percent, s.collab_terms, uid, stamp)
    RETURNING id INTO imp;

  -- Doar pozele publicabile, în ordinea galeriei (prima devine copertă); fișierul țintă are nume nou, în folderul importatorului.
  INSERT INTO public.collaboration_import_images (import_id, organization_id, property_id, position, source_path, target_path, is_floor_plan, alt, width, height)
  SELECT imp, org, new_id,
         (row_number() OVER (ORDER BY g.position ASC NULLS LAST, g.created_at ASC, g.id ASC))::int - 1,
         g.storage_path,
         org::text || '/' || new_id::text || '/' || gen_random_uuid()::text || coalesce(lower(substring(g.storage_path from '\.[A-Za-z0-9]{1,5}$')), ''),
         g.is_floor_plan, g.alt, g.width, g.height
    FROM public.property_images g
   WHERE g.property_id = s.id AND g.is_confidential IS FALSE AND g.include_in_publish IS TRUE AND g.storage_path IS NOT NULL;
  GET DIAGNOSTICS photos = ROW_COUNT;

  -- Agenția proprietară: agentul anunțului și administratorii; fără identitatea agentului care a importat.
  INSERT INTO public.notifications (organization_id, user_id, type, title, body, link)
  SELECT s.organization_id, u.id, 'collaboration_import', 'Ofertă importată din Colaborare',
         format('Agenția %s a importat în portofoliul ei anunțul %s din Colaborare.', coalesce(my_agency, 'parteneră'), coalesce(s.reference, s.title)),
         '/app/properties/' || s.id
    FROM (SELECT s.assigned_to AS id
          UNION
          SELECT r.user_id FROM public.user_roles r WHERE r.organization_id = s.organization_id AND r.role = 'agency_admin') u
    JOIN public.profiles pr ON pr.id = u.id AND pr.organization_id = s.organization_id AND pr.is_active IS TRUE;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values, created_by)
  VALUES (org, uid, 'collaboration.offer_imported', 'property', new_id,
          jsonb_build_object('reference', ref, 'source_property_id', s.id, 'source_organization_id', s.organization_id,
            'source_agency', source_agency, 'source_reference', s.reference,
            'commission_percent', s.collab_commission_percent, 'terms', s.collab_terms, 'photos', photos), uid);
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_values)
  VALUES (s.organization_id, NULL, 'collaboration.offer_imported_by_partner', 'property', s.id,
          jsonb_build_object('reference', s.reference, 'importer_organization_id', org, 'importer_agency', my_agency, 'imported_at', stamp));

  IF photos > 0 THEN PERFORM public.development_clone_kick(); END IF;
  RETURN jsonb_build_object('created', true, 'propertyId', new_id, 'reference', ref,
    'importedByName', coalesce(nullif(btrim(my_name), ''), 'Tu'), 'importedByMe', true, 'importedAt', stamp, 'photos', photos);
END $$;
REVOKE ALL ON FUNCTION public.import_collaboration_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_collaboration_offer(uuid) TO authenticated;

-- Pozele copiate intră în galerie în ordine: una apare doar după ce fișierul ei a fost copiat
-- și nicio poză dinaintea ei nu mai este în așteptare.
CREATE FUNCTION public.collaboration_import_images_flush(_import_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0; by_user uuid;
BEGIN
  SELECT imported_by INTO by_user FROM public.collaboration_imports WHERE id = _import_id;
  FOR r IN
    SELECT c.* FROM public.collaboration_import_images c
      JOIN public.properties p ON p.id = c.property_id AND p.deleted_at IS NULL
     WHERE c.import_id = _import_id AND c.status = 'copied' AND c.inserted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.collaboration_import_images b
                        WHERE b.import_id = c.import_id AND b.status = 'pending' AND b.position < c.position)
     ORDER BY c.position
  LOOP
    INSERT INTO public.property_images (organization_id, property_id, url, storage_path, position, is_primary, is_confidential,
        include_in_publish, is_floor_plan, alt, width, height, created_by, updated_by)
      VALUES (r.organization_id, r.property_id, r.target_path, r.target_path, r.position, false, false,
        true, r.is_floor_plan, r.alt, r.width, r.height, by_user, by_user);
    UPDATE public.collaboration_import_images SET inserted_at = now() WHERE id = r.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

CREATE FUNCTION public.collaboration_import_images_claim(_limit integer DEFAULT 10, _lease_seconds integer DEFAULT 120)
RETURNS TABLE (image_id uuid, source_path text, target_path text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.collaboration_import_images q
     SET locked_until = now() + make_interval(secs => greatest(_lease_seconds, 1)), attempts = q.attempts + 1
   WHERE q.id IN (SELECT c.id FROM public.collaboration_import_images c
                    JOIN public.properties p ON p.id = c.property_id AND p.deleted_at IS NULL
                   WHERE c.status = 'pending' AND c.next_attempt_at <= now() AND (c.locked_until IS NULL OR c.locked_until < now())
                   ORDER BY c.created_at, c.position LIMIT greatest(_limit, 1) FOR UPDATE OF c SKIP LOCKED)
  RETURNING q.id, q.source_path, q.target_path;
$$;

CREATE FUNCTION public.collaboration_import_image_done(_image_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE imp uuid;
BEGIN
  UPDATE public.collaboration_import_images SET status = 'copied', locked_until = NULL, last_error = NULL
   WHERE id = _image_id AND status = 'pending' RETURNING import_id INTO imp;
  IF imp IS NULL THEN RETURN 0; END IF;
  RETURN public.collaboration_import_images_flush(imp);
END $$;

-- Reîncercare cu pauză care crește; după 8 încercări poza este abandonată și nu le mai ține pe loc pe următoarele.
CREATE FUNCTION public.collaboration_import_image_fail(_image_id uuid, _error text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q record;
BEGIN
  SELECT * INTO q FROM public.collaboration_import_images WHERE id = _image_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'closed'; END IF;
  IF q.attempts >= 8 THEN
    UPDATE public.collaboration_import_images SET status = 'failed', locked_until = NULL, last_error = left(_error, 500) WHERE id = _image_id;
    PERFORM public.collaboration_import_images_flush(q.import_id);
    RETURN 'failed';
  END IF;
  UPDATE public.collaboration_import_images SET locked_until = NULL, last_error = left(_error, 500),
    next_attempt_at = now() + make_interval(secs => least(60 * power(2, greatest(q.attempts, 1) - 1), 3600)::int)
   WHERE id = _image_id;
  RETURN 'retry';
END $$;

REVOKE ALL ON FUNCTION public.collaboration_import_images_flush(uuid), public.collaboration_import_images_claim(integer, integer),
  public.collaboration_import_image_done(uuid), public.collaboration_import_image_fail(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.collaboration_import_images_flush(uuid), public.collaboration_import_images_claim(integer, integer),
  public.collaboration_import_image_done(uuid), public.collaboration_import_image_fail(uuid, text) TO service_role;