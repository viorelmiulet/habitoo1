ALTER TABLE public.properties ADD COLUMN commercial_location text;
ALTER TABLE public.properties ADD CONSTRAINT properties_commercial_location_check CHECK (commercial_location IS NULL OR commercial_location IN ('Spațiu stradal', 'Mall / centru comercial', 'Clădire de birouri', 'Clădire mixtă', 'Parter de bloc', 'Clădire independentă'));
COMMENT ON COLUMN public.properties.commercial_location IS 'Amplasare opțională pentru birouri și spații comerciale; aceleași drepturi ca detaliile anunțului. Fără completare automată.';
DO $hs4a$
DECLARE definition text; patched text;
BEGIN
  SELECT pg_get_functiondef('public.import_collaboration_offer(uuid)'::regprocedure) INTO definition;
  IF position('land_classification,' IN definition) = 0 OR position('s.land_classification,' IN definition) = 0 THEN
    RAISE EXCEPTION 'Lista explicită de câmpuri a importului din Colaborare nu a fost găsită.';
  END IF;
  patched := replace(definition, 'flood_risk, land_classification,', 'flood_risk, land_classification, commercial_location,');
  patched := replace(patched, 's.flood_risk, s.land_classification,', 's.flood_risk, s.land_classification, s.commercial_location,');
  IF patched = definition OR position('s.commercial_location,' IN patched) = 0 THEN
    RAISE EXCEPTION 'Amplasarea nu a fost adăugată în lista explicită a importului.';
  END IF;
  EXECUTE patched;
END $hs4a$;