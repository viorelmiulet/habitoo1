-- AC3 — Acasă: „Proprietari noi în zona ta”. Numai citire, cu drepturile apelantului.
CREATE INDEX IF NOT EXISTS listings_owner_first_seen_idx ON public.listings (first_seen_at DESC, id) WHERE is_owner;
CREATE INDEX IF NOT EXISTS market_listing_snapshots_price_drop_idx ON public.market_listing_snapshots (captured_at DESC)
 WHERE change_type = 'price' AND previous_price IS NOT NULL AND price < previous_price;

-- Întoarce { count24, items }: anunțurile de la particulari apărute în ultimele 24 de ore în zona aleasă (număr)
-- și cele mai noi _limit anunțuri apărute sau ieftinite în ultimele 7 zile. Fără telefon, titlu sau descriere.
CREATE OR REPLACE FUNCTION public.home_new_owner_listings(_places jsonb, _now timestamptz DEFAULT now(), _limit integer DEFAULT 3)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public SET statement_timeout = '8s' AS $fn$
DECLARE
 place text := public.owner_listings_place_clause(_places);
 lim integer := least(greatest(coalesce(_limit, 3), 1), 10);
 moment timestamptz := coalesce(_now, now());
 result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN
  RETURN jsonb_build_object('count24', 0, 'items', '[]'::jsonb);
 END IF;
 EXECUTE format($q$
  WITH fresh AS (
   SELECT l.id, l.first_seen_at AS event_at, NULL::numeric AS drop_amount, NULL::text AS drop_currency
   FROM public.listings l
   WHERE l.is_owner AND l.first_seen_at >= $1 - interval '7 days' AND l.first_seen_at <= $1 AND (%1$s)
    AND NOT EXISTS (SELECT 1 FROM public.market_listings x WHERE x.source = l.source AND x.source_listing_id = l.external_id AND x.status <> 'active')
   ORDER BY l.first_seen_at DESC, l.id LIMIT $2
  ), drops AS (
   SELECT * FROM (
    SELECT DISTINCT ON (l.id) l.id, s.captured_at AS event_at, s.previous_price - s.price AS drop_amount, coalesce(s.currency, l.currency) AS drop_currency
    FROM public.market_listing_snapshots s
    JOIN public.market_listings m ON m.id = s.market_listing_id AND m.is_private IS TRUE AND m.status = 'active'
    JOIN public.listings l ON l.source = m.source AND l.external_id = m.source_listing_id AND l.is_owner
    WHERE s.change_type = 'price' AND s.previous_price IS NOT NULL AND s.price < s.previous_price
     AND s.captured_at >= $1 - interval '7 days' AND s.captured_at <= $1 AND (%1$s)
     AND NOT EXISTS (SELECT 1 FROM public.market_listing_snapshots later
      WHERE later.market_listing_id = s.market_listing_id AND later.change_type = 'price' AND later.captured_at > s.captured_at)
    ORDER BY l.id, s.captured_at DESC
   ) d ORDER BY event_at DESC, id LIMIT $2
  ), picked AS (
   SELECT * FROM (
    SELECT DISTINCT ON (id) * FROM (SELECT * FROM fresh UNION ALL SELECT * FROM drops) u
    ORDER BY id, event_at DESC, (drop_amount IS NOT NULL) DESC
   ) p ORDER BY event_at DESC, id LIMIT $2
  )
  SELECT jsonb_build_object(
   'count24', (SELECT count(*) FROM public.listings l
    WHERE l.is_owner AND l.first_seen_at >= $1 - interval '24 hours' AND l.first_seen_at <= $1 AND (%1$s)
     AND NOT EXISTS (SELECT 1 FROM public.market_listings x WHERE x.source = l.source AND x.source_listing_id = l.external_id AND x.status <> 'active')),
   'items', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', l.id, 'property_type', l.property_type, 'transaction_type', l.transaction_type, 'rooms', l.rooms,
      'city', l.city, 'zone', l.zone, 'neighborhood', l.neighborhood, 'county', l.county,
      'price', l.price, 'currency', l.currency, 'surface', l.surface, 'image', l.images[1],
      'first_seen_at', l.first_seen_at, 'event_at', p.event_at, 'drop_amount', p.drop_amount, 'drop_currency', p.drop_currency
     ) ORDER BY p.event_at DESC, p.id) FROM picked p JOIN public.listings l ON l.id = p.id), '[]'::jsonb))
 $q$, place) INTO result USING moment, lim;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.home_new_owner_listings(jsonb, timestamptz, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.home_new_owner_listings(jsonb, timestamptz, integer) TO authenticated, service_role;