-- TVA FINAL: butonul „+ TVA” de lângă preț. Coloană nouă, cu valoarea implicită „nu”; rândurile existente nu se rescriu,
-- deci nu se schimbă updated_at și nu pornește niciun trigger. `vat_included` rămâne pe loc pentru versiunea publicată.
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS price_plus_vat boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.properties.price_plus_vat IS 'Butonul „+ TVA” de lângă preț: true = la preț se adaugă TVA; false (implicit) = prețul afișat este cel final. Către portaluri: vat_included = NOT price_plus_vat.';
COMMENT ON COLUMN public.properties.vat_included IS 'DEPRECATED (TVA FINAL): înlocuit de price_plus_vat. Valoarea false de aici a fost pusă implicit, fără alegerea agentului, și nu mai este citită.';

-- Singurele oferte la care „+ TVA” se poate dovedi: importate din IMMOFLUX după ce importul a început să scrie câmpul,
-- în agenții unde celelalte oferte importate au primit `true`; `false` a venit deci din `plus_vat` activ la sursă.
-- Triggerele sunt oprite numai pentru această scriere, în aceeași tranzacție: fără updated_at, cozi, notificări sau republicări.
SET LOCAL session_replication_role = replica;
UPDATE public.properties SET price_plus_vat = true
 WHERE id IN ('dd6ea654-dd18-4be1-a115-760b1024c2ed', 'f960eaf3-0589-4152-a4b8-4f6ba016ef45', '40040ab8-b224-4c90-a412-f07f3f8a422c')
   AND source = 'immoflux' AND vat_included IS FALSE AND price_plus_vat IS FALSE;
SET LOCAL session_replication_role = origin;

-- Copiile din ansambluri: ambele stări ale butonului sunt alegeri, deci „neapăsat” nu este un câmp gol de completat.
CREATE OR REPLACE FUNCTION public.property_copy_blank_false_columns() RETURNS text[]
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(array_agg(a.attname::text ORDER BY a.attnum), '{}'::text[])
    FROM pg_attribute a
   WHERE a.attrelid = 'public.properties'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attnotnull
     AND a.atttypid = 'boolean'::regtype
     AND a.attname::text <> ALL (ARRAY['for_sale','for_rent','negotiable','vat_included','price_plus_vat','collaboration','collaboration_opted_out','collaboration_imported','location_precise'])
$$;

