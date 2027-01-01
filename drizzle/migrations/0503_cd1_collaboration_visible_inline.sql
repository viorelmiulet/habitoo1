-- CD1: câmpul calculat `collaboration_visible` fără `SET search_path`, ca planificatorul să-l poată desface în
-- interogarea listei; o funcție SQL cu SET este apelată rând cu rând. Corpul numește complet schema, deci
-- rezultatul nu depinde de calea de căutare. Funcția nu este SECURITY DEFINER și rămâne numai pentru server.
CREATE OR REPLACE FUNCTION public.collaboration_visible(p public.properties) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.collaboration_offer_index i WHERE i.property_id = p.id AND i.hidden)
$$;
REVOKE ALL ON FUNCTION public.collaboration_visible(public.properties) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.collaboration_visible(public.properties) TO service_role;
