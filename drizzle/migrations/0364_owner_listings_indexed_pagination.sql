CREATE INDEX IF NOT EXISTS listings_owner_county_key_idx ON public.listings (is_owner, county_key);
CREATE INDEX IF NOT EXISTS listings_owner_city_key_idx ON public.listings (is_owner, city_key);
CREATE INDEX IF NOT EXISTS listings_zone_key_idx ON public.listings (zone_key);
CREATE INDEX IF NOT EXISTS listings_neighborhood_key_idx ON public.listings (neighborhood_key);
CREATE OR REPLACE FUNCTION public.owner_listings_place_clause(_choices jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE s jsonb; terms text[] := '{}'; part text;
BEGIN
 FOR s IN SELECT value FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_choices)='array' THEN _choices ELSE '[]'::jsonb END) LOOP
  part := 'TRUE';
  IF coalesce(s->>'county','') <> '' THEN part := part || format(' AND l.county_key = %L',s->>'county'); END IF;
  IF s->>'kind' <> 'county' AND coalesce(s->>'city','') <> '' THEN part := part || format(' AND l.city_key = %L',s->>'city'); END IF;
  IF s->>'kind' NOT IN ('county','city') THEN part := part || format(' AND (l.zone_key = %L OR l.neighborhood_key = %L)',s->>'zone',s->>'zone'); END IF;
  terms := array_append(terms,'(' || part || ')');
 END LOOP;
 RETURN coalesce(nullif(array_to_string(terms,' OR '),''),'FALSE');
