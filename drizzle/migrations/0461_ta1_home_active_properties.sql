-- TA1 — anunțurile active și lipsa pozelor într-o singură citire. Numai funcții de citire; nimic nu scrie.
-- Anunțurile active ale agenției (ale agentului ales, dacă e dat), fiecare cu toate câmpurile lui și cu semnul
-- „fără nicio poză”. Rulează cu drepturile celui care o cheamă: regulile de acces ale anunțurilor și ale pozelor se
-- aplică o singură dată pe anunț, nu la fiecare pagină citită. Singura regulă obligatorie din checkListing care
-- depinde de poze este „Anunțul nu are nicio poză”.
CREATE OR REPLACE FUNCTION public.home_active_properties(_org uuid, _agent uuid DEFAULT NULL)
RETURNS json LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT COALESCE(json_agg(json_build_object(
           'property', to_json(p),
           'no_images', NOT EXISTS (SELECT 1 FROM public.property_images i WHERE i.organization_id = _org AND i.property_id = p.id)
         ) ORDER BY p.id), '[]'::json)
  FROM public.properties p
  WHERE p.organization_id = _org AND p.status = 'active' AND p.deleted_at IS NULL AND p.archived_at IS NULL
    AND (_agent IS NULL OR p.assigned_to = _agent);
$$;
REVOKE ALL ON FUNCTION public.home_active_properties(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.home_active_properties(uuid, uuid) TO authenticated, service_role;
-- Înlocuită de funcția de mai sus înainte de a fi folosită de aplicația publicată.
DROP FUNCTION IF EXISTS public.home_properties_without_images(uuid, uuid);
