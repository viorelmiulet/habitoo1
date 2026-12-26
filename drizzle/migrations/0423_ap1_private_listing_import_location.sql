-- AP1 — importul din Anunțuri particulari completează județul și localitatea oficială.
-- Față de definiția anterioară se schimbă doar locația (city, county, district și cele trei coduri SIRUTA).
-- Acordul, drepturile, pozele, proprietarul și notele interne sunt neschimbate; proprietățile existente nu sunt atinse.
CREATE OR REPLACE FUNCTION public.import_private_listing(_listing_id uuid, _property_id uuid, _images jsonb, _consent boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE l public.listings%rowtype; p public.profiles%rowtype; org uuid; existing uuid; kind public.transaction_kind; ptype text; stamp timestamptz := now();
 loc_city text; loc_county text; loc_district text; county_code integer; uat_code integer; locality_code integer;
 county_key text; city_key text; raw_name text; sector text; hits integer;
BEGIN
 IF auth.uid() IS NULL OR _consent IS DISTINCT FROM true THEN RAISE EXCEPTION 'Acordul proprietarului este obligatoriu.'; END IF;
 org := public.current_org();
 SELECT * INTO p FROM public.profiles WHERE id = auth.uid() AND is_active = true;
 IF org IS NULL OR p.id IS NULL OR p.organization_id IS DISTINCT FROM org THEN RAISE EXCEPTION 'Nu ai acces la o agenție activă.'; END IF;
 SELECT * INTO l FROM public.listings WHERE id = _listing_id AND is_owner = true;
 IF l.id IS NULL THEN RAISE EXCEPTION 'Anunțul nu mai există.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(org::text || ':' || l.source || ':' || l.external_id, 0));
 SELECT property_id INTO existing FROM public.private_listing_imports WHERE organization_id = org AND source = l.source AND external_id = l.external_id;
 IF existing IS NOT NULL THEN RETURN jsonb_build_object('propertyId', existing, 'created', false); END IF;
 IF jsonb_typeof(_images) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Imagini invalide.'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(_images) AS im WHERE im->>'path' NOT LIKE org::text || '/' || _property_id::text || '/%' OR im->>'path' IS NULL OR im->>'path' LIKE '%..%') THEN RAISE EXCEPTION 'Imagini invalide.'; END IF;
 kind := CASE WHEN lower(coalesce(l.transaction_type,'')) ~ '(rent|lease|înch|inch|pe zi)' THEN 'rent'::public.transaction_kind ELSE 'sale'::public.transaction_kind END;
 ptype := CASE WHEN lower(coalesce(l.property_type,'')) ~ '(garson|studio)' THEN 'studio' WHEN lower(l.property_type) ~ '(apart|apartment)' THEN 'apartment' WHEN lower(l.property_type) ~ '(cas|vil|house)' THEN 'house' WHEN lower(l.property_type) ~ '(teren|land)' THEN 'land' WHEN lower(l.property_type) ~ '(birou|office)' THEN 'office' WHEN lower(l.property_type) ~ '(comercial|commercial)' THEN 'commercial' ELSE coalesce(nullif(l.property_type,''),'apartment') END;
 -- Locația: textul primit rămâne valoarea de rezervă; codurile se completează numai la o potrivire unică în nomenclator.
 loc_city := l.city; loc_county := l.county;
 loc_district := concat_ws(', ',nullif(l.zone,''),CASE WHEN l.neighborhood IS DISTINCT FROM l.zone THEN nullif(l.neighborhood,'') END);
 county_key := public.ro_normalize_name(public.listing_place_label(l.county));
 IF county_key <> '' THEN
  SELECT min(c.siruta_code), min(c.name), count(*) INTO county_code, raw_name, hits FROM public.ro_counties c
   WHERE c.active AND public.ro_normalize_name(public.listing_place_label(c.name)) = county_key;
  IF hits = 1 THEN
   -- Numele în forma scrisă de selectorul din formular: fără prefix administrativ, majusculă la început de cuvânt.
   SELECT string_agg(upper(translate(left(m[1],1),'ăâîşţșț','ĂÂÎŞŢȘȚ')) || substr(m[1],2) || m[2], '' ORDER BY ord) INTO loc_county
    FROM regexp_matches(lower(translate(btrim(regexp_replace(raw_name,'^(MUNICIPIUL|ORAŞ|ORAȘ|ORASUL|ORAŞUL|ORAȘUL|COMUNA|JUDEŢUL|JUDEȚUL)\s+','','i')),'ĂÂÎŞŢȘȚ','ăâîşţșț')), '([^\s/-]*)([\s/-]?)', 'g') WITH ORDINALITY AS r(m, ord);
   IF county_key = 'bucuresti' THEN
    sector := substring(l.zone from '(?i)^\s*sector(?:ul)?\s*([1-6])\s*$');
    IF sector IS NOT NULL THEN
     SELECT min(x.siruta_code), min(x.uat_siruta_code), count(*) INTO locality_code, uat_code, hits FROM public.ro_localities x
      WHERE x.active AND x.county_siruta_code = county_code AND x.type = 'sector' AND public.ro_normalize_name(x.name) ~ ('(^| )sectorul ' || sector || '$');
     IF hits = 1 THEN
      loc_city := 'Sector ' || sector;
      loc_district := concat_ws(', ',CASE WHEN l.neighborhood IS DISTINCT FROM l.zone THEN nullif(l.neighborhood,'') END);
     ELSE locality_code := NULL; uat_code := NULL;
     END IF;
    END IF;
   ELSE
    city_key := public.ro_normalize_name(public.listing_place_label(l.city));
    IF city_key <> '' THEN
     SELECT min(x.siruta_code), min(x.uat_siruta_code), min(x.name), count(*) INTO locality_code, uat_code, raw_name, hits FROM public.ro_localities x
      WHERE x.active AND x.county_siruta_code = county_code AND public.ro_normalize_name(public.listing_place_label(x.name)) = city_key;
     IF hits = 1 THEN
      SELECT string_agg(upper(translate(left(m[1],1),'ăâîşţșț','ĂÂÎŞŢȘȚ')) || substr(m[1],2) || m[2], '' ORDER BY ord) INTO loc_city
       FROM regexp_matches(lower(translate(raw_name,'ĂÂÎŞŢȘȚ','ăâîşţșț')), '([^\s/-]*)([\s/-]?)', 'g') WITH ORDINALITY AS r(m, ord);
     ELSE locality_code := NULL; uat_code := NULL;
     END IF;
    END IF;
   END IF;
  ELSE county_code := NULL;
  END IF;
 END IF;
 INSERT INTO public.properties (id,organization_id,reference,title,description,property_type,transaction_kind,status,price,currency,for_sale,for_rent,sale_price,sale_currency,rent_price,rent_currency,surface,usable_surface,land_surface,rooms,floor,floor_label,city,county,district,county_siruta_code,uat_siruta_code,locality_siruta_code,assigned_to,created_by,internal_notes,collaboration_opted_out)
 VALUES (_property_id,org,public.next_property_reference(),coalesce(nullif(l.title,''),'Anunț fără titlu'),l.description,ptype,kind,'draft',l.price,coalesce(nullif(l.currency,''),'EUR'),kind='sale',kind='rent',CASE WHEN kind='sale' THEN l.price END,CASE WHEN kind='sale' THEN coalesce(l.currency,'EUR') END,CASE WHEN kind='rent' THEN l.price END,CASE WHEN kind='rent' THEN coalesce(l.currency,'EUR') END,l.surface,CASE WHEN ptype <> 'land' THEN l.surface END,CASE WHEN ptype='land' THEN l.surface END,l.rooms,l.floor_num,l.floor,loc_city,loc_county,loc_district,county_code,uat_code,locality_code,auth.uid(),auth.uid(),concat_ws(E'\n','Anunțul original: ' || coalesce(l.url,''),'Sursă: ' || CASE l.source WHEN 'anuntul' THEN 'Anuntul.ro' WHEN 'imoradar' THEN 'Imoradar24' WHEN 'imobiliare' THEN 'Imobiliare.ro' WHEN 'storia' THEN 'Storia' WHEN 'romimo' THEN 'Romimo' WHEN 'olx' THEN 'OLX' ELSE l.source END,'Acordul proprietarului confirmat de ' || coalesce(nullif(p.full_name,''),'Agent') || ' la ' || to_char(stamp AT TIME ZONE 'Europe/Bucharest','DD.MM.YYYY HH24:MI:SS') || ' (Europe/Bucharest)'),true);
 PERFORM public.attach_import_owner(_property_id,org,auth.uid(),jsonb_build_object(
 'phone',coalesce(nullif(trim(l.phone),''),nullif(trim(l.raw_data->>'phone'),''),nullif(trim(l.raw_data->>'telefon'),''),nullif(trim(l.raw_data->'owner'->>'phone'),'')),
 'name',coalesce(nullif(trim(l.raw_data->>'owner_name'),''),nullif(trim(l.raw_data->>'seller_name'),''),nullif(trim(l.raw_data->'owner'->>'name'),''))),
 'Hartă',CASE l.source WHEN 'anuntul' THEN 'Anuntul.ro' WHEN 'homezz' THEN 'Homezz.ro' WHEN 'imoradar' THEN 'Imoradar24' WHEN 'imobiliare' THEN 'Imobiliare.ro' WHEN 'storia' THEN 'Storia' WHEN 'romimo' THEN 'Romimo' WHEN 'olx' THEN 'OLX' WHEN 'facebook' THEN 'Facebook' ELSE l.source END);
 INSERT INTO public.property_images (organization_id,property_id,url,storage_path,position,is_primary,created_by)
 SELECT org,_property_id,im->>'path',im->>'path',ordinality::int-1,ordinality=1,auth.uid() FROM jsonb_array_elements(_images) WITH ORDINALITY AS imgs(im,ordinality);
 INSERT INTO public.private_listing_imports (organization_id,source,external_id,listing_id,property_id,imported_by,consent_at) VALUES (org,l.source,l.external_id,l.id,_property_id,auth.uid(),stamp);
 RETURN jsonb_build_object('propertyId',_property_id,'created',true);
END $function$;