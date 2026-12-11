-- CO3: copiile din ansambluri nu sunt oferte în Colaborare; importul le refuză ca pe o ofertă indisponibilă.
-- Se schimbă doar condiția de disponibilitate din import_collaboration_offer (CO1). Nicio dată existentă nu se modifică.
DO $co3$
DECLARE
  def text := pg_get_functiondef('public.import_collaboration_offer(uuid)'::regprocedure);
  old_cond text := $q$AND status IN ('active','reserved','negotiation') AND organization_id <> org;$q$;
  new_cond text := $q$AND status IN ('active','reserved','negotiation') AND organization_id <> org
     -- CO3: copia dintr-un ansamblu nu e ofertă; oferta rămâne anunțul original (aceeași regulă ca la afișare).
     AND NOT (development_id IS NOT NULL AND cloned_from_property_id IS NOT NULL);$q$;
BEGIN
  IF position('AND NOT (development_id IS NOT NULL AND cloned_from_property_id IS NOT NULL)' in def) > 0 THEN
    RETURN;
  END IF;
  IF position(old_cond in def) = 0 THEN
    RAISE EXCEPTION 'CO3: condiția de disponibilitate din import_collaboration_offer nu a fost găsită';
  END IF;
  EXECUTE replace(def, old_cond, new_cond);
END
$co3$;