DO $$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.owner_listings_page(jsonb,integer,integer,text,timestamptz)'::regprocedure) INTO definition;
 definition := replace(definition, '::date day FROM', '::date AS observed_day FROM');
 definition := replace(definition, 'PARTITION BY day,source', 'PARTITION BY observed_day,source');
 definition := replace(definition, 'day DESC NULLS LAST', 'observed_day DESC NULLS LAST');
 EXECUTE definition;
END $$;