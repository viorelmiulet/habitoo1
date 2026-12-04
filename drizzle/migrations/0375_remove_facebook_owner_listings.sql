-- Renunțăm la colectarea din Facebook în „Anunțuri particulari”.
-- 1) Ștergere definitivă: pozele din coadă și comentariile se șterg în cascadă;
--    importurile în portofoliu rămân, doar legătura către anunț devine NULL.
DELETE FROM public.listings WHERE is_owner = true AND source = 'facebook';

-- 2) Funcțiile listei: fără ramura scope='facebook' și fără filtrele devenite inutile.
--    Parametrii _scope / _filters.scope rămân acceptați (ignorați) pentru apelurile vechi.
CREATE OR REPLACE FUNCTION public.owner_listings_facets(_scope text DEFAULT 'habitoo'::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
 SET statement_timeout TO '14s'
AS $function$
 SELECT coalesce(jsonb_agg(to_jsonb(g)-'first_id' ORDER BY first_id),'[]'::jsonb) FROM (
  SELECT county,city,zone,neighborhood,property_type,count(*) count,min(id::text) first_id
  FROM public.listings WHERE is_owner
  GROUP BY county,city,zone,neighborhood,property_type
 ) g
$function$;

CREATE OR REPLACE FUNCTION public.owner_listings_page(_filters jsonb DEFAULT '{}'::jsonb, _offset integer DEFAULT 0, _limit integer DEFAULT 15, _sort text DEFAULT 'newest'::text, _today timestamp with time zone DEFAULT date_trunc('day'::text, now()))
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
 SET statement_timeout TO '14s'
AS $function$
DECLARE w text := 'l.is_owner = true'; k text; col text; op text; v jsonb; parts text[]; term text; ordering text; result jsonb;
BEGIN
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
  ordering := 'observed_day DESC NULLS LAST, turn, source_order, source_first_id';
  EXECUTE format($q$
   WITH filtered AS MATERIALIZED (
    SELECT l.id,l.source,l.first_seen_at,(l.first_seen_at AT TIME ZONE 'UTC')::date AS observed_day FROM public.listings l WHERE %s
   ), ranked AS (
    SELECT *,row_number() OVER(PARTITION BY observed_day,source ORDER BY first_seen_at DESC NULLS LAST,id) turn,
     coalesce(array_position(ARRAY['storia','romimo','olx','imoradar','imobiliare','anuntul','homezz'],source),9) source_order,
     min(id::text) OVER(PARTITION BY observed_day,source) source_first_id FROM filtered
   ), page AS (SELECT id,row_number() OVER(ORDER BY %s) position FROM ranked ORDER BY %s LIMIT $1 OFFSET $2)
   SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),'newToday',(SELECT count(*) FROM filtered WHERE first_seen_at >= $3),
    'items',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY page.position) FROM page JOIN public.listings l USING(id)),'[]'::jsonb))
  $q$,w,ordering,ordering) INTO result USING least(greatest(_limit,1),200),greatest(_offset,0),_today;
 ELSE
  ordering := CASE _sort WHEN 'price_asc' THEN 'l.price ASC' WHEN 'price_desc' THEN 'l.price DESC' WHEN 'surface_desc' THEN 'l.surface DESC' ELSE 'l.price ASC' END || ' NULLS LAST,l.scraped_at DESC NULLS LAST,l.id';
  EXECUTE format($q$
   WITH counts AS (SELECT count(*) total,count(*) FILTER(WHERE l.first_seen_at >= $3) today FROM public.listings l WHERE %s),
   page AS (SELECT l.*,row_number() OVER(ORDER BY %s) position FROM public.listings l WHERE %s ORDER BY %s LIMIT $1 OFFSET $2)
   SELECT jsonb_build_object('total',counts.total,'newToday',counts.today,'items',coalesce((SELECT jsonb_agg(to_jsonb(page)-'position' ORDER BY position) FROM page),'[]'::jsonb)) FROM counts
  $q$,w,ordering,w,ordering) INTO result USING least(greatest(_limit,1),200),greatest(_offset,0),_today;
 END IF;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.refresh_public_llms_statistics()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  INSERT INTO public.public_statistics_cache (id, data, refreshed_at)
  SELECT true, jsonb_build_object(
    'owner_sources', (SELECT COALESCE(jsonb_agg(jsonb_build_object('source', source, 'count', n) ORDER BY source), '[]'::jsonb) FROM (SELECT source, count(*) AS n FROM public.listings WHERE is_owner = true GROUP BY source) AS counts),
    'market_active', (SELECT count(*) FROM public.market_listings WHERE status = 'active')
  ), now()
  ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, refreshed_at = EXCLUDED.refreshed_at;
$function$;

-- 3) Sursa 'facebook' nu mai este acceptată la scriere. NOT VALID: rândurile vechi
--    care nu sunt de la particulari expiră prin regula existentă de 60 de zile.
ALTER TABLE public.listings DROP CONSTRAINT listings_source_check;
ALTER TABLE public.listings ADD CONSTRAINT listings_source_check
  CHECK (source = ANY (ARRAY['storia'::text, 'imobiliare'::text, 'olx'::text, 'romimo'::text, 'imoradar'::text, 'anuntul'::text, 'homezz'::text])) NOT VALID;