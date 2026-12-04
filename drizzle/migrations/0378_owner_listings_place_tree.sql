-- Selector ierarhic „Localități și zone” pentru Anunțuri particulari.
-- 1) Clauza de loc primește nivelul „neighborhood” (cartier exact, sub sectorul/localitatea lui);
--    un sector se potrivește doar pe coloana de sector. Alegerile vechi (county/city/zone) rămân valabile.
-- 2) Arborele Județ → Sector/Localitate → Cartier se numără din aceleași coloane normalizate
--    pe care le folosește filtrarea, ca numerele din selector să coincidă cu totalul listei.
CREATE OR REPLACE FUNCTION public.owner_listings_place_clause(_choices jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE s jsonb; terms text[] := '{}'; part text;
BEGIN
 FOR s IN SELECT value FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_choices)='array' THEN _choices ELSE '[]'::jsonb END) LOOP
  part := 'TRUE';
  IF coalesce(s->>'county','') <> '' THEN part := part || format(' AND l.county_key = %L',s->>'county'); END IF;
  IF s->>'kind' <> 'county' AND coalesce(s->>'city','') <> '' THEN part := part || format(' AND l.city_key = %L',s->>'city'); END IF;
  IF s->>'kind' = 'neighborhood' THEN
   IF coalesce(s->>'neighborhood','') = '' THEN
    part := 'FALSE';
   ELSE
    IF coalesce(s->>'zone','') <> '' THEN part := part || format(' AND l.zone_key = %L',s->>'zone'); END IF;
    part := part || format(' AND l.neighborhood_key = %L',s->>'neighborhood');
   END IF;
  ELSIF s->>'kind' NOT IN ('county','city') THEN
   IF s->>'zone' ~ '^sector [1-6]$' THEN
    part := part || format(' AND l.zone_key = %L',s->>'zone');
   ELSE
    part := part || format(' AND (l.zone_key = %L OR l.neighborhood_key = %L)',s->>'zone',s->>'zone');
   END IF;
  END IF;
  terms := array_append(terms,'(' || part || ')');
 END LOOP;
 RETURN coalesce(nullif(array_to_string(terms,' OR '),''),'FALSE');
END $$;
REVOKE ALL ON FUNCTION public.owner_listings_place_clause(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_listings_place_clause(jsonb) TO authenticated, service_role;

-- Rânduri [county_key, level2_key, neighborhood_key, county, city, neighborhood, count].
-- București: nivelul 2 este sectorul; fără sector, anunțul rămâne numai la județ.
-- Restul: nivelul 2 este localitatea. Cartierul există doar sub un nivel 2 identificat.
CREATE OR REPLACE FUNCTION public.owner_listings_place_tree()
RETURNS jsonb LANGUAGE sql STABLE SET search_path=public SET statement_timeout='14s' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_array(county_key, level2, neighborhood_key, county, city, neighborhood, n)), '[]'::jsonb)
 FROM (
  SELECT county_key, level2, CASE WHEN level2 = '' THEN '' ELSE neighborhood_key END AS neighborhood_key,
   min(county) AS county,
   min(city) FILTER (WHERE level2 <> '' AND NOT capital) AS city,
   min(neighborhood) FILTER (WHERE level2 <> '') AS neighborhood,
   count(*) AS n
  FROM (
   SELECT l.county_key, l.county, l.city, l.neighborhood, coalesce(l.neighborhood_key,'') AS neighborhood_key,
    (l.county_key = 'bucuresti' AND l.city_key = 'bucuresti') AS capital,
    CASE WHEN l.county_key = 'bucuresti' AND l.city_key = 'bucuresti'
     THEN CASE WHEN l.zone_key ~ '^sector [1-6]$' THEN l.zone_key ELSE '' END
     ELSE coalesce(l.city_key,'') END AS level2
   FROM public.listings l
   WHERE l.is_owner AND coalesce(l.county_key,'') <> ''
  ) x
  GROUP BY 1, 2, 3
 ) g
$$;
REVOKE ALL ON FUNCTION public.owner_listings_place_tree() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_listings_place_tree() TO authenticated, service_role;