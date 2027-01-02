-- IN2: paginile publice /integrari promit starea sau linkul anunțului numai la portalurile care le trimit.
-- Două valori da/nu pe portal public, din răspunsurile reale primite (mediul live). Nimic despre anunțuri sau agenții.
CREATE FUNCTION public.public_partner_portal_feedback()
RETURNS TABLE (slug text, reports_status boolean, reports_link boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT d.slug,
         EXISTS (SELECT 1 FROM public.partner_api_publications p WHERE p.portal = d.slug AND p.environment = 'live'),
         EXISTS (SELECT 1 FROM public.partner_api_publications p WHERE p.portal = d.slug AND p.environment = 'live' AND p.url IS NOT NULL)
    FROM public.dynamic_feed_portals d
   WHERE d.active = true AND d.show_public = true AND d.agency_visible = true
$$;
REVOKE ALL ON FUNCTION public.public_partner_portal_feedback() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_partner_portal_feedback() TO anon, authenticated, service_role;
COMMENT ON FUNCTION public.public_partner_portal_feedback() IS 'IN2: per public portal, whether it ever sent back a listing status and a listing link (live). Booleans only; no listing, agency or key data.';