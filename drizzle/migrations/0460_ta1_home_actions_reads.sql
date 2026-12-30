-- TA1 — „Top acțiuni” la agențiile mari: indexuri și funcții de citire. Nimic nu scrie, nimic nu schimbă politicile.
-- Fiecare funcție rulează cu drepturile celui care o cheamă (SECURITY INVOKER), deci sub aceleași politici de acces.
-- Crearea unui index ține scrierile tabelului în așteptare cât durează construcția (sub o secundă la mărimea de azi);
-- dacă tabelul este ocupat, migrarea renunță după 5 secunde în loc să blocheze scrierile.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS property_images_org_property_idx ON public.property_images (organization_id, property_id);
CREATE INDEX IF NOT EXISTS lead_events_org_actor_lead_idx ON public.lead_events (organization_id, lead_id, created_at DESC) WHERE actor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS listings_city_first_seen_idx ON public.listings (city, first_seen_at DESC);

-- Anunțurile active (ale agentului ales, dacă e dat) care nu au nicio poză vizibilă celui care întreabă.
-- Singura regulă obligatorie din checkListing care depinde de poze este „Anunțul nu are nicio poză”.
CREATE OR REPLACE FUNCTION public.home_properties_without_images(_org uuid, _agent uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(p.id), '[]'::jsonb)
  FROM public.properties p
  WHERE p.organization_id = _org AND p.status = 'active' AND p.deleted_at IS NULL AND p.archived_at IS NULL
    AND (_agent IS NULL OR p.assigned_to = _agent)
    AND NOT EXISTS (SELECT 1 FROM public.property_images i WHERE i.organization_id = _org AND i.property_id = p.id);
$$;

-- Pe anunț: prima dată de publicare (orice stare) și prima dată de publicare a unui anunț încă publicat.
CREATE OR REPLACE FUNCTION public.home_publication_summary(_org uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_array(s.property_id, s.first_any, s.first_live)), '[]'::jsonb)
  FROM (
    SELECT l.property_id, min(l.published_at) AS first_any,
           min(l.published_at) FILTER (WHERE l.status IN ('published', 'in_feed')) AS first_live
    FROM public.portal_listings l
    WHERE l.organization_id = _org AND l.published_at IS NOT NULL
    GROUP BY l.property_id
  ) s;
$$;

-- Pe lead: ultimul eveniment făcut de un om (cu autor).
CREATE OR REPLACE FUNCTION public.home_lead_event_summary(_org uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_array(s.lead_id, s.last_at)), '[]'::jsonb)
  FROM (
    SELECT e.lead_id, max(e.created_at) AS last_at
    FROM public.lead_events e
    WHERE e.organization_id = _org AND e.actor_id IS NOT NULL
    GROUP BY e.lead_id
  ) s;
$$;

-- Anunțurile care au primit cel puțin un lead de la data dată, de la orice agent. Numai serverul o poate chema:
-- întoarce doar identificatori de anunț, niciodată date despre clienți.
CREATE OR REPLACE FUNCTION public.home_properties_with_recent_leads(_org uuid, _since timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(s.property_id), '[]'::jsonb)
  FROM (
    SELECT DISTINCT l.property_id
    FROM public.leads l
    WHERE l.organization_id = _org AND l.deleted_at IS NULL AND l.property_id IS NOT NULL AND l.created_at >= _since
  ) s;
$$;

-- Ofertele de la particulari dintr-un oraș care pot fi comparabile pentru o suprafață între limitele date.
CREATE OR REPLACE FUNCTION public.home_price_pool(_city text, _min_surface numeric, _max_surface numeric)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_array(s.id, s.property_type, s.transaction_type, s.surface, s.rooms, s.price, s.currency, s.source, s.url) ORDER BY s.id), '[]'::jsonb)
  FROM (
    SELECT l.id, l.property_type, l.transaction_type, l.surface, l.rooms, l.price, l.currency, l.source, l.url
    FROM public.listings l
    WHERE l.city = _city AND l.source <> 'facebook' AND l.price > 0
      AND l.surface >= _min_surface AND l.surface <= _max_surface
  ) s;
