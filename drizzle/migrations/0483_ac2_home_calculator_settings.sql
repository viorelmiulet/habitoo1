-- AC2: tarifele pentru „Calculator rapid” de pe Acasă. Un singur rând; citire pentru utilizatorii autentificați,
-- scriere numai pentru SuperAdmin; o configurație greșită este refuzată la salvare.
CREATE OR REPLACE FUNCTION public.home_calculator_config_valid(c jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  band jsonb;
  key text;
  prev numeric := -1;
  i integer := 0;
  v numeric;
BEGIN
  IF c IS NULL OR jsonb_typeof(c) IS DISTINCT FROM 'object' OR jsonb_typeof(c -> 'bands') IS DISTINCT FROM 'array' THEN
    RETURN false;
  END IF;
  IF jsonb_array_length(c -> 'bands') < 1 OR jsonb_array_length(c -> 'bands') > 20 THEN
    RETURN false;
  END IF;
  FOR band IN SELECT value FROM jsonb_array_elements(c -> 'bands') LOOP
    IF jsonb_typeof(band) IS DISTINCT FROM 'object'
       OR jsonb_typeof(band -> 'from') IS DISTINCT FROM 'number'
       OR jsonb_typeof(band -> 'base') IS DISTINCT FROM 'number'
       OR jsonb_typeof(band -> 'percent') IS DISTINCT FROM 'number' THEN
      RETURN false;
    END IF;
    v := (band ->> 'from')::numeric;
    IF (i = 0 AND v <> 0) OR (i > 0 AND v <= prev) THEN
      RETURN false;
    END IF;
    IF (band ->> 'base')::numeric < 0 OR (band ->> 'percent')::numeric <= 0 OR (band ->> 'percent')::numeric > 100 THEN
      RETURN false;
    END IF;
    prev := v;
    i := i + 1;
  END LOOP;
  FOREACH key IN ARRAY ARRAY['minFee', 'archiveFee', 'registryMin'] LOOP
    IF jsonb_typeof(c -> key) IS DISTINCT FROM 'number' OR (c ->> key)::numeric < 0 OR (c ->> key)::numeric > 1000000 THEN
      RETURN false;
    END IF;
  END LOOP;
  FOREACH key IN ARRAY ARRAY['vatPercent', 'registryPersonPercent', 'registryCompanyPercent', 'taxOver3Percent', 'taxUpTo3Percent'] LOOP
    IF jsonb_typeof(c -> key) IS DISTINCT FROM 'number' OR (c ->> key)::numeric < 0 OR (c ->> key)::numeric > 100 THEN
      RETURN false;
    END IF;
  END LOOP;
  IF jsonb_typeof(c -> 'sourceName') IS DISTINCT FROM 'string' OR length(btrim(c ->> 'sourceName')) NOT BETWEEN 1 AND 300 THEN
    RETURN false;
  END IF;
  IF jsonb_typeof(c -> 'sourceUrl') IS DISTINCT FROM 'string' OR (c ->> 'sourceUrl') !~ '^https://[^[:space:]]+$' OR length(c ->> 'sourceUrl') > 500 THEN
    RETURN false;
  END IF;
  IF jsonb_typeof(c -> 'verifiedOn') IS DISTINCT FROM 'string' OR (c ->> 'verifiedOn') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RETURN false;
  END IF;
  BEGIN
    IF to_char((c ->> 'verifiedOn')::date, 'YYYY-MM-DD') <> (c ->> 'verifiedOn') THEN
      RETURN false;
    END IF;
  EXCEPTION WHEN others THEN
    RETURN false;
  END;
  RETURN true;
END;
$$;

CREATE TABLE public.home_calculator_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  config jsonb NOT NULL CHECK (public.home_calculator_config_valid(config)),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

GRANT SELECT, INSERT, UPDATE ON public.home_calculator_settings TO authenticated;
GRANT ALL ON public.home_calculator_settings TO service_role;

ALTER TABLE public.home_calculator_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read calculator settings" ON public.home_calculator_settings
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Superadmin inserts calculator settings" ON public.home_calculator_settings
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY "Superadmin updates calculator settings" ON public.home_calculator_settings
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));

INSERT INTO public.home_calculator_settings (id, config) VALUES (true, '{
  "bands": [
    {"from": 0, "base": 0, "percent": 2.2},
    {"from": 20000, "base": 440, "percent": 1.9},
    {"from": 35000, "base": 725, "percent": 1.6},
    {"from": 65000, "base": 1205, "percent": 1.5},
    {"from": 100000, "base": 1705, "percent": 1.1},
    {"from": 200000, "base": 2805, "percent": 0.9},
    {"from": 600000, "base": 6405, "percent": 0.6}
  ],
  "minFee": 230,
  "vatPercent": 21,
  "archiveFee": 45,
  "registryPersonPercent": 0.15,
  "registryCompanyPercent": 0.5,
  "registryMin": 60,
  "taxOver3Percent": 1,
  "taxUpTo3Percent": 3,
  "sourceName": "Ordinul ministrului justiției nr. 177/C/2024, Monitorul Oficial nr. 70/26.01.2024, anexa 2 pct. I",
  "sourceUrl": "https://cnpb.ro/assets/2024/12/norme-onorarii-2024.pdf",
  "verifiedOn": "2027-01-01"
}'::jsonb);