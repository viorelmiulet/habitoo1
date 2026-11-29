CREATE OR REPLACE FUNCTION public.properties_land_required_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  missing text[] := '{}'::text[];
BEGIN
  IF NEW.property_type IS DISTINCT FROM 'land' THEN RETURN NEW; END IF;
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF coalesce(current_setting('app.property_clone', true), '') = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.cloned_from_property_id IS NOT NULL THEN RETURN NEW; END IF;
  ELSIF NOT (
    NEW.property_type IS DISTINCT FROM OLD.property_type
    OR NEW.destination IS DISTINCT FROM OLD.destination
    OR NEW.street_frontage IS DISTINCT FROM OLD.street_frontage
    OR NEW.street_arrangement IS DISTINCT FROM OLD.street_arrangement
    OR NEW.land_classification IS DISTINCT FROM OLD.land_classification
    OR NEW.land_surface IS DISTINCT FROM OLD.land_surface
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.description IS DISTINCT FROM OLD.description
  ) THEN
    RETURN NEW;
  END IF;

  IF NEW.destination IS NULL OR NEW.destination NOT IN ('Construibil','Agricol','Pădure','Livadă','Fâneață','Pășune','Iaz') THEN
    missing := array_append(missing, 'tipul terenului'::text);
  END IF;
  IF NEW.street_frontage IS NULL THEN
    missing := array_append(missing, 'frontul stradal (m)'::text);
  END IF;
  IF NOT (coalesce(NEW.street_arrangement, '{}'::text[]) && ARRAY['Asfaltate','Betonate','Pietruite','Neamenajate']::text[]) THEN
    missing := array_append(missing, 'amenajarea străzii'::text);
  END IF;
  IF array_length(missing, 1) IS NULL THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Completează la teren: %.', array_to_string(missing, ', ') USING ERRCODE = '23514';
END;
$$;