END $$;
REVOKE ALL ON FUNCTION public.owner_listings_place_clause(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_listings_place_clause(jsonb) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.search_listings_places(_choices jsonb)
RETURNS SETOF public.listings LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 RETURN QUERY EXECUTE 'SELECT l.* FROM public.listings l WHERE ' || public.owner_listings_place_clause(_choices);
END $$;
REVOKE ALL ON FUNCTION public.search_listings_places(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_listings_places(jsonb) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.owner_listings_page(_filters jsonb DEFAULT '{}'::jsonb, _offset integer DEFAULT 0, _limit integer DEFAULT 15, _sort text DEFAULT 'newest', _today timestamptz DEFAULT date_trunc('day',now()))
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public SET statement_timeout='14s' AS $$
DECLARE w text := 'l.is_owner = true'; k text; col text; op text; v jsonb; parts text[]; term text; ordering text; result jsonb;
BEGIN
 w := w || CASE WHEN _filters->>'scope'='facebook' THEN ' AND l.source = ''facebook''' ELSE ' AND l.source <> ''facebook''' END;
 IF jsonb_array_length(coalesce(_filters->'places','[]')) > 0 THEN
  w := w || ' AND (' || public.owner_listings_place_clause(_filters->'places') || ')';
 ELSE
  FOREACH k IN ARRAY ARRAY['county','city'] LOOP
   IF coalesce(_filters->>k,'') <> '' THEN w := w || format(' AND l.%I = %L', k || '_key',_filters->>k); END IF;
  END LOOP;
  IF jsonb_array_length(coalesce(_filters->'zone','[]')) > 0 THEN
   parts := '{}';
   FOR term IN SELECT jsonb_array_elements_text(_filters->'zone') LOOP
    parts := array_append(parts,format('l.zone_key = %L',term));
    IF term !~ '^sector [1-6]$' THEN parts := array_append(parts,format('l.neighborhood_key = %L',term)); END IF;
   END LOOP;
   w := w || ' AND (' || array_to_string(parts,' OR ') || ')';
  END IF;
 END IF;
 FOREACH k IN ARRAY ARRAY['source','externalId','propertyType'] LOOP
  IF coalesce(_filters->>k,'') <> '' THEN
   col := CASE k WHEN 'externalId' THEN 'external_id' WHEN 'propertyType' THEN 'property_type' ELSE k END;
   w := w || format(' AND l.%I %s %L',col,CASE WHEN k='propertyType' THEN 'ILIKE' ELSE '=' END,_filters->>k);
  END IF;
 END LOOP;
 FOR k,col,op IN SELECT * FROM (VALUES ('priceMin','price','>='),('priceMax','price','<='),('surfaceMin','surface','>='),('surfaceMax','surface','<='),('floorMin','floor_num','>='),('floorMax','floor_num','<='),('yearMin','year_built','>='),('yearMax','year_built','<='),('cutoff','first_seen_at','>=')) f LOOP
  IF _filters->>k IS NOT NULL THEN
   term := format('l.%I %s %L',col,op,_filters->>k);
   IF col='year_built' AND coalesce(_filters->>'yearUnknown','true') <> 'false' THEN term := '(' || term || ' OR l.year_built IS NULL)'; END IF;
   w := w || ' AND ' || term;
  END IF;
 END LOOP;
 IF jsonb_array_length(coalesce(_filters->'rooms','[]')) > 0 THEN
  parts := '{}';
  FOR v IN SELECT value FROM jsonb_array_elements(_filters->'rooms') LOOP
   IF v::text IN ('1','2','3','4','5') THEN parts := array_append(parts, format('l.rooms %s %L',CASE WHEN v::text='5' THEN '>=' ELSE '=' END,v::text)); END IF;
  END LOOP;
  IF cardinality(parts)>0 THEN w := w || ' AND (' || array_to_string(parts,' OR ') || ')'; END IF;
 END IF;
 FOR term IN SELECT jsonb_array_elements_text(coalesce(_filters->'terms','[]')) LOOP
  w := w || format(' AND (l.title ILIKE %L OR l.description ILIKE %L OR l.location ILIKE %L)','%'||term||'%','%'||term||'%','%'||term||'%');
 END LOOP;
 w := w || CASE _filters->>'category'
 WHEN 'apartamente' THEN ' AND l.property_type ILIKE ''%apart%'''
 WHEN 'case' THEN ' AND l.property_type ILIKE ''%cas%'''
 WHEN 'comerciale' THEN ' AND (l.property_type ILIKE ''%comercial%'' OR l.property_type ILIKE ''%birou%'' OR l.property_type ILIKE ''%garaj%'')'
 WHEN 'terenuri' THEN ' AND l.property_type ILIKE ''%teren%''' ELSE '' END;
 w := w || CASE _filters->>'transaction'
 WHEN 'sale' THEN ' AND (l.transaction_type ILIKE ''%vanz%'' OR l.transaction_type ILIKE ''%vânz%'' OR l.transaction_type ILIKE ''%sale%'')'
 WHEN 'rent' THEN ' AND (l.transaction_type ILIKE ''%inch%'' OR l.transaction_type ILIKE ''%închi%'' OR l.transaction_type ILIKE ''%rent%'' OR l.transaction_type ILIKE ''%lease%'')'
 WHEN 'rent_day' THEN ' AND (l.transaction_type ILIKE ''%pe zi%'' OR l.description ILIKE ''%pe zi%'')' ELSE '' END;
 IF _sort='newest' THEN
  ordering := 'day DESC NULLS LAST, turn, source_order, source_first_id';
  EXECUTE format($q$
   WITH filtered AS MATERIALIZED (
    SELECT l.id,l.source,l.first_seen_at,(l.first_seen_at AT TIME ZONE 'UTC')::date day FROM public.listings l WHERE %s
   ), ranked AS (
    SELECT *,row_number() OVER(PARTITION BY day,source ORDER BY first_seen_at DESC NULLS LAST,id) turn,
     coalesce(array_position(ARRAY['storia','romimo','olx','imoradar','imobiliare','anuntul','facebook','homezz'],source),9) source_order,
     min(id::text) OVER(PARTITION BY day,source) source_first_id FROM filtered
   ), page AS (SELECT id,row_number() OVER(ORDER BY %s) position FROM ranked ORDER BY %s LIMIT $1 OFFSET $2)
   SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),'newToday',(SELECT count(*) FROM filtered WHERE first_seen_at >= $3),
    'items',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY page.position) FROM page JOIN public.listings l USING(id)),'[]'::jsonb))
  $q$,w,ordering,ordering) INTO result USING least(greatest(_limit,1),100),greatest(_offset,0),_today;
 ELSE
  ordering := CASE _sort WHEN 'price_asc' THEN 'l.price ASC' WHEN 'price_desc' THEN 'l.price DESC' WHEN 'surface_desc' THEN 'l.surface DESC' ELSE 'l.price ASC' END || ' NULLS LAST,l.scraped_at DESC NULLS LAST,l.id';
  EXECUTE format($q$
   WITH counts AS (SELECT count(*) total,count(*) FILTER(WHERE l.first_seen_at >= $3) today FROM public.listings l WHERE %s),
   page AS (SELECT l.*,row_number() OVER(ORDER BY %s) position FROM public.listings l WHERE %s ORDER BY %s LIMIT $1 OFFSET $2)
   SELECT jsonb_build_object('total',counts.total,'newToday',counts.today,'items',coalesce((SELECT jsonb_agg(to_jsonb(page)-'position' ORDER BY position) FROM page),'[]'::jsonb)) FROM counts
  $q$,w,ordering,w,ordering) INTO result USING least(greatest(_limit,1),100),greatest(_offset,0),_today;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.owner_listings_page(jsonb,integer,integer,text,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_listings_page(jsonb,integer,integer,text,timestamptz) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.owner_listings_facets(_scope text DEFAULT 'habitoo')
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public SET statement_timeout='14s' AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(g)-'first_id' ORDER BY first_id),'[]'::jsonb) FROM (
  SELECT county,city,zone,neighborhood,property_type,count(*) count,min(id::text) first_id
  FROM public.listings WHERE is_owner AND CASE WHEN _scope='facebook' THEN source='facebook' ELSE source <> 'facebook' END
  GROUP BY county,city,zone,neighborhood,property_type
 ) g
$$;
REVOKE ALL ON FUNCTION public.owner_listings_facets(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_listings_facets(text) TO authenticated, service_role;
ANALYZE public.listings;