-- Importul din Colaborare copiază și butonul „+ TVA” (lista explicită de câmpuri).
CREATE OR REPLACE FUNCTION public.import_collaboration_offer(_property_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid(); org uuid; my_name text; my_agency text; my_collab boolean;
  s public.properties%rowtype; source_agency text; ex record;
  new_id uuid := gen_random_uuid(); ref text; imp uuid; photos integer; stamp timestamptz := now(); precise boolean;
  copy_lat double precision; copy_lng double precision; pub_lat double precision; pub_lng double precision;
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
     AND status IN ('active','reserved','negotiation') AND organization_id <> org
     -- CO3: copia dintr-un ansamblu nu e ofertă; oferta rămâne anunțul original (aceeași regulă ca la afișare).
     AND NOT (development_id IS NOT NULL AND cloned_from_property_id IS NOT NULL);
  IF FOUND THEN
    SELECT name INTO source_agency FROM public.organizations
     WHERE id = s.organization_id AND collaboration_enabled IS NOT FALSE AND archived_at IS NULL AND status IN ('active','trial');
  END IF;
  IF s.id IS NULL OR NOT FOUND THEN
    RAISE EXCEPTION 'Oferta nu mai este disponibilă în Colaborare.' USING ERRCODE = 'P0002';
  END IF;

  ref := public.next_property_reference();
  precise := s.location_precise IS TRUE;
  -- CO4: locație exactă = coordonatele originalului, ca până acum; altfel punctul aproximativ public al originalului
  -- (același calcul ca approximateCoords din src/lib/geo.ts, cu id-ul originalului). Fără ambele coordonate, copia rămâne fără ele.
  IF precise THEN
    copy_lat := s.lat; copy_lng := s.lng;
  ELSIF s.lat IS NOT NULL AND s.lng IS NOT NULL THEN
    SELECT a.lat, a.lng INTO pub_lat, pub_lng FROM public.collaboration_approximate_coords(s.lat, s.lng, s.id::text) a;
    -- CO5: aplicația deplasează din nou orice punct fără locație exactă, după id-ul proprietății (publicCoords din src/lib/geo.ts).
    -- Copia păstrează punctul public al originalului minus propria deplasare, astfel încât punctul ei public să fie exact
    -- punctul public al originalului, nu unul deplasat a doua oară. Deplasarea pe latitudine nu depinde de poziție;
    -- cea pe longitudine depinde de latitudinea salvată, deci se calculează după ea.
    SELECT round((pub_lat - (b.lat - pub_lat))::numeric, 6)::double precision INTO copy_lat
      FROM public.collaboration_approximate_coords(pub_lat, pub_lng, new_id::text) b;
    SELECT round((pub_lng - (c.lng - pub_lng))::numeric, 6)::double precision INTO copy_lng
      FROM public.collaboration_approximate_coords(copy_lat, pub_lng, new_id::text) c;
  END IF;
  -- Fără portal bifat implicit (nici site-ul agenției), ca la clonare.
  PERFORM set_config('app.property_clone', 'on', true);
  -- Lista explicită a câmpurilor copiate: un câmp nou din properties nu se copiază până nu e adăugat aici.
  INSERT INTO public.properties (
    id, organization_id, reference, assigned_to, created_by, updated_by, status, publish_status,
    collaboration, collaboration_opted_out, collaboration_imported,
    -- descriere și tip
    title, description, property_type, category, transaction_kind, market,
    -- prețuri
    price, currency, negotiable, vat_included, price_plus_vat, for_sale, for_rent, sale_price, sale_currency, rent_price, rent_currency,
    -- suprafețe, camere, etaj
    surface, usable_surface, built_surface, land_surface, total_usable_surface, balcony_surface, terrace_surface, garden_surface, street_frontage,
    rooms, bedrooms, bathrooms, kitchens, balconies, terraces, parking_spaces, garages,
    floor, floor_label, building_floors, recessed_floors, has_basement, has_semi_basement, has_ground_floor, has_attic, has_loft,
    -- caracteristici
    build_year, renovation_year, layout, comfort, destination, furnishing, heating, parking, balcony, orientation,
    construction_stage, building_type, building_structure, seismic_risk, finish_state, energy_class, flood_risk, land_classification, commercial_location,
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
    s.price, s.currency, s.negotiable, s.vat_included, s.price_plus_vat, s.for_sale, s.for_rent, s.sale_price, s.sale_currency, s.rent_price, s.rent_currency,
    s.surface, s.usable_surface, s.built_surface, s.land_surface, s.total_usable_surface, s.balcony_surface, s.terrace_surface, s.garden_surface, s.street_frontage,
    s.rooms, s.bedrooms, s.bathrooms, s.kitchens, s.balconies, s.terraces, s.parking_spaces, s.garages,
    s.floor, s.floor_label, s.building_floors, s.recessed_floors, s.has_basement, s.has_semi_basement, s.has_ground_floor, s.has_attic, s.has_loft,
    s.build_year, s.renovation_year, s.layout, s.comfort, s.destination, s.furnishing, s.heating, s.parking, s.balcony, s.orientation,
    s.construction_stage, s.building_type, s.building_structure, s.seismic_risk, s.finish_state, s.energy_class, s.flood_risk, s.land_classification, s.commercial_location,
    s.bathroom_window, s.open_kitchen, s.pet_friendly,
    s.features, s.utilities, s.heating_systems, s.cooling_systems, s.insulation, s.wall_finishes, s.floor_finishes, s.windows, s.blinds, s.shutters,
    s.entry_door, s.interior_doors, s.additional_spaces, s.kitchen_features, s.metering, s.appliances, s.building_amenities, s.street_arrangement, s.views, s.misc_features,
    s.video_url, s.virtual_tour_url,
    s.county, s.city, s.district, s.county_siruta_code, s.uat_siruta_code, s.locality_siruta_code, precise,
    CASE WHEN precise THEN s.address END, CASE WHEN precise THEN s.street END, CASE WHEN precise THEN s.street_number END,
    copy_lat, copy_lng,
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
END $function$;