$$;

-- Din acțiunile primite, cele la care cel care întreabă are încă acces (și, dacă e dat, aparțin agentului ales).
CREATE OR REPLACE FUNCTION public.home_actions_visible(_org uuid, _scope uuid, _ids text[])
RETURNS text[] LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH parsed AS MATERIALIZED (
    SELECT k.id, split_part(k.id, ':', 1) AS kind, substr(k.id, strpos(k.id, ':') + 1) AS key
    FROM unnest(_ids) AS k(id)
  ), typed AS MATERIALIZED (
    SELECT p.id, p.kind,
           CASE WHEN p.key LIKE 'lead-%' THEN 'lead' WHEN p.key LIKE 'request-%' THEN 'request' ELSE '' END AS prefix,
           CASE WHEN regexp_replace(p.key, '^(lead|request)-', '') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                THEN regexp_replace(p.key, '^(lead|request)-', '')::uuid END AS ref
    FROM parsed p
  )
  SELECT COALESCE(array_agg(t.id), '{}'::text[])
  FROM typed t
  WHERE t.ref IS NOT NULL AND CASE
    WHEN (t.kind IN ('qualified_lead', 'new_lead') AND t.prefix = '') OR (t.kind = 'overdue' AND t.prefix = 'lead') THEN
      EXISTS (SELECT 1 FROM public.leads l WHERE l.id = t.ref AND l.organization_id = _org AND l.deleted_at IS NULL AND (_scope IS NULL OR l.assigned_to = _scope))
    WHEN t.kind = 'new_lead' AND t.prefix = 'request' THEN
      EXISTS (SELECT 1 FROM public.requests r WHERE r.id = t.ref AND r.organization_id = _org AND (_scope IS NULL OR r.assigned_to = _scope))
    WHEN t.kind IN ('overdue', 'viewing') AND t.prefix = '' THEN
      EXISTS (SELECT 1 FROM public.activities a WHERE a.id = t.ref AND a.organization_id = _org AND (_scope IS NULL OR a.assigned_to = _scope))
    WHEN t.kind = 'match' AND t.prefix = '' THEN
      EXISTS (SELECT 1 FROM public.active_match_alerts m WHERE m.id = t.ref AND m.organization_id = _org AND (_scope IS NULL OR m.agent_id = _scope))
    WHEN t.kind IN ('required', 'price_review', 'old_listing', 'owner') AND t.prefix = '' THEN
      EXISTS (SELECT 1 FROM public.properties p WHERE p.id = t.ref AND p.organization_id = _org AND p.deleted_at IS NULL AND (_scope IS NULL OR p.assigned_to = _scope))
    WHEN t.kind = 'contract' AND t.prefix = '' THEN
      EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = t.ref AND c.organization_id = _org AND (_scope IS NULL OR c.assigned_to = _scope))
    WHEN t.kind = 'collaboration' AND t.prefix = '' THEN
      EXISTS (SELECT 1 FROM public.collaboration_proposals c JOIN public.properties p ON p.id = c.property_id
              WHERE c.id = t.ref AND c.owner_organization_id = _org AND p.organization_id = _org AND p.deleted_at IS NULL AND (_scope IS NULL OR p.assigned_to = _scope))
    WHEN t.kind = 'map' AND t.prefix = '' THEN
      EXISTS (SELECT 1 FROM public.listings l WHERE l.id = t.ref AND l.is_owner = true)
    ELSE false END;
$$;

REVOKE ALL ON FUNCTION public.home_properties_without_images(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.home_publication_summary(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.home_lead_event_summary(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.home_properties_with_recent_leads(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.home_price_pool(text, numeric, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.home_actions_visible(uuid, uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.home_properties_without_images(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.home_publication_summary(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.home_lead_event_summary(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.home_properties_with_recent_leads(uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.home_price_pool(text, numeric, numeric) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.home_actions_visible(uuid, uuid, text[]) TO authenticated, service_role;
