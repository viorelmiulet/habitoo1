-- Anunțuri particulari: valorile de localizare primite de la sursă se păstrează separat,
-- iar localizarea canonică (sector din nomenclator, cartier canonic, Militari Residence)
-- se recalculează din ele în triggerul existent. Refacere: UPDATE public.listings SET city = city.
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS source_county text,
  ADD COLUMN IF NOT EXISTS source_city text,
  ADD COLUMN IF NOT EXISTS source_zone text,
  ADD COLUMN IF NOT EXISTS source_neighborhood text;
COMMENT ON COLUMN public.listings.source_county IS 'Județul primit de la sursă, înainte de normalizare.';
COMMENT ON COLUMN public.listings.source_city IS 'Localitatea primită de la sursă, înainte de normalizare.';
COMMENT ON COLUMN public.listings.source_zone IS 'Sectorul/zona primită de la sursă, înainte de normalizare.';
COMMENT ON COLUMN public.listings.source_neighborhood IS 'Cartierul primit de la sursă, înainte de normalizare.';

CREATE OR REPLACE FUNCTION public.listing_fold_name(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $function$
  SELECT lower(translate(btrim(regexp_replace(coalesce(v, ''), '\s+', ' ', 'g')), 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt'))
$function$;

CREATE OR REPLACE FUNCTION public.canonical_listing_geography(_city text, _county text, _zone text, _neighborhood text, _title text)
RETURNS TABLE(city text, county text, zone text, neighborhood text)
LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $function$
#variable_conflict use_variable
DECLARE ck text; cok text; nk text; nf text; matched text; sector text; sectors integer;
BEGIN
 -- Regula 5: Militari Residence este zonă proprie în Chiajna, Ilfov; are prioritate.
 IF public.ro_normalize_name(_neighborhood) IN ('militari residence', 'militari rezidence')
    OR public.ro_normalize_name(_title) ~ '(^| )militari re[sz]idence( |$)' THEN
  city := 'Chiajna'; county := 'Ilfov'; zone := NULL; neighborhood := 'Militari Residence';
  RETURN NEXT; RETURN;
 END IF;

 -- Localitate, județ și sector: normalizarea existentă, neschimbată.
 SELECT g.city, g.county, g.zone INTO city, county, zone FROM public.normalize_listing_geography(_city, _county, _zone, NULL) g;
 IF city IS NOT NULL THEN
  SELECT min(public.listing_place_label(l.name)) INTO matched FROM public.ro_localities l
   WHERE l.active AND public.ro_normalize_name(public.listing_place_label(l.name)) = public.ro_normalize_name(city)
   HAVING count(DISTINCT public.listing_place_label(l.name)) = 1;
  city := coalesce(matched, city);
 END IF;
 ck := public.ro_normalize_name(city); cok := public.ro_normalize_name(county);
 neighborhood := public.listing_place_label(_neighborhood); nk := public.ro_normalize_name(neighborhood);

 -- Regula 4: cartier identic cu localitatea.
 IF neighborhood IS NOT NULL AND nk = ck THEN neighborhood := NULL; END IF;

 IF neighborhood IS NOT NULL THEN
  matched := NULL;
  IF ck = 'bucuresti' THEN
   SELECT public.listing_place_label(i.name) INTO matched FROM public.imobiliare_locations i
    WHERE i.depth = 3 AND i.name_normalized = nk AND i.county_normalized = 'bucuresti'
    ORDER BY (i.city_normalized ~ '^sector [1-6]$') DESC, i.id LIMIT 1;
  ELSE
   SELECT public.listing_place_label(i.name) INTO matched FROM public.imobiliare_locations i
    WHERE i.depth = 3 AND i.name_normalized = nk AND i.city_normalized = ck
      AND public.ro_normalize_name(public.listing_place_label(i.county_name)) = cok
    ORDER BY i.id LIMIT 1;
  END IF;
  IF matched IS NULL THEN
   -- Regula 3: numele începe cu un cartier din nomenclatorul aceleiași localități, urmat de spațiu sau paranteză.
   nf := public.listing_fold_name(neighborhood);
   IF ck = 'bucuresti' THEN
    SELECT public.listing_place_label(i.name) INTO matched FROM public.imobiliare_locations i
     WHERE i.depth = 3 AND i.county_normalized = 'bucuresti'
       AND i.city_normalized = ANY (ARRAY['sector 1','sector 2','sector 3','sector 4','sector 5','sector 6','ultracentral','bucuresti'])
       AND i.name_normalized NOT IN ('', ck)
       AND left(nf, length(public.listing_fold_name(i.name)) + 1) IN (public.listing_fold_name(i.name) || ' ', public.listing_fold_name(i.name) || '(')
     ORDER BY length(public.listing_fold_name(i.name)) DESC, i.id LIMIT 1;
   ELSE
    SELECT public.listing_place_label(i.name) INTO matched FROM public.imobiliare_locations i
     WHERE i.depth = 3 AND i.city_normalized = ck
       AND public.ro_normalize_name(public.listing_place_label(i.county_name)) = cok
       AND i.name_normalized NOT IN ('', ck)
       AND left(nf, length(public.listing_fold_name(i.name)) + 1) IN (public.listing_fold_name(i.name) || ' ', public.listing_fold_name(i.name) || '(')
     ORDER BY length(public.listing_fold_name(i.name)) DESC, i.id LIMIT 1;
   END IF;
   IF matched IS NULL THEN
    -- Nume neasociat: rămâne, cu ortografia deja folosită de celelalte anunțuri din localitate.
    SELECT public.listing_place_label(l.neighborhood) INTO matched FROM public.listings l
     WHERE l.neighborhood_key = nk AND l.city_key = ck AND l.county_key = cok
     ORDER BY (l.neighborhood ~ '[ăâîșțşţĂÂÎȘȚŞŢ]') DESC, l.neighborhood COLLATE "C" LIMIT 1;
   END IF;
  END IF;
  neighborhood := coalesce(matched, neighborhood);
  nk := public.ro_normalize_name(neighborhood);
 END IF;

 -- Regula 2: în București, sectorul vine din nomenclator; „Ultracentral” sau cartier lipsă păstrează sectorul sursei.
 IF ck = 'bucuresti' AND neighborhood IS NOT NULL THEN
  SELECT count(DISTINCT i.city_normalized), min(i.city_normalized) INTO sectors, sector FROM public.imobiliare_locations i
   WHERE i.depth = 3 AND i.name_normalized = nk AND i.county_normalized = 'bucuresti' AND i.city_normalized ~ '^sector [1-6]$';
  IF sectors = 1 THEN zone := 'Sector ' || right(sector, 1); END IF;
 END IF;
 RETURN NEXT;
END $function$;

REVOKE ALL ON FUNCTION public.canonical_listing_geography(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.canonical_listing_geography(text, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.listings_normalize_geography_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE g record;
BEGIN
 IF TG_OP = 'INSERT' THEN
  -- Scriitorii care nu trimit coloanele sursei: valorile primite sunt chiar cele ale sursei.
  IF NEW.source_city IS NULL AND NEW.source_county IS NULL AND NEW.source_zone IS NULL AND NEW.source_neighborhood IS NULL THEN
   NEW.source_city := NEW.city; NEW.source_county := NEW.county; NEW.source_zone := NEW.zone; NEW.source_neighborhood := NEW.neighborhood;
  END IF;
  SELECT * INTO g FROM public.canonical_listing_geography(NEW.source_city, NEW.source_county, NEW.source_zone, NEW.source_neighborhood, NEW.title);
 ELSE
  SELECT * INTO g FROM public.canonical_listing_geography(NEW.source_city, NEW.source_county, NEW.source_zone, NEW.source_neighborhood, NEW.title);
  IF ROW(NEW.city, NEW.county, NEW.zone, NEW.neighborhood) IS NOT DISTINCT FROM ROW(g.city, g.county, g.zone, g.neighborhood) THEN RETURN NEW; END IF;
  -- O valoare canonică scrisă direct, fără coloana sursei, devine noua valoare a sursei.
  IF NEW.city IS DISTINCT FROM OLD.city OR NEW.county IS DISTINCT FROM OLD.county OR NEW.zone IS DISTINCT FROM OLD.zone OR NEW.neighborhood IS DISTINCT FROM OLD.neighborhood THEN
   IF NEW.city IS DISTINCT FROM OLD.city THEN NEW.source_city := NEW.city; END IF;
   IF NEW.county IS DISTINCT FROM OLD.county THEN NEW.source_county := NEW.county; END IF;
   IF NEW.zone IS DISTINCT FROM OLD.zone THEN NEW.source_zone := NEW.zone; END IF;
   IF NEW.neighborhood IS DISTINCT FROM OLD.neighborhood THEN NEW.source_neighborhood := NEW.neighborhood; END IF;
   SELECT * INTO g FROM public.canonical_listing_geography(NEW.source_city, NEW.source_county, NEW.source_zone, NEW.source_neighborhood, NEW.title);
  END IF;
 END IF;
 NEW.city := g.city; NEW.county := g.county; NEW.zone := g.zone; NEW.neighborhood := g.neighborhood;
 RETURN NEW;
END $function$;

-- Același trigger, cu lista de coloane extinsă (titlu și valorile sursei).
DROP TRIGGER IF EXISTS listings_normalize_geography ON public.listings;
CREATE TRIGGER listings_normalize_geography
 BEFORE INSERT OR UPDATE OF city, county, zone, neighborhood, title, source_city, source_county, source_zone, source_neighborhood
 ON public.listings FOR EACH ROW EXECUTE FUNCTION public.listings_normalize_geography_trigger();

-- Anunțurile existente: valorile de acum devin valorile sursei, apoi regulile se aplică o singură dată.
ALTER TABLE public.listings DISABLE TRIGGER listings_touch_updated_at;
UPDATE public.listings SET source_county = county, source_city = city, source_zone = zone, source_neighborhood = neighborhood;
ALTER TABLE public.listings ENABLE TRIGGER listings_touch_updated_at;
